/* ==========================================================================
   Lumen Studio · 生产内核 core.js
   - 挂载到 globalThis.CORE（浏览器里即 window.CORE）
   - 默认实连（LIVE = true）；URL 带 ?demo=1 时进入演示模式（不真实扣费/删除）
   - 业务硬规则：
     1. 姿势参考图 → 提示词最前端强制「严格按照参考图姿势 」（单半角空格，无标点）
     2. 清空/删除图库 → 收藏作品自动保护（前端过滤 + 后端双保险）
     3. saveConfig → patch.api_key 为空/未提供时保留原 key，绝不覆盖为空串
   - Node 可直接加载（所有浏览器全局均判空，boot() 不自动调用）
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- 环境与存储安全封装 ---------------- */
  const hasWindow = typeof window !== 'undefined' && window !== null;
  const hasDocument = typeof document !== 'undefined' && document !== null;

  function getStore(key) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage.getItem(key);
      }
    } catch (_) {}
    return null;
  }
  function setStore(key, value) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(key, value);
      }
    } catch (_) {}
  }
  function getSessionStore(key) {
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage) {
        return sessionStorage.getItem(key);
      }
    } catch (_) {}
    return null;
  }
  function setSessionStore(key, value) {
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage) {
        sessionStorage.setItem(key, value);
      }
    } catch (_) {}
  }

  const searchStr = (typeof location !== 'undefined' && location && typeof location.search === 'string')
    ? location.search
    : '';
  const LIVE = new URLSearchParams(searchStr).get('demo') !== '1';
  const POSE_PREFIX = '严格按照参考图姿势';

  /* ---------------- 事件 ---------------- */
  const listeners = {};
  const on = (evt, fn) => ((listeners[evt] = listeners[evt] || []).push(fn), () => off(evt, fn));
  const off = (evt, fn) => (listeners[evt] = (listeners[evt] || []).filter((f) => f !== fn));
  const emit = (evt, data) => (listeners[evt] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });

  /* ---------------- 选项（与主页面完全一致） ---------------- */
  const OPTIONS = {
    moderation: [
      { value: 'low', label: 'low', hint: '宽松 · 推荐' },
      { value: 'auto', label: 'auto', hint: '官方默认' },
    ],
    size: [
      { group: '自动', items: [{ value: 'auto', label: 'auto', ratio: '自动' }] },
      { group: '1K 标准', items: [
        { value: '1024x1024', label: '1024×1024', ratio: '1:1' },
        { value: '1536x1024', label: '1536×1024', ratio: '3:2 横' },
        { value: '1024x1536', label: '1024×1536', ratio: '2:3 竖' },
      ] },
      { group: '2K 高清', items: [
        { value: '2048x2048', label: '2048×2048', ratio: '1:1 方图' },
        { value: '1152x2048', label: '1152×2048', ratio: '9:16 竖屏' },
        { value: '2048x1152', label: '2048×1152', ratio: '16:9 横屏' },
        { value: '1536x2048', label: '1536×2048', ratio: '3:4 立绘' },
        { value: '2048x1536', label: '2048×1536', ratio: '4:3 横图' },
      ] },
      { group: '4K 超清', items: [
        { value: '2160x3840', label: '2160×3840', ratio: '9:16 竖屏' },
        { value: '3840x2160', label: '3840×2160', ratio: '16:9 横屏' },
        { value: '2448x3264', label: '2448×3264', ratio: '3:4 立绘' },
        { value: '3264x2448', label: '3264×2448', ratio: '4:3 横图' },
        { value: '2880x2880', label: '2880×2880', ratio: '1:1 方图' },
      ] },
    ],
    quality: [
      { value: 'auto', label: 'auto' }, { value: 'low', label: 'low' },
      { value: 'medium', label: 'medium' }, { value: 'high', label: 'high' },
    ],
    n: [{ value: 1, label: '1 张' }, { value: 2, label: '2 张' }, { value: 4, label: '4 张' }],
    background: [
      { value: 'auto', label: 'auto' }, { value: 'opaque', label: '不透明' }, { value: 'transparent', label: '透明 PNG' },
    ],
    concurrency: [1, 2, 3, 4, 5].map((v) => ({ value: v, label: `${v} 路${v === 3 ? ' · 推荐' : ''}` })),
  };
  const sizeMeta = (v) => {
    for (const g of OPTIONS.size) for (const it of g.items) if (it.value === v) return { ...it, group: g.group };
    return { value: v, label: v || 'auto', ratio: '', group: '' };
  };

  /* ---------------- 状态 ---------------- */
  const PARAMS_KEY = 'lumen_params';
  const LEGACY_PARAMS_KEY = 'claude_lab_params';
  const CONCURRENCY_KEY = 'gpt_img_concurrency';
  const REFS_SESSION_KEY = 'studio_refs_v1';

  const savedParams = (() => {
    try {
      const raw = getStore(PARAMS_KEY);
      if (raw != null) return JSON.parse(raw || '{}');
      const legacy = getStore(LEGACY_PARAMS_KEY);
      if (legacy != null) return JSON.parse(legacy || '{}');
      return {};
    } catch (_) {
      return {};
    }
  })();

  const savedRefs = (() => {
    try {
      const raw = getSessionStore(REFS_SESSION_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((r) => r && typeof r === 'object') : [];
    } catch (_) {
      return [];
    }
  })();

  const state = {
    live: LIVE,
    config: {},
    gallery: [],
    history: [],
    mixer: { groups: [], saved_combos: [] },
    refs: savedRefs, // {id, kind:'upload'|'output'|'asset', src, value, name, isPose, lib}
    params: Object.assign({ size: '1536x2048', quality: 'auto', n: 1, moderation: 'low', background: 'auto' }, savedParams),
    concurrency: Math.min(5, Math.max(1, Number(getStore(CONCURRENCY_KEY)) || 3)),
    queue: [], active: [], finished: [],
  };

  function setParam(key, value) {
    if (key === 'concurrency') {
      state.concurrency = Math.min(5, Math.max(1, Number(value) || 3));
      setStore(CONCURRENCY_KEY, String(state.concurrency));
      pump();
    } else {
      state.params[key] = key === 'n' ? Number(value) : value;
      setStore(PARAMS_KEY, JSON.stringify(state.params));
    }
    emit('params', state.params);
  }

  /* ---------------- API ---------------- */
  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok && !opts.allowError) throw new Error((data && data.detail) || `HTTP ${res.status}`);
    return data;
  }

  /* ---------------- 设置 ---------------- */
  async function loadConfig() {
    try { state.config = await api('/api/config'); } catch (_) { state.config = {}; }
    emit('config', state.config);
    return state.config;
  }

  async function saveConfig(patch = {}) {
    const cur = state.config || {};
    const p = patch && typeof patch === 'object' ? patch : {};
    const hasNewKey = p.api_key !== undefined && p.api_key !== null && String(p.api_key).trim() !== '';
    const apiKey = hasNewKey ? String(p.api_key).trim() : (cur.api_key || '');

    const pick = (key, fallback = '') => {
      if (p[key] !== undefined && p[key] !== null) return String(p[key]).trim();
      if (cur[key] !== undefined && cur[key] !== null) return String(cur[key]).trim();
      return fallback;
    };

    const payload = {
      base_url: pick('base_url', ''),
      api_key: apiKey,
      image_model: pick('image_model', 'gpt-image-1') || cur.image_model || 'gpt-image-1',
      text_model: pick('text_model', 'gpt-4o-mini') || cur.text_model || 'gpt-4o-mini',
      default_moderation: pick('default_moderation', 'low') || cur.default_moderation || 'low',
      asset_repo_dir: pick('asset_repo_dir', 'sample_assets') || cur.asset_repo_dir || 'sample_assets',
    };

    const saved = await api('/api/config', { method: 'POST', body: payload });
    const prevRepo = cur.asset_repo_dir;
    state.config = (saved && typeof saved === 'object') ? saved : payload;
    if (state.config.asset_repo_dir !== prevRepo) assetSummaryCache = null;
    emit('config', state.config);
    toast('设置已保存');
    return state.config;
  }

  async function fetchModels(baseUrl, apiKey) {
    const body = {};
    if (baseUrl !== undefined && baseUrl !== null && String(baseUrl).trim() !== '') {
      body.base_url = String(baseUrl).trim();
    }
    if (apiKey !== undefined && apiKey !== null && String(apiKey).trim() !== '') {
      body.api_key = String(apiKey).trim();
    }
    const data = await api('/api/models', { method: 'POST', body });
    return (data && Array.isArray(data.models)) ? data.models : [];
  }

  const isConnected = () => Boolean(state.config.base_url && state.config.api_key);
  const maskedKey = () => {
    const k = state.config.api_key || '';
    return k ? `${k.slice(0, 3)}••••••${k.slice(-4)}` : '未填写';
  };

  /* ---------------- 图库与历史 ---------------- */
  async function loadGallery() {
    const data = await api('/api/gallery');
    state.gallery = (data && data.items) || [];
    emit('gallery', state.gallery);
    return state.gallery;
  }
  async function loadHistory() {
    try { state.history = ((await api('/api/history')) || {}).items || []; } catch (_) { state.history = []; }
    emit('history', state.history);
    return state.history;
  }
  const galleryByName = (fn) => state.gallery.find((g) => g.filename === fn);
  const favCount = () => state.gallery.reduce((s, g) => s + (g.favorite ? 1 : 0), 0);

  async function toggleFavorite(filename, desired = null) {
    const item = galleryByName(filename);
    const prev = item ? item.favorite : false;
    const want = desired === null ? !prev : Boolean(desired);
    if (item) { item.favorite = want; emit('favorite', { filename, favorite: want }); }
    try {
      const r = await api('/api/gallery/favorite', { method: 'POST', body: { filename, favorite: want } });
      if (item) item.favorite = Boolean(r.favorite);
      emit('favorite', { filename, favorite: item ? item.favorite : want });
      toast(want ? '已收藏 · 清空图库时将被保护' : '已取消收藏');
      return r.favorite;
    } catch (e) {
      if (item) { item.favorite = prev; emit('favorite', { filename, favorite: prev }); }
      toast(`收藏失败：${e.message}`, 'error');
      return prev;
    }
  }

  /** 清空图库预演：收藏保护。 */
  function planClearGallery(filenames) {
    const pool = filenames ? state.gallery.filter((g) => filenames.includes(g.filename)) : state.gallery;
    const protectedItems = pool.filter((g) => g.favorite);
    const deletable = pool.filter((g) => !g.favorite);
    return { deletable, protectedItems };
  }

  /** 删除图库文件（只提交未收藏项，返回 { deleted, protected }） */
  async function deleteGalleryFiles(filenames) {
    const input = Array.isArray(filenames)
      ? filenames
      : (filenames ? [filenames] : state.gallery.map((g) => g.filename));
    const favSet = new Set(state.gallery.filter((g) => g.favorite).map((g) => g.filename));
    const seen = new Set();
    const toDelete = [];
    let frontendProtected = 0;

    for (const fn of input) {
      if (!fn || seen.has(fn)) continue;
      seen.add(fn);
      if (favSet.has(fn)) frontendProtected += 1;
      else toDelete.push(fn);
    }

    if (!LIVE) {
      toast(`演示模式：将删除 ${toDelete.length} 张、保护 ${frontendProtected} 张收藏（未实际删除）`);
      return { deleted: 0, protected: frontendProtected, demo: true };
    }

    if (!toDelete.length) {
      if (frontendProtected > 0) {
        toast(`所选 ${frontendProtected} 张均为收藏图片，已自动保护未删除`);
      }
      return { deleted: 0, protected: frontendProtected };
    }

    // 双保险：前端只提交未收藏文件，后端也会再次跳过收藏
    const r = await api('/api/gallery/delete', { method: 'POST', body: { filenames: toDelete } });
    const deleted = Number((r && r.deleted) || 0);
    const protectedCount = frontendProtected + Number((r && r.skipped_favorites) || 0);
    await loadGallery();
    if (protectedCount > 0 && deleted > 0) {
      toast(`已删除 ${deleted} 张 · 收藏保护 ${protectedCount} 张`);
    } else if (protectedCount > 0) {
      toast(`所选 ${protectedCount} 张均为收藏图片，已自动保护未删除`);
    } else {
      toast(`已删除 ${deleted} 张图片`);
    }
    return { deleted, protected: protectedCount };
  }

  async function executeClearGallery(filenames) {
    const targetNames = filenames ? filenames : state.gallery.map((g) => g.filename);
    return deleteGalleryFiles(targetNames);
  }

  async function openOutputsFolder() {
    return api('/api/gallery/open-folder', { method: 'POST' });
  }

  async function deleteHistoryItem(id) {
    const r = await api(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
    state.history = state.history.filter((h) => h.id !== id);
    emit('history', state.history);
    return r;
  }

  async function clearHistory() {
    const r = await api('/api/history', { method: 'DELETE' });
    state.history = [];
    emit('history', state.history);
    return r;
  }

  async function prepareZip(filenames) {
    const r = await api('/api/gallery/prepare-zip', { method: 'POST', body: { filenames } });
    if (hasDocument && document.createElement && document.body) {
      const a = document.createElement('a');
      a.href = r.download_url; a.download = r.filename; document.body.appendChild(a); a.click(); a.remove();
    }
    toast(`已打包 ${r.count} 张 · ${fmtBytes(r.size)}`);
    return r;
  }

  /* ---------------- 提示词工具 ---------------- */
  async function reversePrompt(filename) {
    if (!filename) throw new Error('缺少图片文件名');
    if (!LIVE) {
      await sleep(1200);
      const demoText = '高清动漫插画立绘，赛璐璐平涂与电影感体积光影，线条利落干净，角色五官鲜明，服饰层次清晰，中景分镜构图，色彩通透协调。';
      const item = galleryByName(filename);
      if (item) {
        item.prompt = demoText;
        emit('gallery', state.gallery);
      }
      return demoText;
    }
    const r = await api('/api/gallery/reverse-prompt', { method: 'POST', body: { filename } });
    const promptText = (r && r.prompt) || '';
    let changed = false;
    state.gallery.forEach((g) => {
      if (g.filename === filename) { g.prompt = promptText; changed = true; }
    });
    if (changed) emit('gallery', state.gallery);
    return promptText;
  }

  async function updatePrompt(filename, prompt) {
    if (!filename) throw new Error('缺少图片文件名');
    const newPrompt = String(prompt || '').trim();
    const r = await api('/api/gallery/update-prompt', { method: 'POST', body: { filename, prompt: newPrompt } });
    const savedPrompt = (r && r.prompt !== undefined) ? r.prompt : newPrompt;
    state.gallery.forEach((g) => {
      if (g.filename === filename) g.prompt = savedPrompt;
    });
    state.history.forEach((h) => {
      if (Array.isArray(h.output_files)) {
        const match = h.output_files.some((fn) => String(fn).split(/[\\/]/).pop() === filename);
        if (match) h.prompt = savedPrompt;
      }
    });
    emit('gallery', state.gallery);
    emit('history', state.history);
    return r;
  }

  /* ---------------- 资产库 ---------------- */
  const ANGLES = [
    { key: '正面', suffix: 'front', short: '正' },
    { key: '斜侧', suffix: 'diag', short: '斜' },
    { key: '侧面', suffix: 'side', short: '侧' },
    { key: '俯视', suffix: 'high', short: '俯' },
    { key: '仰视', suffix: 'low', short: '仰' },
  ];
  const LIB_META = {
    costume: { label: '写实服装', en: 'Costume', pose: false },
    'costume-anime': { label: '动漫服装', en: 'Anime Costume', pose: false },
    portrait: { label: '人物脸型', en: 'Portrait', pose: false },
    pose: { label: '姿势线稿', en: 'Pose', pose: true },
    depth: { label: '深度参考', en: 'Depth', pose: true },
    anime: { label: '二次元人设', en: 'Character', pose: false },
  };
  let assetSummaryCache = null;
  async function assetSummary() {
    if (assetSummaryCache) return assetSummaryCache;
    try { assetSummaryCache = await api('/api/assets/summary'); } catch (_) { assetSummaryCache = { available: false, libraries: [] }; }
    return assetSummaryCache;
  }
  async function queryAssets({ lib = 'costume', cat = '', q = '', page = 1, page_size = 60 } = {}) {
    const qs = new URLSearchParams({ lib, cat, q, page, page_size });
    const data = await api(`/api/assets?${qs}`);
    // 姿势 / 深度：把同一姿势的 5 个视角合成一张卡
    if (lib === 'pose' || lib === 'depth') data.groups = groupAngles(data.items);
    return data;
  }
  function groupAngles(items) {
    const map = new Map();
    for (const it of items) {
      const m = String(it.id).match(/^(.*)_(front|diag|side|high|low)$/);
      const gid = m ? m[1] : it.id;
      const angle = m ? (ANGLES.find((a) => a.suffix === m[2]) || ANGLES[0]).key : '正面';
      if (!map.has(gid)) map.set(gid, { groupId: gid, lib: it.lib, title: it.title, category: it.category, subtitle: it.subtitle, views: {} });
      map.get(gid).views[angle] = it;
    }
    return [...map.values()].map((g) => {
      g.angles = ANGLES.filter((a) => g.views[a.key]).map((a) => a.key);
      g.code = (g.subtitle || '').split('·')[0].trim();
      return g;
    });
  }
  function isPoseAsset(item) {
    if (!item) return false;
    if (item.lib === 'pose' || item.lib === 'depth') return true;
    if (item.lib === 'anime') return `${item.category || ''} ${item.subtitle || ''} ${item.title || ''}`.includes('姿势');
    return false;
  }
  async function importAsset(source) {
    const r = await api('/api/assets/import', { method: 'POST', body: { source } });
    return r && r.filename;
  }
  function enqueueAssetBatch(assets, prompt, baseRefs = state.refs) {
    const list = Array.isArray(assets) ? assets : [];
    if (!list.length) return [];
    const basePrompt = String(prompt || '').trim() ||
      '保持人物五官、体型与画风高度一致，自然穿戴或呈现所给参考资产中的服装/姿态细节，构图完整，光影协调自然。';
    const baseList = (baseRefs || state.refs || []).map((r) => ({ ...r }));
    const jobs = [];
    for (const item of list) {
      if (!item) continue;
      const pose = isPoseAsset(item) || Boolean(item.isPose);
      const assetRef = item.kind
        ? { ...item, isPose: pose }
        : {
            id: `ref${++refSeq}`,
            kind: 'asset',
            src: item.thumb_url || item.full_url || '',
            full: item.full_url || item.thumb_url || '',
            value: item.full_url || item.thumb_url || '',
            name: item.title || '',
            isPose: pose,
            lib: item.lib || '',
          };
      const mergedRefs = [...baseList, assetRef];
      const assetHint = item.tags || item.subtitle || item.title;
      const jobPrompt = assetHint ? `${basePrompt}\n\n[参考资产要素: ${assetHint}]` : basePrompt;
      const job = enqueue(jobPrompt, { refs: mergedRefs, params: { n: 1 } });
      if (!job) break;
      jobs.push(job);
    }
    if (jobs.length) toast(`已将 ${jobs.length} 个资产任务批量加入并发队列`);
    return jobs;
  }

  /* ---------------- 提示词规则 ---------------- */
  /** 强制姿势前缀：前缀与正文间只用一个半角空格，剥离前缀后可能出现的标点/空白 */
  function ensurePosePrefix(text) {
    let t = String(text || '').trim();
    if (!t) return POSE_PREFIX;
    if (t.startsWith(POSE_PREFIX)) {
      t = t.slice(POSE_PREFIX.length);
    }
    t = t.replace(/^[\s，,。:：、]+/, '');
    return t ? `${POSE_PREFIX} ${t}` : POSE_PREFIX;
  }
  const hasPoseRef = () => state.refs.some((r) => r.isPose);
  /** 输入框实时联动：有姿势参考图时，把前缀放到最前（不加标点） */
  function applyPosePrefixToText(text) {
    if (!hasPoseRef()) return text;
    const cur = String(text || '');
    if (!cur.trim()) return `${POSE_PREFIX} `;
    const trailing = (cur.match(/\s*$/) || [''])[0];
    const clean = ensurePosePrefix(cur);
    return clean === POSE_PREFIX ? `${POSE_PREFIX} ` : `${clean}${trailing}`;
  }

  /* ---------------- 参考图 ---------------- */
  let refSeq = savedRefs.reduce((mx, r) => {
    const m = String((r && r.id) || '').match(/^ref(\d+)$/);
    return m ? Math.max(mx, Number(m[1])) : mx;
  }, 0);
  function persistRefs() {
    const compact = state.refs.filter(
      (r) => r && !(r.kind === 'upload' && String(r.value || '').length > 1500000)
    );
    setSessionStore(REFS_SESSION_KEY, JSON.stringify(compact));
  }
  function addRef(ref) {
    if (ref.value && state.refs.some((r) => r.value === ref.value)) { toast('这张参考图已在参考栏'); return null; }
    const r = Object.assign({ id: `ref${++refSeq}` }, ref);
    state.refs.push(r);
    persistRefs();
    emit('refs', state.refs);
    if (r.isPose) emit('pose-ref', r);
    return r;
  }
  function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type && f.type.startsWith('image/'));
    if (typeof FileReader === 'function') {
      files.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => addRef({ kind: 'upload', src: reader.result, value: reader.result, name: file.name || '粘贴图片' });
        reader.readAsDataURL(file);
      });
    }
    if (files.length) toast(`已添加 ${files.length} 张参考图`);
    return files.length;
  }
  function addOutputRef(item) {
    const r = addRef({ kind: 'output', src: item.url, value: item.filename, name: item.filename, isPose: false });
    if (r) toast('已设为参考图 · 基于此图继续改');
    return r;
  }
  function addAssetRef(asset) {
    const pose = isPoseAsset(asset);
    const r = addRef({ kind: 'asset', src: asset.thumb_url, full: asset.full_url, value: asset.full_url, name: asset.title, isPose: pose, lib: asset.lib });
    if (r) toast(pose ? `姿势参考已加入 · 提示词已自动前置「${POSE_PREFIX}」` : '资产已设为参考图');
    return r;
  }
  function removeRef(id) { state.refs = state.refs.filter((r) => r.id !== id); persistRefs(); emit('refs', state.refs); }
  function clearRefs() { state.refs = []; persistRefs(); emit('refs', state.refs); }

  /** 全局 Ctrl+V 粘贴图片 */
  function bindPaste() {
    if (!hasWindow || !window.addEventListener) return;
    window.addEventListener('paste', (e) => {
      const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
      const files = items.filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
      if (files.length) { e.preventDefault(); addFiles(files); }
    });
  }
  /** 拖拽上传 */
  function bindDrop(target, onHover) {
    const el = target || (hasDocument ? document : null);
    if (!el || !el.addEventListener) return;
    let depth = 0;
    el.addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; onHover && onHover(true); e.preventDefault(); } });
    el.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    el.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) onHover && onHover(false); });
    el.addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; onHover && onHover(false); addFiles(e.dataTransfer.files); });
  }
  const hasFiles = (e) => Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files');

  /* ---------------- 混搭 ---------------- */
  let mixerCache = null;

  function getMixerItemMap(groups) {
    const map = {};
    (groups || []).forEach((g) => {
      (g.items || []).forEach((it) => {
        map[it.id] = it;
      });
    });
    return map;
  }

  async function loadMixer(force = false) {
    if (mixerCache && !force) return mixerCache;
    try {
      const data = await api('/api/mixer');
      mixerCache = {
        groups: (data && Array.isArray(data.groups)) ? data.groups : [],
        saved_combos: (data && Array.isArray(data.saved_combos)) ? data.saved_combos : [],
      };
    } catch (_) {
      mixerCache = { groups: [], saved_combos: [] };
    }
    state.mixer = mixerCache;
    emit('mixer', mixerCache);
    return mixerCache;
  }

  async function saveMixer(data) {
    const src = data || state.mixer || { groups: [], saved_combos: [] };
    const payload = {
      groups: Array.isArray(src.groups) ? src.groups : [],
      saved_combos: Array.isArray(src.saved_combos) ? src.saved_combos : [],
    };
    const saved = await api('/api/mixer', { method: 'POST', body: payload });
    mixerCache = {
      groups: (saved && Array.isArray(saved.groups)) ? saved.groups : payload.groups,
      saved_combos: (saved && Array.isArray(saved.saved_combos)) ? saved.saved_combos : payload.saved_combos,
    };
    state.mixer = mixerCache;
    emit('mixer', mixerCache);
    return mixerCache;
  }

  async function resetMixer() {
    await api('/api/mixer/reset', { method: 'POST' });
    return loadMixer(true);
  }

  /**
   * 检测当前参考图与混搭积木维度的冲突关系（人脸图接管面部；服饰图接管廓形/材质/叠穿；姿势图接管动作表演）
   * @param {Array} [refs=state.refs]
   */
  function getMixerRefConflicts(refs = state.refs) {
    const list = Array.isArray(refs) ? refs : [];
    const hasCostume = list.some((r) => r && r.kind === 'asset' && !r.isPose && (r.lib === 'costume' || r.lib === 'costume-anime'));
    const hasPortrait = list.some((r) => r && r.kind === 'asset' && !r.isPose && r.lib === 'portrait');
    const hasPose = list.some((r) => r && (r.isPose || (r.kind === 'asset' && (r.lib === 'pose' || r.lib === 'depth'))));
    const groups = {};
    if (hasPortrait) {
      groups.face = 'portrait';
    }
    if (hasCostume) {
      groups.structure = 'costume';
      groups.material = 'costume';
      groups.coverage = 'costume';
    }
    if (hasPose) {
      groups.pose_action = 'pose';
      groups.camera = 'pose';
    }
    return { hasCostume, hasPortrait, hasPose, groups };
  }

  function toSkipSet(skipGroups) {
    const set = new Set();
    if (!skipGroups) return set;
    if (skipGroups instanceof Set) return skipGroups;
    if (Array.isArray(skipGroups)) {
      skipGroups.forEach((k) => { if (k) set.add(k); });
      return set;
    }
    if (typeof skipGroups === 'object') {
      Object.keys(skipGroups).forEach((k) => { if (skipGroups[k]) set.add(k); });
    }
    return set;
  }

  /**
   * 组装混搭提示词（2参调用保持与现网 static/index.html L3984 逐字等价；第3参支持智能避让与拆分组装）
   * @param {Record<string, string[]>} selections
   * @param {boolean} includeNegatives
   * @param {{ skipGroups?: Set<string>|string[]|Record<string, boolean>, costumeAnchor?: boolean, portraitAnchor?: boolean }} [opts]
   */
  function assembleMixerPrompt(selections, includeNegatives, opts = {}) {
    const sel = selections || {};
    const skipSet = toSkipSet(opts && opts.skipGroups);
    const itemMap = getMixerItemMap(state.mixer && state.mixer.groups);
    const getTexts = (key) => (
      skipSet.has(key)
        ? []
        : (sel[key] || []).map((id) => itemMap[id]?.text).filter(Boolean)
    );

    const parts = [];
    const role = getTexts('role');
    if (role.length) parts.push(role.join(' '));

    const face = getTexts('face');
    const faceBlocks = [];
    if (opts && opts.portraitAnchor && skipSet.has('face')) {
      faceBlocks.push('人物五官、脸型轮廓与面部神态严格还原参考图中的人物面部特征。');
    }
    if (face.length) faceBlocks.push(face.join(' '));
    if (faceBlocks.length) parts.push(`**面部设计：**\n${faceBlocks.join('\n')}`);

    const skin = getTexts('skin');
    if (skin.length) parts.push(`**上色画风与笔触：**\n${skin.join(' ')}`);

    const hair = getTexts('hair');
    if (hair.length) parts.push(`**发型与辨识度特征：**\n${hair.join(' ')}`);

    const struct = getTexts('structure');
    const mat = getTexts('material');
    const cov = getTexts('coverage');
    const acc = getTexts('accessories');
    const dressLines = [];
    if (
      opts && opts.costumeAnchor
      && (skipSet.has('structure') || skipSet.has('material') || skipSet.has('coverage'))
    ) {
      dressLines.push('服装完全还原参考图的版型、配色与面料细节。');
    }
    dressLines.push(...struct, ...mat, ...cov);
    if (acc.length) dressLines.push(acc.join('；') + '。');
    if (dressLines.length) {
      parts.push(`**服装设定：**\n${dressLines.join('\n')}`);
    }

    const bodyDetails = getTexts('body_detail');
    if (bodyDetails.length) {
      parts.push(`**头身比与设定规范：**\n${bodyDetails.join(' ')}`);
    }

    const boosts = getTexts('style_boost');
    if (boosts.length) {
      parts.push(`**分镜张力与特效：**\n${boosts.join(' ')}`);
    }

    const poseAction = getTexts('pose_action');
    if (poseAction.length) parts.push(poseAction.join(' '));

    const sceneLighting = getTexts('scene_lighting');
    if (sceneLighting.length) parts.push(sceneLighting.join(' '));

    const cam = getTexts('camera');
    if (cam.length) parts.push(cam.join('\n\n'));

    if (includeNegatives && !skipSet.has('negatives')) {
      const negs = getTexts('negatives');
      if (negs.length) {
        parts.push(`**负面提示词：**\n${negs.join('，')}。`);
      }
    }
    return parts.join('\n\n').trim();
  }

  /**
   * 按组随机生成混搭 selections
   * @param {Record<string, string[]>} base - 基础已选集合
   * @param {Record<string, boolean>} locks - 锁定的 groupKey 映射（为 true 的组保持不变）
   * @param {() => number} [rng=Math.random] - 可注入的随机函数，返回 [0, 1)
   * @param {{ skipGroups?: Set<string>|string[]|Record<string, boolean> }} [opts]
   */
  function buildRandomSelections(base, locks, rng = Math.random, opts = {}) {
    const next = JSON.parse(JSON.stringify(base || {}));
    const lockMap = locks || {};
    const skipSet = toSkipSet(opts && opts.skipGroups);
    const rand = typeof rng === 'function' ? rng : Math.random;
    const groups = (state.mixer && state.mixer.groups) || [];
    groups.forEach((g) => {
      if (lockMap[g.key] || skipSet.has(g.key)) return;
      const items = g.items || [];
      if (!items.length) return;
      if (g.key === 'negatives') {
        const baseNeg = items.find((i) => i.id === 'neg_base');
        next[g.key] = baseNeg ? [baseNeg.id] : [items[0].id];
      } else if (g.key === 'accessories') {
        const count = rand() < 0.45 ? 0 : (rand() < 0.7 ? 1 : 2);
        const shuffled = [...items].sort(() => rand() - 0.5);
        next[g.key] = shuffled.slice(0, count).map((i) => i.id);
      } else if (g.key === 'style_boost' || g.key === 'body_detail') {
        const count = rand() < 0.5 ? 1 : 2;
        const shuffled = [...items].sort(() => rand() - 0.5);
        next[g.key] = shuffled.slice(0, count).map((i) => i.id);
      } else {
        const idx = Math.min(items.length - 1, Math.floor(rand() * items.length));
        next[g.key] = [items[idx].id];
      }
    });
    return next;
  }

  function listCombos() {
    return ((state.mixer && state.mixer.saved_combos) || []).slice();
  }

  async function saveCombo(name, selections, includeNegatives = true) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('方案名称不能为空');
    if (!mixerCache) await loadMixer();
    const combo = {
      id: `combo_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
      name: cleanName,
      include_negatives: includeNegatives !== false,
      selections: JSON.parse(JSON.stringify(selections || {})),
    };
    const nextCombos = [combo, ...((state.mixer && state.mixer.saved_combos) || [])];
    await saveMixer({ groups: (state.mixer && state.mixer.groups) || [], saved_combos: nextCombos });
    return combo;
  }

  async function deleteCombo(id) {
    if (!mixerCache) await loadMixer();
    const nextCombos = ((state.mixer && state.mixer.saved_combos) || []).filter((c) => c.id !== id);
    await saveMixer({ groups: (state.mixer && state.mixer.groups) || [], saved_combos: nextCombos });
    return listCombos();
  }

  async function randomMix(opts = {}) {
    const data = await loadMixer();
    const autoYield = opts.autoYield !== false;
    const conflicts = autoYield
      ? getMixerRefConflicts(opts.refs !== undefined ? opts.refs : state.refs)
      : { hasCostume: false, hasPortrait: false, hasPose: false, groups: {} };
    const forced = opts.forcedGroups || {};
    const skipGroups = new Set();
    Object.keys(conflicts.groups).forEach((k) => {
      if (!forced[k]) skipGroups.add(k);
    });

    const selections = buildRandomSelections(opts.base || {}, opts.locks || {}, opts.rng, { skipGroups });
    const includeNegatives = Boolean(opts.includeNegatives);
    const prompt = assembleMixerPrompt(selections, includeNegatives, {
      skipGroups,
      costumeAnchor: conflicts.hasCostume,
      portraitAnchor: conflicts.hasPortrait,
    });
    const itemMap = getMixerItemMap(data.groups);
    const chosen = [];
    for (const g of data.groups || []) {
      if (skipGroups.has(g.key)) continue;
      if (g.key === 'negatives' && !includeNegatives) continue;
      const ids = selections[g.key] || [];
      const groupName = String(g.title || g.key).replace(/^\d+[AB]?\.\s*/, '');
      for (const id of ids) {
        const it = itemMap[id];
        if (it) chosen.push({ group: groupName, label: it.label });
      }
    }
    return {
      prompt,
      chosen,
      selections,
      skippedGroups: Array.from(skipGroups),
      conflicts,
    };
  }

  /* ---------------- 优化防误杀词 ---------------- */
  async function optimizePrompt(prompt, reason = '') {
    const p = String(prompt || '').trim();
    if (!p) throw new Error('提示词为空');
    if (!LIVE) {
      await sleep(1400);
      const pose = p.startsWith(POSE_PREFIX);
      const body = pose ? p.slice(POSE_PREFIX.length).replace(/^[\s，,。:：、]+/, '') : p;
      const out = `${pose ? POSE_PREFIX + ' ' : ''}high quality anime character illustration, clean lineart, cel shading, crisp silhouette, expressive eyes, balanced dynamic composition — ${body.slice(0, 120)}${body.length > 120 ? '…' : ''}`;
      return { optimized: out, demo: true };
    }
    const reqBody = { prompt: p };
    if (reason) reqBody.reason = String(reason);
    const r = await api('/api/optimize-prompt', { method: 'POST', body: reqBody });
    let out = (r && r.optimized_prompt) || p;
    if (p.startsWith(POSE_PREFIX)) out = ensurePosePrefix(out);
    return { optimized: out, demo: false };
  }

  /* ---------------- 参考图分工引导与生成队列（默认 3 并发） ---------------- */
  function orderedRefsForApi(refs) {
    const list = Array.isArray(refs) ? refs.filter(Boolean) : [];
    const uploads = list.filter((r) => r.kind === 'upload');
    const outputs = list.filter((r) => r.kind === 'output');
    const assets = list.filter((r) => r.kind === 'asset');
    const others = list.filter((r) => r.kind !== 'upload' && r.kind !== 'output' && r.kind !== 'asset');
    return [...uploads, ...outputs, ...assets, ...others];
  }
  function refRoleDesc(r) {
    if (!r) return '参考画面主体与风格';
    if (r.isPose || r.lib === 'pose' || r.lib === 'depth') return '严格还原姿势与动作结构';
    if (r.lib === 'portrait') return '严格还原人物五官、脸型与面部特征';
    if (r.lib === 'costume' || r.lib === 'costume-anime') return '严格还原服装版型、配色与面料细节';
    return '参考画面主体与风格';
  }
  function buildRefGuidance(refs) {
    const ordered = orderedRefsForApi(refs);
    if (!ordered.length) return '';
    const hasRoleAsset = ordered.some(
      (r) => r.lib === 'portrait' || r.lib === 'costume' || r.lib === 'costume-anime'
    );
    if (ordered.length < 2 && !hasRoleAsset) return '';
    return `[参考图分工：${ordered.map((r, idx) => `图${idx + 1}${refRoleDesc(r)}`).join('；')}]`;
  }

  let jobSeq = 0;
  function enqueue(promptRaw, overrides = {}) {
    let prompt = String(promptRaw || '').trim();
    const refs = (overrides.refs || state.refs).map((r) => ({ ...r }));
    if (!prompt && !refs.length) { toast('请输入提示词', 'error'); return null; }
    const hasPose = refs.some((r) => r.isPose);
    const guidance = buildRefGuidance(refs);
    if (guidance && !prompt.includes('[参考图分工：')) {
      let body = prompt;
      if (hasPose && body.startsWith(POSE_PREFIX)) {
        body = body.slice(POSE_PREFIX.length).replace(/^[\s，,。:：、]+/, '');
      }
      prompt = body ? `${guidance}\n\n${body}` : guidance;
    }
    if (hasPose) prompt = ensurePosePrefix(prompt); // 硬规则
    if (!prompt) { toast('请输入提示词', 'error'); return null; }
    if (LIVE && !isConnected()) { toast('尚未配置网关，请先打开「连接与模型」', 'error'); emit('need-settings'); return null; }
    const job = {
      id: `job${++jobSeq}`, prompt, refs,
      params: Object.assign({}, state.params, overrides.params || {}),
      model: state.config.image_model || 'gpt-image-1',
      status: 'queued', createdAt: Date.now(), startedAt: 0, progress: 0, results: [], error: '',
      record: null, policy: false,
      mode: refs.length ? 'edit' : 'generate', demo: !LIVE,
    };
    state.queue.push(job);
    emit('queue', snapshot());
    pump();
    return job;
  }
  function enqueueCopies(promptRaw, count = state.params.n, overrides = {}) {
    const total = Math.max(1, Math.min(8, Number(count) || 1));
    const baseParams = Object.assign({}, overrides.params || {}, { n: 1 });
    const jobs = [];
    for (let i = 0; i < total; i += 1) {
      const job = enqueue(promptRaw, { ...overrides, params: baseParams });
      if (!job) break;
      jobs.push(job);
    }
    return jobs;
  }
  function pump() {
    while (state.active.length < state.concurrency && state.queue.length) {
      const job = state.queue.shift();
      state.active.push(job);
      run(job);
    }
    emit('queue', snapshot());
  }
  function clearWaiting() { state.queue = []; emit('queue', snapshot()); }
  function cancelJob(id) {
    const idx = state.queue.findIndex((j) => j.id === id);
    if (idx === -1) return false;
    state.queue.splice(idx, 1);
    emit('queue', snapshot());
    return true;
  }
  async function retryJob(job, { optimize = false } = {}) {
    if (!job) return null;
    let prompt = String(job.prompt || '');
    if (optimize) {
      const { optimized } = await optimizePrompt(prompt, job.error || '');
      prompt = optimized;
    }
    return enqueue(prompt, {
      refs: Array.isArray(job.refs) ? job.refs : [],
      params: job.params || {},
    });
  }
  const snapshot = () => ({ queue: state.queue, active: state.active, finished: state.finished, concurrency: state.concurrency });

  async function run(job) {
    job.status = 'running';
    job.startedAt = Date.now();
    const expected = LIVE ? 45000 : 4200 + Math.random() * 4800;
    const ticker = setInterval(() => {
      const t = (Date.now() - job.startedAt) / expected;
      job.progress = Math.min(0.96, 1 - Math.exp(-2.6 * t));
      emit('progress', job);
    }, 120);
    try {
      if (!LIVE) {
        await sleep(expected);
        job.results = pickDemoResults(job);
      } else {
        const uploads = job.refs.filter((r) => r.kind === 'upload').map((r) => r.value);
        const outputs = job.refs.filter((r) => r.kind === 'output').map((r) => r.value);
        for (const r of job.refs.filter((x) => x.kind === 'asset')) {
          const filename = await importAsset(r.value);
          outputs.push(filename);
        }
        const res = await api('/api/generate', {
          method: 'POST', allowError: true,
          body: { prompt: job.prompt, model: job.model, ...job.params, ref_images_b64: uploads, ref_output_files: outputs },
        });
        const rec = res && res.record;
        if (!rec) throw new Error((res && res.detail) || '请求失败');
        job.record = rec;
        state.history.unshift(rec);
        emit('history', state.history);
        if (rec.status === 'error') {
          job.policy = Boolean(rec.is_policy_error);
          const e = new Error(rec.error || '生成失败');
          e.policy = Boolean(rec.is_policy_error);
          throw e;
        }
        await loadGallery();
        job.results = (rec.output_files || []).map((fn) => galleryByName(fn) || { filename: fn, url: `/outputs/${fn}`, prompt: job.prompt, size: job.params.size });
        job.elapsed = rec.elapsed_ms;
      }
      job.status = 'done';
      job.progress = 1;
    } catch (e) {
      job.status = 'error';
      job.error = e.message;
      job.policy = Boolean(e.policy || job.policy);
      toast(state.queue.length ? `${e.message}，其余任务继续` : e.message, 'error');
    } finally {
      clearInterval(ticker);
      job.finishedAt = Date.now();
      if (!job.elapsed) job.elapsed = job.finishedAt - job.startedAt;
      state.active = state.active.filter((j) => j !== job);
      state.finished.unshift(job);
      emit('job-done', job);
      pump();
    }
  }
  function pickDemoResults(job) {
    const want = job.params.size;
    const portrait = (s) => { const m = String(s || '').match(/(\d+)x(\d+)/); return m ? +m[2] > +m[1] : null; };
    let pool = state.gallery.filter((g) => g.size === want);
    if (pool.length < 4) pool = state.gallery.filter((g) => portrait(g.size) === portrait(want) || !g.size);
    if (!pool.length) pool = state.gallery;
    const out = [];
    for (let i = 0; i < job.params.n && pool.length; i++) out.push(pool[Math.floor(Math.random() * pool.length)]);
    return out.map((g) => ({ ...g, prompt: job.prompt, demo: true }));
  }

  /* ---------------- 前端缩略图管线 ---------------- */
  const THUMB_DB = 'claude-lab-thumbs';
  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.resolve(null);
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(THUMB_DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore('t');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
    return dbPromise;
  }
  const idbGet = async (k) => { const d = await db(); if (!d) return null; return new Promise((r) => { const q = d.transaction('t').objectStore('t').get(k); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); };
  const idbPut = async (k, v) => { const d = await db(); if (!d) return; try { d.transaction('t', 'readwrite').objectStore('t').put(v, k); } catch (_) {} };
  const memThumb = new Map();
  const pending = new Map();
  const jobsQ = [];
  let running = 0;
  const MAX_PAR = 4;
  const canResize = typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function';

  /** 返回缩略图 objectURL（失败则回退原图）。priority 大的先处理。 */
  function thumb(url, width = 480, priority = 0) {
    if (!url || !canResize || !url.startsWith('/outputs/')) return Promise.resolve(url);
    const key = `${url}@${width}`;
    if (memThumb.has(key)) return Promise.resolve(memThumb.get(key));
    if (pending.has(key)) { const p = pending.get(key); p.priority = Math.max(p.priority, priority); return p.promise; }
    let resolveFn;
    const promise = new Promise((r) => (resolveFn = r));
    const entry = { key, url, width, priority, resolve: resolveFn, promise };
    pending.set(key, entry);
    jobsQ.push(entry);
    drain();
    return promise;
  }
  function drain() {
    while (running < MAX_PAR && jobsQ.length) {
      jobsQ.sort((a, b) => b.priority - a.priority);
      const e = jobsQ.shift();
      running++;
      makeThumb(e).then((u) => { memThumb.set(e.key, u); e.resolve(u); })
        .catch(() => e.resolve(e.url))
        .finally(() => { pending.delete(e.key); running--; drain(); });
    }
  }
  async function makeThumb({ key, url, width }) {
    const cached = await idbGet(key);
    if (cached && cached.blob) { rememberRatio(url, cached.r); return URL.createObjectURL(cached.blob); }
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob, { resizeWidth: width, resizeQuality: 'high' });
    const r = bmp.width / bmp.height;
    rememberRatio(url, r);
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    cv.getContext('2d').drawImage(bmp, 0, 0);
    bmp.close && bmp.close();
    const out = await cv.convertToBlob({ type: 'image/webp', quality: 0.9 });
    idbPut(key, { blob: out, r });
    return URL.createObjectURL(out);
  }
  /* 真实宽高比（gallery 的 size 字段是「请求尺寸」，不是实际尺寸） */
  const RATIO_KEY = 'claude_lab_ratios';
  const ratios = (() => { try { return JSON.parse(getStore(RATIO_KEY) || '{}'); } catch (_) { return {}; } })();
  let ratioSaveT = 0;
  function rememberRatio(url, r) {
    if (!r || !isFinite(r)) return;
    const k = url.split('/').pop();
    if (ratios[k] && Math.abs(ratios[k] - r) < 0.001) return;
    ratios[k] = Math.round(r * 10000) / 10000;
    emit('ratio', { filename: k, ratio: ratios[k] });
    clearTimeout(ratioSaveT);
    ratioSaveT = setTimeout(() => { setStore(RATIO_KEY, JSON.stringify(ratios)); }, 400);
  }
  const knownRatio = (filename) => ratios[filename] || null;
  /** 给 <img data-thumb="/outputs/x.png" data-w="480"> 自动按需加载缩略图 */
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const img = en.target;
      io.unobserve(img);
      const src = img.dataset.thumb;
      thumb(src, Number(img.dataset.w) || 480, 1).then((u) => {
        img.onload = () => img.classList.add('is-loaded');
        img.src = u;
      });
    }
  }, { rootMargin: '600px 0px' }) : null;
  function observeThumbs(root) {
    const el = root || (hasDocument ? document : null);
    if (!el || !el.querySelectorAll) return;
    el.querySelectorAll('img[data-thumb]:not([data-obs])').forEach((img) => {
      img.dataset.obs = '1';
      if (io) io.observe(img); else img.src = img.dataset.thumb;
    });
  }

  /* ---------------- 工具 ---------------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function toast(msg, type = 'info') { emit('toast', { msg, type }); }
  async function copy(text) {
    try {
      if (typeof navigator !== 'undefined' && navigator && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('no clipboard');
      }
    } catch (_) {
      if (hasDocument && document.createElement && document.body) {
        const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (__) {} ta.remove();
      }
    }
    toast('提示词已复制');
  }
  function download(url, name) {
    if (!hasDocument || !document.createElement || !document.body) return;
    const a = document.createElement('a'); a.href = url; a.download = name || ''; document.body.appendChild(a); a.click(); a.remove();
  }
  function fmtBytes(b) {
    if (!b && b !== 0) return '';
    if (b < 1024) return `${b} B`;
    if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / 1048576).toFixed(2)} MB`;
  }
  function parseDate(s) { return s ? new Date(String(s).replace(' ', 'T')) : new Date(); }
  function ago(s) {
    const d = typeof s === 'number' ? s : parseDate(s).getTime();
    const diff = (Date.now() - d) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
    if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`;
    return String(s).slice(0, 10);
  }
  function dayBucket(s) {
    const d = parseDate(s); const now = new Date();
    const strip = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((strip(now) - strip(d)) / 86400000);
    if (days <= 0) return '今天';
    if (days === 1) return '昨天';
    if (days < 7) return `${days} 天前`;
    return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  }
  function ratioOf(item) {
    const k = item && item.filename && knownRatio(item.filename);
    return k || 0.72; // 未测出前按常见竖图估计，缩略图生成后自动校正
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const firstLine = (p, n = 60) => { const t = String(p || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

  /** 真实读图片尺寸（gallery 里 size 为空或 auto 的老图） */
  function measure(item) {
    if (typeof Image !== 'function') return Promise.resolve(2 / 3);
    return new Promise((r) => { const im = new Image(); im.onload = () => r(im.naturalWidth / im.naturalHeight); im.onerror = () => r(2 / 3); im.src = item.url; });
  }

  async function boot() {
    bindPaste();
    await Promise.all([
      loadConfig(),
      loadGallery().catch((e) => toast(`图库读取失败：${e.message}`, 'error')),
      loadHistory(),
    ]);
    emit('ready', state);
    // 空闲时预热前 300 张缩略图进 IndexedDB（低优先级，不抢可见区）
    const warm = () => state.gallery.slice(0, 300).forEach((g) => thumb(g.url, 480, -1));
    const ric = (typeof requestIdleCallback === 'function' && requestIdleCallback)
      || (hasWindow && typeof window.requestIdleCallback === 'function' && window.requestIdleCallback)
      || ((f) => setTimeout(f, 1500));
    ric(warm, { timeout: 2500 });
    return state;
  }

  globalThis.CORE = {
    LIVE, POSE_PREFIX, OPTIONS, ANGLES, LIB_META, state,
    on, off, emit, boot, api,
    loadConfig, saveConfig, fetchModels, isConnected, maskedKey,
    loadGallery, loadHistory, deleteHistoryItem, clearHistory,
    toggleFavorite, planClearGallery, executeClearGallery, deleteGalleryFiles, openOutputsFolder, prepareZip, galleryByName, favCount,
    reversePrompt, updatePrompt,
    assetSummary, queryAssets, isPoseAsset, importAsset, enqueueAssetBatch,
    ensurePosePrefix, applyPosePrefixToText, hasPoseRef,
    addFiles, addOutputRef, addAssetRef, removeRef, clearRefs, bindDrop, buildRefGuidance,
    loadMixer, saveMixer, resetMixer, getMixerRefConflicts, assembleMixerPrompt, buildRandomSelections, listCombos, saveCombo, deleteCombo, randomMix,
    optimizePrompt,
    enqueue, enqueueCopies, clearWaiting, cancelJob, retryJob, setParam, sizeMeta,
    thumb, observeThumbs,
    toast, copy, download, fmtBytes, knownRatio, ago, dayBucket, ratioOf, esc, firstLine, parseDate, measure, sleep,
  };
})();
