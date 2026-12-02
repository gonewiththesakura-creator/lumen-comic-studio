import asyncio
import base64
import hashlib
import io
import json
import os
import re
import struct
import time
import uuid
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from mixer_defaults import DEFAULT_MIXER_DATA

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUTS_DIR = BASE_DIR / "outputs"
STATIC_DIR = BASE_DIR / "static"
ZIPS_DIR = DATA_DIR / "zips"
CONFIG_FILE = DATA_DIR / "config.json"
HISTORY_FILE = DATA_DIR / "history.json"
IMAGE_META_FILE = DATA_DIR / "image_meta.json"
MIXER_FILE = DATA_DIR / "mixer_presets.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR.mkdir(parents=True, exist_ok=True)
ZIPS_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_CONFIG: dict[str, Any] = {
    "base_url": "",
    "api_key": "",
    "image_model": "gpt-image-1",
    "text_model": "gpt-4o-mini",
    "default_moderation": "low",
    "asset_repo_dir": "sample_assets",
}

POLICY_KEYWORDS = (
    "content_policy_violation",
    "moderation_blocked",
    "safety system",
    "safety_violations",
    "policy",
    "moderation",
    "rejected as a result of our safety",
    "blocked by safety",
)

app = FastAPI(title="Lumen Comic Studio")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs")


def normalize_base_url(url: str) -> str:
    """Normalize base URL by stripping trailing slashes and trailing /v1."""
    cleaned = (url or "").strip().rstrip("/")
    if cleaned.lower().endswith("/v1"):
        cleaned = cleaned[:-3].rstrip("/")
    return cleaned


def load_config() -> dict[str, Any]:
    """Load persisted gateway config merged with defaults."""
    cfg = dict(DEFAULT_CONFIG)
    if CONFIG_FILE.exists():
        try:
            raw = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                cfg.update(raw)
        except Exception:
            pass
    cfg["base_url"] = normalize_base_url(cfg.get("base_url", ""))
    if cfg.get("default_moderation") not in ("low", "auto"):
        cfg["default_moderation"] = "low"
    return cfg


def save_config(cfg: dict[str, Any]) -> dict[str, Any]:
    """Persist normalized config to disk."""
    merged = dict(DEFAULT_CONFIG)
    merged.update(cfg)
    merged["base_url"] = normalize_base_url(merged.get("base_url", ""))
    if merged.get("default_moderation") not in ("low", "auto"):
        merged["default_moderation"] = "low"
    CONFIG_FILE.write_text(
        json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return merged


def load_history() -> list[dict[str, Any]]:
    """Load generation history sorted newest-first."""
    if not HISTORY_FILE.exists():
        return []
    try:
        data = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def save_history(items: list[dict[str, Any]]) -> None:
    """Persist full generation history list to disk without truncation."""
    HISTORY_FILE.write_text(
        json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def load_image_meta() -> dict[str, dict[str, Any]]:
    """Load permanent per-image metadata mapping filename -> prompt/model/size/created_at."""
    if not IMAGE_META_FILE.exists():
        return {}
    try:
        data = json.loads(IMAGE_META_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_image_meta(meta: dict[str, dict[str, Any]]) -> None:
    """Persist permanent per-image metadata dictionary to disk."""
    IMAGE_META_FILE.write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def record_image_meta(record: dict[str, Any]) -> None:
    """Persist output image metadata from a generation record permanently."""
    outs = record.get("output_files") or []
    if not outs:
        return
    meta = load_image_meta()
    params = record.get("params") or {}
    actual_sizes = record.get("actual_sizes") or []
    fallback_actual = record.get("actual_size") or ""
    base_entry = {
        "prompt": record.get("prompt", ""),
        "created_at": record.get("created_at", ""),
        "model": params.get("model", ""),
        "size": params.get("size", ""),
        "mode": record.get("mode", "generate"),
    }
    for idx, fn in enumerate(outs):
        actual_sz = actual_sizes[idx] if idx < len(actual_sizes) else fallback_actual
        meta[Path(fn).name] = {**base_entry, "actual_size": actual_sz}
    save_image_meta(meta)


def get_image_dimensions(raw_bytes: bytes) -> Optional[tuple[int, int]]:
    """Read (width, height) from PNG, JPEG, or WEBP bytes using stdlib struct."""
    if not raw_bytes:
        return None
    try:
        if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n") and len(raw_bytes) >= 24:
            w, h = struct.unpack(">II", raw_bytes[16:24])
            return (w, h) if w > 0 and h > 0 else None
        if raw_bytes.startswith(b"\xff\xd8"):
            i = 2
            n = len(raw_bytes)
            while i + 4 <= n:
                if raw_bytes[i] != 0xFF:
                    break
                while i < n and raw_bytes[i] == 0xFF:
                    i += 1
                if i >= n:
                    break
                marker = raw_bytes[i]
                i += 1
                if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                    continue
                if i + 2 > n:
                    break
                seg_len = struct.unpack(">H", raw_bytes[i : i + 2])[0]
                if seg_len < 2 or i + seg_len > n:
                    break
                if marker in (
                    0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
                    0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
                ) and i + 7 <= n:
                    h, w = struct.unpack(">HH", raw_bytes[i + 3 : i + 7])
                    return (w, h) if w > 0 and h > 0 else None
                i += seg_len
        if raw_bytes.startswith(b"RIFF") and len(raw_bytes) >= 30 and raw_bytes[8:12] == b"WEBP":
            chunk = raw_bytes[12:16]
            if chunk == b"VP8 " and len(raw_bytes) >= 30:
                w, h = struct.unpack("<HH", raw_bytes[26:30])
                w, h = w & 0x3FFF, h & 0x3FFF
                return (w, h) if w > 0 and h > 0 else None
            if chunk == b"VP8L" and len(raw_bytes) >= 25:
                bits = struct.unpack("<I", raw_bytes[21:25])[0]
                w = (bits & 0x3FFF) + 1
                h = ((bits >> 14) & 0x3FFF) + 1
                return (w, h) if w > 0 and h > 0 else None
            if chunk == b"VP8X" and len(raw_bytes) >= 30:
                w = int.from_bytes(raw_bytes[24:27], "little") + 1
                h = int.from_bytes(raw_bytes[27:30], "little") + 1
                return (w, h) if w > 0 and h > 0 else None
    except Exception:
        return None
    return None


def guess_image_ext(raw_bytes: bytes, mime_hint: str = "") -> str:
    """Infer file extension from image magic bytes or mime type."""
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw_bytes.startswith(b"RIFF") and b"WEBP" in raw_bytes[:16]:
        return ".webp"
    hint = (mime_hint or "").lower()
    if "jpeg" in hint or "jpg" in hint:
        return ".jpg"
    if "webp" in hint:
        return ".webp"
    return ".png"


def ext_to_mime(ext: str) -> str:
    """Map image extension to MIME type."""
    if ext in (".jpg", ".jpeg"):
        return "image/jpeg"
    if ext == ".webp":
        return "image/webp"
    return "image/png"


def decode_b64_image(data_str: str) -> tuple[bytes, str]:
    """Decode a data URL or raw base64 string into bytes and extension."""
    mime_hint = ""
    b64_part = (data_str or "").strip()
    if b64_part.startswith("data:"):
        header, _, payload = b64_part.partition(",")
        mime_hint = header.split(";")[0].replace("data:", "")
        b64_part = payload
    raw = base64.b64decode(b64_part)
    ext = guess_image_ext(raw, mime_hint)
    return raw, ext


def extract_error_detail(resp: httpx.Response) -> str:
    """Extract readable error message from upstream HTTP response."""
    try:
        payload = resp.json()
        if isinstance(payload, dict):
            err = payload.get("error")
            if isinstance(err, dict):
                code = err.get("code") or err.get("type") or ""
                msg = err.get("message") or json.dumps(err, ensure_ascii=False)
                return f"[{code}] {msg}".strip() if code else str(msg)
            if "detail" in payload:
                return str(payload["detail"])
        return json.dumps(payload, ensure_ascii=False)
    except Exception:
        text = resp.text.strip()
        return text[:1000] if text else f"HTTP {resp.status_code}"


def is_policy_block(err_text: str) -> bool:
    """Detect whether an upstream error likely came from safety moderation."""
    lower = (err_text or "").lower()
    return any(kw in lower for kw in POLICY_KEYWORDS)


class ConfigPayload(BaseModel):
    base_url: str = ""
    api_key: str = ""
    image_model: str = "gpt-image-1"
    text_model: str = "gpt-4o-mini"
    default_moderation: str = "low"
    asset_repo_dir: str = "sample_assets"


class ModelsQueryPayload(BaseModel):
    base_url: Optional[str] = None
    api_key: Optional[str] = None


class OptimizePromptPayload(BaseModel):
    prompt: str
    text_model: Optional[str] = None
    reason: Optional[str] = None


class GeneratePayload(BaseModel):
    prompt: str
    model: Optional[str] = None
    size: str = "auto"
    quality: str = "auto"
    n: int = Field(default=1, ge=1, le=4)
    moderation: str = "low"
    background: str = "auto"
    ref_images_b64: list[str] = Field(default_factory=list)
    ref_output_files: list[str] = Field(default_factory=list)


class GalleryFilesPayload(BaseModel):
    filenames: list[str] = Field(default_factory=list)


class FavoritePayload(BaseModel):
    filename: str
    favorite: Optional[bool] = None


class ReversePromptPayload(BaseModel):
    filename: str
    text_model: Optional[str] = None


class UpdatePromptPayload(BaseModel):
    filename: str
    prompt: str


@app.get("/")
async def index() -> FileResponse:
    """Serve single-page frontend."""
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/config")
async def get_config() -> dict[str, Any]:
    """Return current configuration."""
    return load_config()


@app.post("/api/config")
async def update_config(payload: ConfigPayload) -> dict[str, Any]:
    """Save configuration."""
    return save_config(payload.model_dump())


@app.post("/api/models")
async def list_models(payload: ModelsQueryPayload) -> dict[str, Any]:
    """Fetch available models from upstream OpenAI-compatible gateway."""
    cfg = load_config()
    base_url = normalize_base_url(payload.base_url or cfg.get("base_url", ""))
    api_key = (payload.api_key if payload.api_key is not None else cfg.get("api_key", "")).strip()

    if not base_url or not api_key:
        raise HTTPException(status_code=400, detail="请先填写 Base URL 和 API Key。")

    headers = {"Authorization": f"Bearer {api_key}"}
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(f"{base_url}/v1/models", headers=headers)
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"连接网关失败: {exc}") from exc

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"拉取模型失败 ({resp.status_code}): {extract_error_detail(resp)}",
        )

    data = resp.json()
    models: list[str] = []
    if isinstance(data, dict) and isinstance(data.get("data"), list):
        for item in data["data"]:
            if isinstance(item, dict) and item.get("id"):
                models.append(str(item["id"]))
    models = sorted(set(models))
    return {"models": models}


@app.get("/api/history")
async def get_history() -> dict[str, Any]:
    """Return generation history items."""
    return {"items": load_history()}


@app.delete("/api/history/{item_id}")
async def delete_history_item(item_id: str) -> dict[str, Any]:
    """Delete a single history entry by ID."""
    items = load_history()
    filtered = [item for item in items if item.get("id") != item_id]
    save_history(filtered)
    return {"ok": True, "count": len(filtered)}


@app.delete("/api/history")
async def clear_history() -> dict[str, Any]:
    """Clear all history entries."""
    save_history([])
    return {"ok": True}


@app.post("/api/optimize-prompt")
async def optimize_prompt(payload: OptimizePromptPayload) -> dict[str, str]:
    """Rewrite prompt into neutral, purely visual wording to reduce false positives."""
    cfg = load_config()
    base_url = cfg.get("base_url", "")
    api_key = (cfg.get("api_key") or "").strip()
    if not base_url or not api_key:
        raise HTTPException(status_code=400, detail="请先在右上角「连接与模型」设置中配置网关地址和 API Key。")

    prompt_text = (payload.prompt or "").strip()
    if not prompt_text:
        raise HTTPException(status_code=400, detail="提示词不能为空。")

    text_model = (payload.text_model or cfg.get("text_model") or "gpt-4o-mini").strip()
    system_prompt = (
        "You are an expert visual prompt engineer for AI image generation. "
        "Your task is to rewrite the user's prompt into clear, objective, purely visual English descriptions "
        "(focusing on composition, lighting, color palette, camera angle, materials, textures, and artistic style) "
        "that preserve the user's benign creative intent while avoiding ambiguous trigger words, violent/fighting verbs, "
        "or overly sensitive phrasing that often causes false-positive moderation blocks. "
        "If the user describes a safe sports, fashion, medical/educational, or artistic scene, keep it natural and safe "
        "using editorial, anatomical-neutral, or artistic terminology. "
        "Output ONLY the rewritten prompt text with no quotes, no markdown, and no explanation."
    )
    user_content = f"Original prompt:\n{prompt_text}"
    if payload.reason:
        user_content += f"\n\nPrevious rejection message (avoid whatever triggered this):\n{payload.reason}"

    body = {
        "model": text_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        "temperature": 0.4,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{base_url}/v1/chat/completions", headers=headers, json=body
            )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"请求改写模型失败: {exc}") from exc

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"改写模型报错 ({resp.status_code}): {extract_error_detail(resp)}",
        )

    res_json = resp.json()
    try:
        optimized = res_json["choices"][0]["message"]["content"].strip()
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"解析改写结果失败: {res_json}"
        ) from exc

    optimized = re.sub(r'^["\']|["\']$', "", optimized).strip()
    return {"optimized_prompt": optimized}


@app.post("/api/generate")
async def generate_image(payload: GeneratePayload) -> JSONResponse:
    """Call OpenAI-compatible /v1/images/generations or /v1/images/edits."""
    cfg = load_config()
    base_url = cfg.get("base_url", "")
    api_key = (cfg.get("api_key") or "").strip()
    if not base_url or not api_key:
        raise HTTPException(
            status_code=400,
            detail="尚未配置网关地址或 API Key，请先点击右上角「连接与模型」完成配置。",
        )

    prompt = (payload.prompt or "").strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="请输入生图提示词。")

    model = (payload.model or cfg.get("image_model") or "gpt-image-1").strip()
    moderation = payload.moderation if payload.moderation in ("low", "auto") else "low"
    record_id = uuid.uuid4().hex[:12]
    started = time.perf_counter()

    # Collect reference images if any
    ref_blobs: list[tuple[str, bytes, str]] = []
    saved_ref_names: list[str] = []

    for idx, b64_str in enumerate(payload.ref_images_b64):
        if not b64_str:
            continue
        try:
            raw, ext = decode_b64_image(b64_str)
            ref_name = f"ref_{record_id}_{idx}{ext}"
            (OUTPUTS_DIR / ref_name).write_bytes(raw)
            saved_ref_names.append(ref_name)
            ref_blobs.append((ref_name, raw, ext_to_mime(ext)))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"参考图解析失败: {exc}") from exc

    for idx, fname in enumerate(payload.ref_output_files):
        safe_name = Path(fname).name
        target = OUTPUTS_DIR / safe_name
        if target.is_file():
            raw = target.read_bytes()
            ext = target.suffix.lower() or guess_image_ext(raw)
            saved_ref_names.append(safe_name)
            ref_blobs.append((safe_name, raw, ext_to_mime(ext)))

    mode = "edit" if ref_blobs else "generate"
    headers = {"Authorization": f"Bearer {api_key}"}

    resp: Optional[httpx.Response] = None
    upstream_error = ""
    policy_error = False
    output_files: list[str] = []
    actual_sizes: list[str] = []

    async def call_once(client: httpx.AsyncClient, req_n: int) -> tuple[Optional[httpx.Response], list[tuple[bytes, str]], str, bool]:
        r: Optional[httpx.Response] = None
        if not ref_blobs:
            req_body: dict[str, Any] = {
                "model": model,
                "prompt": prompt,
                "n": req_n,
                "moderation": moderation,
            }
            if payload.size and payload.size != "auto":
                req_body["size"] = payload.size
            if payload.quality and payload.quality != "auto":
                req_body["quality"] = payload.quality
            if payload.background and payload.background != "auto":
                req_body["background"] = payload.background

            r = await client.post(
                f"{base_url}/v1/images/generations",
                headers={**headers, "Content-Type": "application/json"},
                json=req_body,
            )
        else:
            form_data: dict[str, str] = {
                "model": model,
                "prompt": prompt,
                "n": str(req_n),
                "moderation": moderation,
            }
            if payload.size and payload.size != "auto":
                form_data["size"] = payload.size
            if payload.quality and payload.quality != "auto":
                form_data["quality"] = payload.quality
            if payload.background and payload.background != "auto":
                form_data["background"] = payload.background

            files = [
                ("image", (name, raw, mime)) for name, raw, mime in ref_blobs
            ]
            r = await client.post(
                f"{base_url}/v1/images/edits",
                headers=headers,
                data=form_data,
                files=files,
            )
            if r.status_code >= 400 and len(ref_blobs) > 1:
                err_preview = extract_error_detail(r).lower()
                if "image[]" in err_preview or "array" in err_preview:
                    files_arr = [
                        ("image[]", (name, raw, mime)) for name, raw, mime in ref_blobs
                    ]
                    r = await client.post(
                        f"{base_url}/v1/images/edits",
                        headers=headers,
                        data=form_data,
                        files=files_arr,
                    )

        if r.status_code >= 400:
            err_msg = extract_error_detail(r)
            return r, [], err_msg, is_policy_block(err_msg)

        res_json = r.json()
        data_list = res_json.get("data") if isinstance(res_json, dict) else None
        if not isinstance(data_list, list) or not data_list:
            return r, [], f"上游返回格式异常（未包含 data 图片列表）: {str(res_json)[:400]}", False

        blobs: list[tuple[bytes, str]] = []
        for item in data_list:
            if not isinstance(item, dict):
                continue
            raw_out: Optional[bytes] = None
            ext_out = ".png"
            if item.get("b64_json"):
                raw_out, ext_out = decode_b64_image(item["b64_json"])
            elif item.get("url"):
                dl_resp = await client.get(item["url"])
                if dl_resp.status_code == 200:
                    raw_out = dl_resp.content
                    ext_out = guess_image_ext(
                        raw_out, dl_resp.headers.get("content-type", "")
                    )
            if raw_out is not None:
                blobs.append((raw_out, ext_out))
        if not blobs:
            return r, [], "上游响应成功，但未解析出有效图片数据。", False
        return r, blobs, "", False

    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            if payload.n <= 1:
                resp, blobs, err_msg, is_pol = await call_once(client, 1)
                if err_msg:
                    upstream_error = err_msg
                    policy_error = is_pol
                else:
                    for i, (raw_out, ext_out) in enumerate(blobs):
                        out_name = f"img_{record_id}_{i}{ext_out}"
                        (OUTPUTS_DIR / out_name).write_bytes(raw_out)
                        output_files.append(out_name)
                        dims = get_image_dimensions(raw_out)
                        actual_sizes.append(f"{dims[0]}x{dims[1]}" if dims else "")
            else:
                results = await asyncio.gather(
                    *(call_once(client, 1) for _ in range(payload.n)),
                    return_exceptions=True,
                )
                all_blobs: list[tuple[bytes, str]] = []
                first_err = ""
                any_policy = False
                for res in results:
                    if isinstance(res, Exception):
                        if not first_err:
                            first_err = f"处理请求异常: {res}"
                        continue
                    r, blobs, err_msg, is_pol = res
                    if resp is None and r is not None:
                        resp = r
                    if blobs:
                        all_blobs.extend(blobs)
                    elif err_msg:
                        if not first_err:
                            first_err = err_msg
                        any_policy = any_policy or is_pol
                if all_blobs:
                    for i, (raw_out, ext_out) in enumerate(all_blobs):
                        out_name = f"img_{record_id}_{i}{ext_out}"
                        (OUTPUTS_DIR / out_name).write_bytes(raw_out)
                        output_files.append(out_name)
                        dims = get_image_dimensions(raw_out)
                        actual_sizes.append(f"{dims[0]}x{dims[1]}" if dims else "")
                else:
                    upstream_error = first_err or "上游响应成功，但未解析出有效图片数据。"
                    policy_error = any_policy
    except httpx.RequestError as exc:
        upstream_error = f"连接生图网关超时或失败: {exc}"
    except Exception as exc:
        upstream_error = f"处理请求异常: {exc}"

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    record: dict[str, Any] = {
        "id": record_id,
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "mode": mode,
        "prompt": prompt,
        "params": {
            "model": model,
            "size": payload.size,
            "quality": payload.quality,
            "n": payload.n,
            "moderation": moderation,
            "background": payload.background,
        },
        "ref_images": saved_ref_names,
        "output_files": output_files if not upstream_error else [],
        "actual_sizes": actual_sizes if not upstream_error else [],
        "actual_size": (actual_sizes[0] if (not upstream_error and actual_sizes) else ""),
        "elapsed_ms": elapsed_ms,
        "status": "error" if upstream_error else "ok",
        "error": upstream_error,
        "is_policy_error": policy_error,
    }

    history = load_history()
    history.insert(0, record)
    save_history(history)
    record_image_meta(record)

    status_code = 200 if not upstream_error else (resp.status_code if resp is not None and resp.status_code >= 400 else 502)
    return JSONResponse(status_code=status_code, content={"record": record})


IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def collect_valid_gallery_files(filenames: list[str]) -> list[Path]:
    """Resolve safe paths inside OUTPUTS_DIR for existing generated images."""
    seen: set[str] = set()
    resolved: list[Path] = []
    for fn in filenames:
        safe_name = Path(fn).name
        if not safe_name or safe_name in seen:
            continue
        target = OUTPUTS_DIR / safe_name
        if target.is_file() and target.suffix.lower() in IMAGE_EXTS:
            seen.add(safe_name)
            resolved.append(target)
    return resolved


@app.get("/api/gallery")
async def list_gallery() -> dict[str, Any]:
    """List generated images in outputs/ merged with permanent metadata, newest first."""
    meta_by_file = load_image_meta()
    changed = False
    for item in load_history():
        params = item.get("params") or {}
        for fn in item.get("output_files") or []:
            name = Path(fn).name
            if name not in meta_by_file:
                meta_by_file[name] = {
                    "prompt": item.get("prompt", ""),
                    "created_at": item.get("created_at", ""),
                    "model": params.get("model", ""),
                    "size": params.get("size", ""),
                    "mode": item.get("mode", "generate"),
                }
                changed = True
    if changed:
        save_image_meta(meta_by_file)

    files = [
        p
        for p in OUTPUTS_DIR.iterdir()
        if p.is_file()
        and p.suffix.lower() in IMAGE_EXTS
        and not p.name.startswith("ref_")
    ]
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)

    items: list[dict[str, Any]] = []
    for p in files:
        stat = p.stat()
        meta = meta_by_file.get(p.name, {})
        items.append(
            {
                "filename": p.name,
                "url": f"/outputs/{p.name}",
                "file_size": stat.st_size,
                "created_at": meta.get("created_at")
                or datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
                "prompt": meta.get("prompt", ""),
                "model": meta.get("model", ""),
                "size": meta.get("size", ""),
                "actual_size": meta.get("actual_size", ""),
                "mode": meta.get("mode", "generate"),
                "favorite": bool(meta.get("favorite", False)),
            }
        )
    return {"items": items}


@app.post("/api/gallery/favorite")
async def toggle_gallery_favorite(payload: FavoritePayload) -> dict[str, Any]:
    """Toggle or set the favorite flag for a gallery image in image_meta.json."""
    safe_name = Path(payload.filename or "").name
    target = OUTPUTS_DIR / safe_name
    if not safe_name or not target.is_file() or target.suffix.lower() not in IMAGE_EXTS:
        raise HTTPException(status_code=404, detail="图片文件不存在。")

    meta = load_image_meta()
    existing = meta.get(safe_name) or {}
    if not existing:
        for item in load_history():
            outs = [Path(fn).name for fn in (item.get("output_files") or [])]
            if safe_name in outs:
                params = item.get("params") or {}
                existing = {
                    "prompt": item.get("prompt", ""),
                    "created_at": item.get("created_at", ""),
                    "model": params.get("model", ""),
                    "size": params.get("size", ""),
                    "mode": item.get("mode", "generate"),
                    "favorite": False,
                }
                break

    cur_fav = bool(existing.get("favorite", False))
    new_fav = (not cur_fav) if payload.favorite is None else bool(payload.favorite)
    meta[safe_name] = {
        "prompt": existing.get("prompt", ""),
        "created_at": existing.get("created_at")
        or datetime.fromtimestamp(target.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
        "model": existing.get("model", ""),
        "size": existing.get("size", ""),
        "mode": existing.get("mode", "generate"),
        "favorite": new_fav,
    }
    save_image_meta(meta)
    return {"ok": True, "filename": safe_name, "favorite": new_fav}


def build_zip_on_disk(targets: list[Path]) -> Path:
    """Cleanup expired zip archives and write a new STORED zip archive directly to disk."""
    now = time.time()
    for old_zip in ZIPS_DIR.glob("*.zip"):
        try:
            if now - old_zip.stat().st_mtime > 1800:
                old_zip.unlink()
        except OSError:
            pass

    zip_name = f"gpt-images-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}.zip"
    zip_path = ZIPS_DIR / zip_name
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
        for path in targets:
            zf.write(path, arcname=path.name)
    return zip_path


@app.post("/api/gallery/prepare-zip")
async def prepare_gallery_zip(payload: GalleryFilesPayload) -> dict[str, Any]:
    """Package selected images onto disk asynchronously and return a native download URL."""
    targets = collect_valid_gallery_files(payload.filenames)
    if not targets:
        raise HTTPException(status_code=400, detail="未找到可打包的有效图片文件。")

    zip_path = await asyncio.to_thread(build_zip_on_disk, targets)
    return {
        "filename": zip_path.name,
        "download_url": f"/api/gallery/zip/{zip_path.name}",
        "count": len(targets),
        "size": zip_path.stat().st_size,
    }


@app.get("/api/gallery/zip/{zip_name}")
async def get_prepared_zip(zip_name: str) -> FileResponse:
    """Serve a prepared ZIP archive for native browser download."""
    safe_name = Path(zip_name).name
    if not safe_name.endswith(".zip"):
        raise HTTPException(status_code=400, detail="无效的文件名。")
    target = ZIPS_DIR / safe_name
    if not target.is_file():
        raise HTTPException(status_code=404, detail="打包文件不存在或已过期，请重新打包。")
    return FileResponse(target, media_type="application/zip", filename=safe_name)


@app.post("/api/gallery/open-folder")
async def open_outputs_folder() -> dict[str, Any]:
    """Open the local outputs directory in Windows Explorer."""
    try:
        os.startfile(str(OUTPUTS_DIR))
        return {"ok": True, "path": str(OUTPUTS_DIR)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"打开目录失败: {exc}") from exc


@app.post("/api/gallery/download-zip")
async def download_gallery_zip(payload: GalleryFilesPayload) -> StreamingResponse:
    """Package selected output images into a single downloadable ZIP archive."""
    targets = collect_valid_gallery_files(payload.filenames)
    if not targets:
        raise HTTPException(status_code=400, detail="未找到可打包的有效图片文件。")

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
        for path in targets:
            zf.write(path, arcname=path.name)
    buf.seek(0)

    zip_name = f"gpt-images-{datetime.now().strftime('%Y%m%d-%H%M%S')}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_name}"'},
    )


@app.post("/api/gallery/delete")
async def delete_gallery_files(payload: GalleryFilesPayload) -> dict[str, Any]:
    """Delete selected non-favorite images from outputs/ and sync history.json."""
    targets = collect_valid_gallery_files(payload.filenames)
    meta = load_image_meta()
    deleted_names: set[str] = set()
    skipped_favorites = 0

    for path in targets:
        if bool((meta.get(path.name) or {}).get("favorite", False)):
            skipped_favorites += 1
            continue
        try:
            path.unlink()
            deleted_names.add(path.name)
        except OSError:
            pass

    if deleted_names:
        history = load_history()
        new_history: list[dict[str, Any]] = []
        for item in history:
            outs = item.get("output_files") or []
            if outs:
                remaining = [fn for fn in outs if Path(fn).name not in deleted_names]
                if not remaining and item.get("status") == "ok":
                    continue
                item["output_files"] = remaining
            new_history.append(item)
        save_history(new_history)

        meta_changed = False
        for name in deleted_names:
            if name in meta:
                meta.pop(name, None)
                meta_changed = True
        if meta_changed:
            save_image_meta(meta)

    return {
        "ok": True,
        "deleted": len(deleted_names),
        "skipped_favorites": skipped_favorites,
    }


@app.post("/api/gallery/reverse-prompt")
async def reverse_image_prompt(payload: ReversePromptPayload) -> dict[str, str]:
    """Reverse-engineer a reusable visual generation prompt from an image via vision chat model."""
    cfg = load_config()
    base_url = cfg.get("base_url", "")
    api_key = (cfg.get("api_key") or "").strip()
    if not base_url or not api_key:
        raise HTTPException(
            status_code=400,
            detail="请先在设置中配置网关地址和 API Key。",
        )

    safe_name = Path(payload.filename or "").name
    target = OUTPUTS_DIR / safe_name
    if not safe_name or not target.is_file() or target.suffix.lower() not in IMAGE_EXTS:
        raise HTTPException(status_code=404, detail="图片文件不存在。")

    raw = target.read_bytes()
    ext = target.suffix.lower() or guess_image_ext(raw)
    mime = ext_to_mime(ext)
    b64_img = base64.b64encode(raw).decode("ascii")
    data_url = f"data:{mime};base64,{b64_img}"

    text_model = (payload.text_model or cfg.get("text_model") or "gpt-4o-mini").strip()
    system_prompt = (
        "你是一个专业的插画、漫画与 AI 漫剧视觉提示词反推助手。请仔细观察用户提供的图片，"
        "用自然流畅、可直接用于生图的中文描述，精准还原画面的核心设定要素："
        "角色人设气质、脸型神态与发型发饰、服饰廓形材质与叠穿细节、"
        "动作动态、分镜景别、场景氛围、光影色调以及上色画风笔触。"
        "要求客观、专业、纯视觉化表达。"
        "仅输出反推后的生图提示词正文，不要加引号、标题或任何额外解释。"
    )

    body = {
        "model": text_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "请反推这张图片对应的生图提示词："},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            },
        ],
        "temperature": 0.3,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(
                f"{base_url}/v1/chat/completions", headers=headers, json=body
            )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"请求视觉反推模型失败: {exc}") from exc

    if resp.status_code >= 400:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"视觉反推失败 ({resp.status_code}): {extract_error_detail(resp)}",
        )

    res_json = resp.json()
    try:
        reversed_prompt = res_json["choices"][0]["message"]["content"].strip()
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"解析反推结果失败: {res_json}"
        ) from exc

    reversed_prompt = re.sub(r'^["\']|["\']$', "", reversed_prompt).strip()

    meta = load_image_meta()
    existing = meta.get(safe_name) or {}
    meta[safe_name] = {
        "prompt": reversed_prompt,
        "created_at": existing.get("created_at")
        or datetime.fromtimestamp(target.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
        "model": existing.get("model", ""),
        "size": existing.get("size", ""),
        "mode": existing.get("mode", "generate"),
        "favorite": bool(existing.get("favorite", False)),
    }
    save_image_meta(meta)

    return {"filename": safe_name, "prompt": reversed_prompt}


@app.post("/api/gallery/update-prompt")
async def update_gallery_prompt(payload: UpdatePromptPayload) -> dict[str, Any]:
    """Update and persist the prompt associated with a gallery image."""
    safe_name = Path(payload.filename or "").name
    target = OUTPUTS_DIR / safe_name
    if not safe_name or not target.is_file() or target.suffix.lower() not in IMAGE_EXTS:
        raise HTTPException(status_code=404, detail="图片文件不存在。")

    new_prompt = (payload.prompt or "").strip()
    meta = load_image_meta()
    existing = meta.get(safe_name) or {}
    meta[safe_name] = {
        "prompt": new_prompt,
        "created_at": existing.get("created_at")
        or datetime.fromtimestamp(target.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S"),
        "model": existing.get("model", ""),
        "size": existing.get("size", ""),
        "mode": existing.get("mode", "generate"),
        "favorite": bool(existing.get("favorite", False)),
    }
    save_image_meta(meta)

    history = load_history()
    hist_changed = False
    for item in history:
        outs = [Path(fn).name for fn in (item.get("output_files") or [])]
        if safe_name in outs:
            item["prompt"] = new_prompt
            hist_changed = True
    if hist_changed:
        save_history(history)

    return {"ok": True, "filename": safe_name, "prompt": new_prompt}


class MixerDataPayload(BaseModel):
    groups: list[dict[str, Any]]
    saved_combos: list[dict[str, Any]] = Field(default_factory=list)


def load_mixer_data() -> dict[str, Any]:
    """Load persisted prompt mixer blocks & saved combos, seeding or migrating defaults safely."""
    if not MIXER_FILE.exists():
        MIXER_FILE.write_text(
            json.dumps(DEFAULT_MIXER_DATA, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return json.loads(json.dumps(DEFAULT_MIXER_DATA))
    try:
        data = json.loads(MIXER_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("groups"), list):
            data.setdefault("saved_combos", [])
            existing_by_key = {
                g.get("key"): g for g in data["groups"] if isinstance(g, dict) and g.get("key")
            }
            migrated = False
            anchor_after = {
                "coverage": "material",
                "body_detail": "accessories",
                "pose_action": "style_boost",
                "scene_lighting": "pose_action",
            }

            # Migrate legacy single "camera" group into "pose_action" + "scene_lighting"
            if "camera" in existing_by_key and (
                "pose_action" not in existing_by_key or "scene_lighting" not in existing_by_key
            ):
                cam_idx = next(
                    (i for i, g in enumerate(data["groups"]) if g.get("key") == "camera"),
                    len(data["groups"]),
                )
                legacy_cam = data["groups"].pop(cam_idx)
                existing_by_key.pop("camera", None)
                legacy_custom = [
                    it
                    for it in (legacy_cam.get("items") or [])
                    if isinstance(it, dict) and it.get("custom")
                ]

                insert_at = cam_idx
                for split_key in ("pose_action", "scene_lighting"):
                    if split_key not in existing_by_key:
                        def_split = next(
                            (dg for dg in DEFAULT_MIXER_DATA["groups"] if dg["key"] == split_key),
                            None,
                        )
                        if def_split:
                            new_g = json.loads(json.dumps(def_split))
                            if split_key == "scene_lighting" and legacy_custom:
                                new_g.setdefault("items", []).extend(
                                    json.loads(json.dumps(legacy_custom))
                                )
                            data["groups"].insert(insert_at, new_g)
                            existing_by_key[split_key] = new_g
                            insert_at += 1

                cam_combo_map = {
                    "cam_green_34": ("pose_stand_natural", "scene_green_34"),
                    "cam_green_legs_apart": ("pose_stand_apart", "scene_green_34"),
                    "cam_white_34": ("pose_stand_natural", "scene_white_34"),
                    "cam_green_full": ("pose_stand_full", "scene_green_full"),
                    "cam_portrait": ("pose_portrait_calm", "scene_green_portrait"),
                }
                for combo in data.get("saved_combos", []):
                    sel = combo.get("selections") if isinstance(combo, dict) else None
                    if isinstance(sel, dict) and "camera" in sel:
                        cam_ids = sel.pop("camera") or []
                        mapped = cam_combo_map.get(cam_ids[0]) if cam_ids else None
                        if mapped:
                            sel.setdefault("pose_action", [mapped[0]])
                            sel.setdefault("scene_lighting", [mapped[1]])
                        elif cam_ids:
                            sel.setdefault("scene_lighting", cam_ids)
                migrated = True

            for def_group in DEFAULT_MIXER_DATA["groups"]:
                key = def_group["key"]
                if key not in existing_by_key:
                    after_key = anchor_after.get(key)
                    insert_idx = None
                    if after_key:
                        for i, g in enumerate(data["groups"]):
                            if g.get("key") == after_key:
                                insert_idx = i + 1
                                break
                    if insert_idx is None:
                        insert_idx = next(
                            (i for i, g in enumerate(data["groups"]) if g.get("key") == "negatives"),
                            len(data["groups"]),
                        )
                    new_group = json.loads(json.dumps(def_group))
                    data["groups"].insert(insert_idx, new_group)
                    existing_by_key[key] = new_group
                    migrated = True
                else:
                    cur_group = existing_by_key[key]
                    cur_items = cur_group.setdefault("items", [])
                    cur_ids = {it.get("id") for it in cur_items if isinstance(it, dict)}
                    for def_item in def_group.get("items", []):
                        if def_item["id"] not in cur_ids:
                            cur_items.append(json.loads(json.dumps(def_item)))
                            cur_ids.add(def_item["id"])
                            migrated = True

            if migrated:
                MIXER_FILE.write_text(
                    json.dumps(data, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
            return data
    except Exception:
        pass
    return json.loads(json.dumps(DEFAULT_MIXER_DATA))


@app.get("/api/mixer")
async def get_mixer_data() -> dict[str, Any]:
    """Return prompt mixer groups and saved preset combinations."""
    return load_mixer_data()


@app.post("/api/mixer")
async def save_mixer_data(payload: MixerDataPayload) -> dict[str, Any]:
    """Persist updated prompt mixer groups and saved preset combinations."""
    data = payload.model_dump()
    MIXER_FILE.write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return data


@app.post("/api/mixer/reset")
async def reset_mixer_data() -> dict[str, Any]:
    """Reset prompt mixer blocks and combos back to built-in defaults."""
    MIXER_FILE.write_text(
        json.dumps(DEFAULT_MIXER_DATA, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return json.loads(json.dumps(DEFAULT_MIXER_DATA))


ASSET_LIBRARY_SPECS: list[tuple[str, str, str]] = [
    ("costume", "写实服装", "data/costume-zh.json"),
    ("costume-anime", "动漫服装", "costume-anime/data/costume-zh.json"),
    ("portrait", "人物脸型", "portrait/data/portrait-zh.json"),
    ("pose", "姿势线稿", "pose/data/pose-zh.json"),
    ("depth", "深度参考", "depth/data/depth-zh.json"),
    ("anime", "二次元人设", "anime/data/anime-zh.json"),
]

_ASSET_CACHE: dict[str, tuple[str, list[dict[str, Any]]]] = {}


class AssetImportPayload(BaseModel):
    source: str


def get_asset_repo_dir() -> Optional[Path]:
    """Return configured local asset repository directory (resolving relative paths under BASE_DIR)."""
    cfg = load_config()
    raw_dir = (cfg.get("asset_repo_dir") or "sample_assets").strip()
    if not raw_dir:
        return None
    p = Path(raw_dir)
    if not p.is_absolute():
        p = BASE_DIR / p
    return p if p.is_dir() else None


def to_asset_url(val: str) -> str:
    """Convert local repo relative path to /api/asset-file/... URL, keeping remote URLs intact."""
    s = (val or "").strip()
    if not s:
        return ""
    if s.startswith("http://") or s.startswith("https://"):
        return s
    cleaned = s.lstrip("/\\").replace("\\", "/")
    return f"/api/asset-file/{cleaned}"


def normalize_asset_entry(lib: str, row: dict[str, Any]) -> dict[str, Any]:
    """Normalize diverse asset JSON schemas into a unified card structure."""
    item_id = str(row.get("id") or "")
    thumb_raw = str(row.get("缩略图") or row.get("thumb") or "")
    full_raw = str(row.get("原图") or row.get("预览图") or row.get("full") or thumb_raw)

    if lib in ("costume", "costume-anime"):
        cat = str(row.get("分类") or "未分类")
        kw = row.get("关键词") or []
        kw_str = " ".join(str(x) for x in kw) if isinstance(kw, list) else str(kw)
        en_kw = str(row.get("英文关键词") or "")
        title = f"{item_id} · {cat}"
        subtitle = kw_str or en_kw
        tags = ", ".join([x for x in [kw_str, en_kw] if x])
    elif lib == "portrait":
        cat = str(row.get("类型") or "脸型")
        hair_len = str(row.get("发长") or "")
        hair_style = str(row.get("发型") or "")
        title = f"{item_id} · {cat}"
        subtitle = " / ".join([x for x in [hair_len, hair_style] if x]) or cat
        tags = ", ".join([x for x in [cat, hair_len, hair_style] if x])
    elif lib in ("pose", "depth"):
        cat = str(row.get("分类") or row.get("体系") or "姿势")
        name = str(row.get("姿势名称") or item_id)
        angle = str(row.get("角度") or "")
        sys_name = str(row.get("体系") or "")
        title = name
        subtitle = " · ".join([x for x in [row.get("姿势编号"), angle, sys_name] if x])
        tags = ", ".join([x for x in [name, angle, cat, sys_name] if x])
    else:  # anime
        cat = str(row.get("分类") or row.get("类型") or "二次元")
        name = str(row.get("名称") or item_id)
        en_tags = str(row.get("标签") or "")
        hair_color = str(row.get("发色") or "")
        title = f"{name} ({item_id})"
        subtitle = " · ".join([x for x in [row.get("类型"), hair_color, en_tags] if x])
        tags = ", ".join([x for x in [name, en_tags, hair_color, cat] if x])

    search_blob = " ".join(
        [item_id, cat, title, subtitle, tags]
    ).lower()
    return {
        "id": item_id,
        "lib": lib,
        "category": cat,
        "title": title,
        "subtitle": subtitle,
        "tags": tags,
        "thumb_url": to_asset_url(thumb_raw),
        "full_url": to_asset_url(full_raw),
        "search_blob": search_blob,
    }


def load_asset_library(lib: str) -> tuple[list[dict[str, Any]], list[str]]:
    """Load and cache normalized items + distinct categories for one asset library."""
    repo_dir = get_asset_repo_dir()
    if not repo_dir:
        return [], []

    spec = next((s for s in ASSET_LIBRARY_SPECS if s[0] == lib), None)
    if not spec:
        raise HTTPException(status_code=400, detail=f"未知资产库: {lib}")

    json_path = repo_dir / spec[2]
    if not json_path.is_file():
        return [], []

    cache_key = f"{repo_dir}|{lib}"
    cached = _ASSET_CACHE.get(cache_key)
    if cached and cached[0] == str(json_path.stat().st_mtime):
        items = cached[1]
    else:
        raw_list = json.loads(json_path.read_text(encoding="utf-8"))
        items = [
            normalize_asset_entry(lib, row)
            for row in raw_list
            if isinstance(row, dict)
        ]
        _ASSET_CACHE[cache_key] = (str(json_path.stat().st_mtime), items)

    cats = sorted({it["category"] for it in items if it.get("category")})
    return items, cats


@app.get("/api/asset-file/{rel_path:path}")
async def serve_asset_file(rel_path: str) -> FileResponse:
    """Safely serve local image files from configured asset_repo_dir."""
    repo_dir = get_asset_repo_dir()
    if not repo_dir:
        raise HTTPException(status_code=404, detail="本地资产仓库目录不存在或未配置。")

    repo_resolved = repo_dir.resolve()
    target = (repo_resolved / rel_path).resolve()
    try:
        target.relative_to(repo_resolved)
    except ValueError as exc:
        raise HTTPException(status_code=403, detail="非法路径访问。") from exc

    if not target.is_file():
        raise HTTPException(status_code=404, detail="资产文件不存在。")
    return FileResponse(target)


@app.get("/api/assets/summary")
async def get_assets_summary() -> dict[str, Any]:
    """Return availability and item counts for each asset sub-library."""
    repo_dir = get_asset_repo_dir()
    if not repo_dir:
        return {"available": False, "repo_dir": load_config().get("asset_repo_dir", ""), "libraries": []}

    libs = []
    for key, label, _ in ASSET_LIBRARY_SPECS:
        items, _ = load_asset_library(key)
        libs.append({"key": key, "label": label, "count": len(items)})
    return {"available": True, "repo_dir": str(repo_dir), "libraries": libs}


@app.get("/api/assets")
async def query_assets(
    lib: str = "costume",
    cat: str = "",
    q: str = "",
    page: int = 1,
    page_size: int = 60,
) -> dict[str, Any]:
    """Search and paginate items in a specific asset library."""
    items, categories = load_asset_library(lib)
    filtered = items
    if cat:
        filtered = [it for it in filtered if it.get("category") == cat]
    q_clean = (q or "").strip().lower()
    if q_clean:
        terms = [t for t in q_clean.split() if t]
        filtered = [
            it for it in filtered if all(t in it["search_blob"] for t in terms)
        ]

    total = len(filtered)
    page_size = max(12, min(120, page_size))
    total_pages = max(1, (total + page_size - 1) // page_size)
    page = max(1, min(page, total_pages))
    start = (page - 1) * page_size
    page_items = [
        {k: v for k, v in it.items() if k != "search_blob"}
        for it in filtered[start : start + page_size]
    ]
    return {
        "total": total,
        "page": page,
        "total_pages": total_pages,
        "categories": categories,
        "items": page_items,
    }


@app.post("/api/assets/import")
async def import_asset_as_ref(payload: AssetImportPayload) -> dict[str, str]:
    """Import a local or remote asset image into outputs/ as a reusable ref_asset_* file."""
    src = (payload.source or "").strip()
    if not src:
        raise HTTPException(status_code=400, detail="缺少资产图片地址。")

    src_hash = hashlib.md5(src.encode("utf-8")).hexdigest()[:12]
    for existing in OUTPUTS_DIR.glob(f"ref_asset_{src_hash}.*"):
        if existing.is_file():
            return {"filename": existing.name, "url": f"/outputs/{existing.name}"}

    raw: bytes
    mime_hint = ""
    if src.startswith("/api/asset-file/"):
        repo_dir = get_asset_repo_dir()
        if not repo_dir:
            raise HTTPException(status_code=404, detail="本地资产仓库目录未配置或不存在。")
        rel_path = src[len("/api/asset-file/") :]
        repo_resolved = repo_dir.resolve()
        target = (repo_resolved / rel_path).resolve()
        try:
            target.relative_to(repo_resolved)
        except ValueError as exc:
            raise HTTPException(status_code=403, detail="非法资产路径。") from exc
        if not target.is_file():
            raise HTTPException(status_code=404, detail="本地资产原图不存在。")
        raw = target.read_bytes()
        mime_hint = ext_to_mime(target.suffix.lower())
    elif src.startswith("http://") or src.startswith("https://"):
        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                resp = await client.get(src)
                if resp.status_code >= 400:
                    raise HTTPException(
                        status_code=502,
                        detail=f"拉取远端资产失败 ({resp.status_code})",
                    )
                raw = resp.content
                mime_hint = resp.headers.get("content-type", "")
        except httpx.RequestError as exc:
            raise HTTPException(status_code=502, detail=f"下载远端资产失败: {exc}") from exc
    else:
        raise HTTPException(status_code=400, detail="不支持的资产地址格式。")

    ext = guess_image_ext(raw, mime_hint)
    ref_name = f"ref_asset_{src_hash}{ext}"
    (OUTPUTS_DIR / ref_name).write_bytes(raw)
    return {"filename": ref_name, "url": f"/outputs/{ref_name}"}


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8788"))
    uvicorn.run(app, host="127.0.0.1", port=port)
