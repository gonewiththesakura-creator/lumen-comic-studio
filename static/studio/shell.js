/* ==========================================================================
   Lumen Comic Studio · 外壳视图
   舞台 / 胶片条 / 创作台 / 漫游 / Ctrl+K / 放大镜 / 展陈 / 挂载点 / window.STUDIO
   契约：collab/03-joint-spec.md 第 3、4 节。内核只通过 window.CORE 调用。
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  if (!C) { document.body.innerHTML = '<p style="padding:40px">内核 core.js 加载失败</p>'; return; }
  const S = C.state;
  const $ = (id) => document.getElementById(id);
  const esc = C.esc;
  const ic = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const has = (fn) => typeof C[fn] === 'function';
  const POSE = C.POSE_PREFIX;

  /* ======================= 外壳状态 ======================= */
  const UI = {
    view: 'stage',
    film: 'all',
    cur: null, // { type:'img', filename } | { type:'job', id }
    selection: new Set(),
    sessionFiles: [],
    sessionItems: new Map(),
    newFiles: new Set(),
    dismissed: new Set(),
    loupe: false,
    exhibit: false,
    natural: new Map(),
    galleryMode: localStorage.getItem('lumen_gallery_mode') === 'roam' ? 'roam' : 'grid',
    galleryFilter: { q: '', favOnly: false },
    tab: 'detail',
  };
  let sorted = [];
  const thumbUrl = new Map();

  const byName = (fn) => C.galleryByName(fn) || UI.sessionItems.get(fn) || null;
  const allJobs = () => [...S.active, ...S.queue, ...S.finished];
  const jobById = (id) => allJobs().find((j) => j.id === id) || null;
  const parseWH = (s) => { const m = String(s || '').match(/(\d+)\s*[x×]\s*(\d+)/); return m ? { w: +m[1], h: +m[2] } : null; };
  const reqRatio = (size) => { const p = parseWH(size); return p ? p.w / p.h : 2 / 3; };
  const ratioFor = (item) => {
    if (!item) return 0.72;
    const n = UI.natural.get(item.filename);
    if (n) return n.w / n.h;
    return C.knownRatio(item.filename) || 0.72;
  };
  function sortGallery() {
    sorted = S.gallery.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }
  const frameIndex = (fn) => sorted.findIndex((g) => g.filename === fn);

  /** 缩略图（共享内存缓存；底层是 core 的 createImageBitmap + IndexedDB 管线） */
  function getThumb(url, prio = 1) {
    if (!url) return Promise.resolve('');
    if (thumbUrl.has(url)) return Promise.resolve(thumbUrl.get(url));
    return C.thumb(url, 480, prio).then((u) => { thumbUrl.set(url, u); return u; });
  }
  function lazyIO(root, margin) {
    return new IntersectionObserver((ens, obs) => {
      for (const en of ens) {
        if (!en.isIntersecting) continue;
        const img = en.target; obs.unobserve(img);
        const src = img.dataset.src;
        getThumb(src, 2).then((u) => { if (img.dataset.src !== src) return; img.onload = () => img.classList.add('on'); img.src = u; });
      }
    }, { root, rootMargin: margin });
  }
  function setThumbImg(img, url) {
    img.dataset.src = url;
    const hit = thumbUrl.get(url);
    if (hit) { img.src = hit; img.classList.add('on'); return true; }
    return false;
  }

  /* ======================= Toast ======================= */
  C.on('toast', ({ msg, type }) => {
    const root = $('toastRoot');
    const el = document.createElement('div');
    el.className = `toast${type === 'error' ? ' is-error' : ''}`;
    el.innerHTML = `<i></i><span>${esc(msg)}</span>`;
    root.appendChild(el);
    while (root.children.length > 3) root.firstElementChild.remove();
    setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 260); }, type === 'error' ? 4200 : 2600);
  });

  /* ======================= 弹层 / 弹窗 ======================= */
  let curPop = null;
  function closePop() {
    if (!curPop) return;
    curPop.el.remove();
    document.removeEventListener('pointerdown', curPop.outside, true);
    curPop = null;
  }
  function openPop(anchor, html, { align = 'left', onPick, onMount } = {}) {
    const same = curPop && curPop.anchor === anchor;
    closePop();
    if (same) return null;
    const el = document.createElement('div');
    el.className = 'pop';
    el.innerHTML = html;
    $('popRoot').appendChild(el);
    const r = anchor.getBoundingClientRect();
    const pw = el.offsetWidth, ph = el.offsetHeight;
    let x = align === 'right' ? r.right - pw : r.left;
    x = clamp(x, 8, innerWidth - pw - 8);
    let y = r.bottom + 6;
    let origin = align === 'right' ? 'top right' : 'top left';
    if (y + ph > innerHeight - 8) { y = Math.max(8, r.top - ph - 6); origin = origin.replace('top', 'bottom'); }
    el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.setProperty('--pop-origin', origin);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      const keep = onPick && onPick(b.dataset.v, b) === 'keep';
      if (!keep) closePop();
    });
    const outside = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePop(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
    curPop = { el, anchor, outside };
    onMount && onMount(el);
    return el;
  }

  const layers = () => ['confirmLayer', 'modalRoot', 'promptEditModal', 'settingsModal', 'cmdkLayer'].map($).filter((l) => l && !l.hidden);
  function bindLayer(layer, onClose) {
    layer.addEventListener('click', (e) => {
      if (e.target === layer || e.target.closest('[data-close]')) onClose();
    });
  }
  function openModal(html, { wide = false } = {}) {
    const layer = $('modalRoot');
    layer.innerHTML = `<div class="modal${wide ? ' modal--wide' : ''}" role="dialog">${html}</div>`;
    layer.hidden = false;
    return layer.firstElementChild;
  }
  function closeModal() {
    const layer = $('modalRoot');
    if (layer.hidden) return;
    layer.hidden = true; layer.innerHTML = '';
    C.emit('modal-close');
  }
  bindLayer($('modalRoot'), closeModal);
  /** 确认弹窗：独立顶层（叠在任何弹窗之上，取消后原弹窗还在）；返回 Promise<boolean> */
  let confirmDone = null;
  function closeConfirm(val = false) {
    const layer = $('confirmLayer');
    if (!layer || layer.hidden) return;
    layer.hidden = true; layer.innerHTML = '';
    const done = confirmDone; confirmDone = null;
    done && done(val);
  }
  function confirmDialog({ title, body = '', ok = '确定', danger = false }) {
    let layer = $('confirmLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'modal-layer'; layer.id = 'confirmLayer'; layer.hidden = true;
      layer.style.zIndex = '95';
      document.body.appendChild(layer);
      bindLayer(layer, () => closeConfirm(false));
    }
    closeConfirm(false);
    return new Promise((resolve) => {
      confirmDone = resolve;
      layer.innerHTML = `<div class="modal" role="alertdialog"><div class="modal__head"><h2>${esc(title)}</h2></div><div class="modal__body">${body}</div>
        <div class="modal__foot"><button class="btn btn--ghost" data-close>取消</button><button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-ok>${esc(ok)}</button></div></div>`;
      layer.hidden = false;
      layer.querySelector('[data-ok]').onclick = () => closeConfirm(true);
      layer.querySelector('[data-ok]').focus();
    });
  }

  function openLayer(id) { $(id).hidden = false; }
  function closeLayer(id) { if (!$(id).hidden) { $(id).hidden = true; C.emit(`${id}-close`); } }
  bindLayer($('settingsModal'), () => closeLayer('settingsModal'));
  bindLayer($('promptEditModal'), () => closeLayer('promptEditModal'));

  function openSettings() {
    openLayer('settingsModal');
    C.emit('settings-open');
    if (!$('settingsBody').children.length) renderSettingsFallback();
  }
  /** 过渡用的设置面板（features/settings.js 就绪后由它接管 #settingsBody） */
  function renderSettingsFallback() {
    const c = S.config || {};
    const canSave = has('saveConfig');
    $('settingsBody').innerHTML = `<div class="modal__body" style="display:grid;gap:14px">
      <div class="field"><label>Base URL</label><input class="input" id="fbBase" value="${esc(c.base_url || '')}" /></div>
      <div class="field"><label>API Key</label><input class="input" id="fbKey" type="password" placeholder="${esc(C.maskedKey())}（留空则保留原 Key）" /></div>
      <div class="field"><label>生图模型</label><input class="input" id="fbModel" value="${esc(c.image_model || '')}" /></div>
      <div class="field"><label>文本模型</label><input class="input" id="fbText" value="${esc(c.text_model || '')}" /></div>
      ${canSave ? '' : '<p class="t3" style="margin:0;font-size:12px">内核升级完成前，这里只读。</p>'}
    </div><div class="modal__foot"><button class="btn btn--ghost" data-close>关闭</button>${canSave ? '<button class="btn btn--primary" id="fbSave">保存</button>' : ''}</div>`;
    const sv = $('fbSave');
    if (sv) sv.onclick = async () => {
      await C.saveConfig({ base_url: $('fbBase').value.trim(), api_key: $('fbKey').value.trim(), image_model: $('fbModel').value.trim(), text_model: $('fbText').value.trim() });
      closeLayer('settingsModal');
    };
  }
  function openPromptEdit(filename) {
    const item = byName(filename);
    if (!item) return;
    openLayer('promptEditModal');
    C.emit('prompt-edit-open', { filename, item });
    if ($('promptEditBody').dataset.owner !== 'feature') renderPromptEditFallback(item);
  }
  function renderPromptEditFallback(item) {
    const canSave = has('updatePrompt');
    $('promptEditBody').innerHTML = `<div class="modal__body"><div class="field"><label>${esc(item.filename)}</label>
      <textarea class="textarea" id="fbPrompt" style="min-height:260px">${esc(item.prompt || '')}</textarea></div></div>
      <div class="modal__foot"><button class="btn btn--ghost" data-close>取消</button><button class="btn" id="fbApply">套用到输入框</button>${canSave ? '<button class="btn btn--primary" id="fbSaveP">保存</button>' : ''}</div>`;
    $('fbApply').onclick = () => { setPrompt($('fbPrompt').value); closeLayer('promptEditModal'); };
    const sv = $('fbSaveP');
    if (sv) sv.onclick = async () => { await C.updatePrompt(item.filename, $('fbPrompt').value); closeLayer('promptEditModal'); renderDetail(); };
  }

  /* 可被功能模块覆盖的动作（features/prompt-tools.js 可以替换实现） */
  const actions = {
    copyPrompt(fn) { const it = byName(fn); if (it) C.copy(it.prompt || ''); },
    applyPrompt(fn) { const it = byName(fn); if (it) { setPrompt(it.prompt || ''); C.toast('已套用到输入框'); } },
    editPrompt(fn) { openPromptEdit(fn); },
    async reverse(fn) {
      if (!has('reversePrompt')) { C.toast('反推词需要内核升级后才能用', 'error'); return; }
      const m = openModal(`<div class="modal__head"><h2>反推提示词</h2><span class="grow"></span><button class="icon-btn" data-close>${ic('x')}</button></div>
        <div class="modal__body"><div class="empty" id="rvBody">${ic('reverse')}<b>正在看图反推…</b><small>由文本模型读图生成，约 10–30 秒</small></div></div>`, { wide: true });
      try {
        const text = await C.reversePrompt(fn);
        if (!m.isConnected) return;
        m.querySelector('.modal__body').innerHTML = `<textarea class="textarea" id="rvText" style="min-height:240px">${esc(text)}</textarea>`;
        m.insertAdjacentHTML('beforeend', `<div class="modal__foot"><button class="btn btn--ghost" data-close>关闭</button><button class="btn" id="rvCopy">复制</button><button class="btn" id="rvSave">保存为此图提示词</button><button class="btn btn--primary" id="rvApply">套用到输入框</button></div>`);
        $('rvCopy').onclick = () => C.copy($('rvText').value);
        $('rvApply').onclick = () => { setPrompt($('rvText').value); closeModal(); };
        $('rvSave').onclick = async () => { await C.updatePrompt(fn, $('rvText').value); closeModal(); renderDetail(); };
      } catch (e) {
        if (m.isConnected) m.querySelector('.modal__body').innerHTML = `<div class="empty">${ic('x')}<b>反推失败</b><small>${esc(e.message)}</small></div>`;
      }
    },
    continueFrom(fn) {
      const it = byName(fn);
      if (!it) return;
      C.addOutputRef(it);
      go('stage');
      focusComposer();
    },
    download(fn) { const it = byName(fn); if (it) C.download(it.url, it.filename); },
  };

  /* ======================= 视图切换 ======================= */
  const VIEWS = ['stage', 'gallery', 'assets', 'mixer'];
  function go(view) {
    if (!VIEWS.includes(view)) return;
    if (UI.exhibit && view !== 'stage') setExhibit(false);
    UI.view = view;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-on', v.dataset.view === view));
    document.querySelectorAll('#viewNav .seg__item').forEach((b) => b.classList.toggle('is-on', b.dataset.view === view));
    Roam.setActive(view === 'gallery' && UI.galleryMode === 'roam');
    if (view === 'stage') requestAnimationFrame(fitStage);
    C.emit('view', { view });
  }
  $('viewNav').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });

  /* ======================= 舞台 ======================= */
  const canvas = $('stageCanvas');
  let artEl = null, formingEl = null, errEl = null;
  let stageToken = 0;

  function fitBox(ratio) {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    const padX = UI.exhibit ? 24 : 64, padY = UI.exhibit ? 24 : 28;
    const mw = Math.max(80, cw - padX * 2), mh = Math.max(80, ch - padY * 2);
    let w = mw, h = w / ratio;
    if (h > mh) { h = mh; w = h * ratio; }
    return { w: Math.round(w), h: Math.round(h) };
  }
  function fitStage() {
    if (artEl && artEl.dataset.fn) {
      const b = fitBox(ratioFor(byName(artEl.dataset.fn)));
      artEl.style.width = `${b.w}px`; artEl.style.height = `${b.h}px`;
    }
    if (formingEl && formingEl._job) {
      const b = fitBox(reqRatio(formingEl._job.params.size));
      formingEl.style.width = `${b.w}px`; formingEl.style.height = `${b.h}px`;
      formingEl._resize && formingEl._resize(b);
    }
  }
  new ResizeObserver(() => fitStage()).observe(canvas);

  /** fadeMs：成形层淡出时长。显影时给长一点，等高线在上面慢慢化开、作品在下面显影（淡完即移除，作品上不留任何东西） */
  function clearStageLayers(dir, fadeMs = 220) {
    if (artEl) {
      const old = artEl; artEl = null;
      old.classList.remove('is-in', 'develop');
      old.style.setProperty('--dx', `${dir * 8}px`);
      old.classList.add('is-out');
      setTimeout(() => old.remove(), 260);
    }
    if (formingEl) {
      const f = formingEl; formingEl = null;
      f._job = null;
      f.style.setProperty('--fade', `${fadeMs}ms`);
      f.classList.add('is-out');
      setTimeout(() => { if (f._stop) f._stop(); f.remove(); }, fadeMs + 40);
    }
    if (errEl) { errEl.remove(); errEl = null; }
    $('stageEmpty').hidden = true;
  }

  /** 把作品放上舞台。opts: { dir, develop, flipFrom:{rect,src} } */
  function showImage(filename, opts = {}) {
    const item = byName(filename);
    if (!item) return;
    const dir = opts.dir || 0;
    const token = ++stageToken;
    clearStageLayers(dir, opts.develop ? 700 : 220);
    UI.cur = { type: 'img', filename };
    const img = document.createElement('img');
    img.className = 'art is-still';
    img.alt = '';
    img.draggable = false;
    img.dataset.fn = filename;
    const b = fitBox(ratioFor(item));
    img.style.width = `${b.w}px`; img.style.height = `${b.h}px`;
    if (opts.develop) img.classList.add('develop');
    else if (!opts.flipFrom) { img.style.setProperty('--dx', `${dir * 8}px`); img.classList.add('is-in'); }
    img.addEventListener('animationend', () => img.classList.remove('is-in', 'develop'));
    const cached = thumbUrl.get(item.url);
    if (cached) img.src = cached;
    canvas.insertBefore(img, $('navPrev'));
    artEl = img;
    if (opts.flipFrom) flipIn(img, opts.flipFrom);
    // 原图（放大镜、展陈都直接用原图）
    const full = new Image();
    full.decoding = 'async';
    full.onload = () => {
      if (token !== stageToken) return;
      const prev = UI.natural.get(filename);
      UI.natural.set(filename, { w: full.naturalWidth, h: full.naturalHeight });
      img.src = item.url;
      if (!prev) { fitStage(); renderHead(); renderDetail(); }
      ambientFrom(full);
    };
    full.src = item.url;
    if (cached) { const t = new Image(); t.onload = () => token === stageToken && ambientFrom(t); t.src = cached; }
    else getThumb(item.url, 5).then((u) => { if (token === stageToken && !img.currentSrc) img.src = u; });
    renderHead(); renderDetail(); markFilmCur(); syncNav();
    C.emit('stage', { type: 'img', filename });
  }

  function showJob(job, opts = {}) {
    if (!job) return;
    if (job.status === 'done' && job.results.length) { showImage(job.results[0].filename, opts); return; }
    ++stageToken;
    clearStageLayers(opts.dir || 0);
    UI.cur = { type: 'job', id: job.id };
    if (job.status === 'error') {
      errEl = document.createElement('div');
      errEl.className = 'errcard';
      errEl.innerHTML = `<h3><i></i>生成失败${job.policy ? ' · 可能被内容审核误杀' : ''}</h3><p>${esc(job.error || '未知错误')}</p>
        <div class="prompt">${esc(job.prompt)}</div>
        <div class="acts"><button class="btn btn--primary" data-act="opt">${ic('spark')}优化防误杀词后重试</button><button class="btn" data-act="retry">${ic('retry')}原样重试</button><button class="btn btn--ghost" data-act="back">放回输入框</button></div>`;
      errEl.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) jobAction(job, a.dataset.act); });
      canvas.insertBefore(errEl, $('navPrev'));
    } else {
      formingEl = createForming(job);
      canvas.insertBefore(formingEl, $('navPrev'));
      fitStage();
    }
    renderHead(); renderDetail(); markFilmCur(); syncNav();
    C.emit('stage', { type: 'job', id: job.id });
  }

  function showEmpty() {
    ++stageToken;
    clearStageLayers(0);
    UI.cur = null;
    const e = $('stageEmpty');
    e.hidden = false;
    e.innerHTML = `<div class="empty" style="height:100%">${ic('image')}<b>舞台空着</b><small>在右侧写下提示词，按 Ctrl+↵ 生成第一张作品</small></div>`;
    renderHead(); renderDetail(); syncNav();
  }

  async function jobAction(job, act) {
    if (act === 'back') { setPrompt(job.prompt); focusComposer(); return; }
    if (act === 'dismiss') { UI.dismissed.add(job.id); renderFilm(); if (UI.cur && UI.cur.id === job.id) stepStage(1); return; }
    let nj = null;
    if (has('retryJob')) nj = await C.retryJob(job, { optimize: act === 'opt' });
    else {
      let p = job.prompt;
      if (act === 'opt') { try { p = (await C.optimizePrompt(p)).optimized; } catch (e) { C.toast(`优化失败：${e.message}`, 'error'); return; } }
      nj = C.enqueue(p, { refs: job.refs, params: job.params });
    }
    if (nj) { UI.dismissed.add(job.id); followJob(nj); }
  }

  /* ---- 生成中：网点成形（forming.js 的 WebGL 场；时间驱动，窗格隐藏时 rAF 节流也不会乱） ---- */
  function createForming(job) {
    const el = document.createElement('div');
    el.className = 'forming';
    el._job = job;
    const pose = job.refs.some((r) => r.isPose);
    el.innerHTML = `<canvas></canvas><div class="forming__info">
      <div class="forming__pct"><span>0</span><small>%</small></div>
      <div class="forming__label${pose ? ' is-pose' : ''}"></div>
      <div class="forming__prompt">${esc(C.firstLine(job.prompt, 40))}</div></div>`;
    const cv = el.querySelector('canvas');
    const pctEl = el.querySelector('.forming__pct span');
    const labEl = el.querySelector('.forming__label');
    // 每个任务固定一张「地形」（同一任务来回切换时图样不跳）
    const seed = [...String(job.id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7);
    const fx = window.FORMING ? window.FORMING.create(cv, { seed }) : null;
    let W = 0, alive = true, shown = 0, last = performance.now();
    el._resize = (b) => { W = b.w; if (fx) fx.resize(b.w, b.h); };
    el._stop = () => { alive = false; if (fx) fx.destroy(); };
    const step = (now) => {
      if (!alive || !el.isConnected) { if (fx) fx.destroy(); return; }
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      if (W) {
        const st = job.status;
        const target = st === 'running' ? job.progress || 0 : 0;
        shown += (target - shown) * (1 - Math.pow(0.92, dt * 60));
        if (fx) fx.draw(shown, st === 'queued', dt);
        pctEl.textContent = Math.round((st === 'running' ? job.progress : 0) * 100);
        const waitAhead = st === 'queued' ? S.queue.indexOf(job) : -1;
        labEl.textContent = st === 'queued' ? `排队中${waitAhead > 0 ? ` · 前面还有 ${waitAhead} 个` : ' · 即将开始'}`
          : pose ? '姿势已锁定 · 成形中' : job.mode === 'edit' ? '续改中' : '成形中';
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return el;
  }

  /* ---- FLIP：漫游作品飞回舞台 ---- */
  function flipIn(img, { rect, src }) {
    img.style.opacity = '0';
    const fl = document.createElement('img');
    fl.className = 'flip';
    fl.src = src || img.src;
    document.body.appendChild(fl);
    requestAnimationFrame(() => {
      const to = img.getBoundingClientRect();
      const kf = [
        { transform: `translate(${rect.left}px,${rect.top}px)`, width: `${rect.width}px`, height: `${rect.height}px`, borderRadius: '4px' },
        { transform: `translate(${to.left}px,${to.top}px)`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: '3px' },
      ];
      const anim = fl.animate(kf, { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
      anim.onfinish = () => { img.style.opacity = ''; fl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = () => fl.remove(); };
    });
  }

  /* ---- 取色光场（复用 v4 extractAmbientPalette，只驱动舞台外围环境光） ---- */
  const sampler = document.createElement('canvas');
  sampler.width = sampler.height = 32;
  const sctx = sampler.getContext('2d', { willReadFrequently: true });
  function ambientFrom(imgEl) {
    try {
      if (!imgEl.naturalWidth) return;
      sctx.drawImage(imgEl, 0, 0, 32, 32);
      const d = sctx.getImageData(0, 0, 32, 32).data;
      let r1 = 0, g1 = 0, b1 = 0, c1 = 0, r2 = 0, g2 = 0, b2 = 0, c2 = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 34 && lum < 235) { if (sat > 28) { r1 += r; g1 += g; b1 += b; c1++; } else { r2 += r; g2 += g; b2 += b; c2++; } }
      }
      const p = c1 > 6 ? [r1 / c1, g1 / c1, b1 / c1] : c2 ? [r2 / c2, g2 / c2, b2 / c2] : [232, 166, 83];
      const st = document.documentElement.style;
      st.setProperty('--art-r', Math.round(p[0])); st.setProperty('--art-g', Math.round(p[1])); st.setProperty('--art-b', Math.round(p[2]));
    } catch (_) { /* 跨域或解码失败：保留上一次的光 */ }
  }

  /* ---- 舞台头部 ---- */
  function renderHead() {
    const no = $('frameNo'), tot = $('frameTotal'), nm = $('frameName'), meta = $('frameMeta');
    const fav = $('btnFav');
    const cur = UI.cur;
    tot.textContent = `/ ${String(sorted.length).padStart(4, '0')}`;
    if (!cur) { no.textContent = '----'; nm.textContent = ''; meta.innerHTML = ''; fav.disabled = true; $('btnDownload').disabled = true; $('btnMore').disabled = true; return; }
    if (cur.type === 'job') {
      const job = jobById(cur.id);
      no.textContent = job && job.status === 'error' ? '失败' : '生成中';
      nm.textContent = job ? `${job.demo ? '演示 · ' : ''}${job.mode === 'edit' ? '改图' : '文生图'} · ${job.params.n} 张` : '';
      const sm = job ? C.sizeMeta(job.params.size) : null;
      meta.innerHTML = sm ? `<span class="dim">请求</span><span class="mono">${esc(sm.label)}</span><span class="dim">${esc(sm.ratio || '')}</span>` : '';
      fav.disabled = true; $('btnDownload').disabled = true; $('btnMore').disabled = true;
      fav.classList.remove('is-fav');
      return;
    }
    const item = byName(cur.filename);
    const idx = frameIndex(cur.filename);
    no.textContent = idx >= 0 ? String(sorted.length - idx).padStart(4, '0') : '新作';
    nm.textContent = cur.filename;
    const nat = UI.natural.get(cur.filename);
    const sm = C.sizeMeta(item && item.size);
    const fmtActual = (v) => (v ? String(v).replace('x', '×') : '');
    const actual = nat ? `${nat.w}×${nat.h}` : (fmtActual(item && item.actual_size) || '读取中');
    const req = item && item.size ? sm.label : 'auto';
    meta.innerHTML = `<span class="dim">实际</span><span class="mono">${actual}</span><span class="dim">· 请求</span><span class="mono">${esc(req)}</span>${sm.ratio ? `<span class="dim">${esc(sm.ratio.split(' ')[0])}</span>` : ''}`;
    fav.disabled = false; $('btnDownload').disabled = false; $('btnMore').disabled = false;
    fav.classList.toggle('is-fav', Boolean(item && item.favorite));
    fav.title = item && item.favorite ? '取消收藏 F' : '收藏 F';
  }

  /* ---- 切图 ---- */
  function filmImageOrder() { return filmEntries().filter((e) => e.type !== 'sep'); }
  function stepStage(d) {
    const list = filmImageOrder();
    if (!list.length) return;
    let i = list.findIndex((e) => (e.type === 'img' && UI.cur && UI.cur.filename === e.item.filename) || (e.type === 'job' && UI.cur && UI.cur.id === e.job.id));
    i = i < 0 ? 0 : clamp(i + d, 0, list.length - 1);
    const e = list[i];
    if (e.type === 'img') showImage(e.item.filename, { dir: d });
    else showJob(e.job, { dir: d });
  }
  function syncNav() {
    const list = filmImageOrder();
    const i = list.findIndex((e) => (e.type === 'img' && UI.cur && UI.cur.filename === e.item.filename) || (e.type === 'job' && UI.cur && UI.cur.id === e.job.id));
    $('navPrev').disabled = i <= 0;
    $('navNext').disabled = i < 0 || i >= list.length - 1;
  }
  $('navPrev').onclick = () => stepStage(-1);
  $('navNext').onclick = () => stepStage(1);
  let wheelLock = 0;
  canvas.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    const now = performance.now();
    if (now < wheelLock || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 12) return;
    wheelLock = now + 200;
    stepStage((e.deltaY || e.deltaX) > 0 ? 1 : -1);
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => { if (e.target.closest('.art')) setExhibit(!UI.exhibit); });

  $('btnFav').onclick = () => { if (UI.cur && UI.cur.type === 'img') C.toggleFavorite(UI.cur.filename); };
  $('btnDownload').onclick = () => { if (UI.cur && UI.cur.type === 'img') actions.download(UI.cur.filename); };
  $('btnMore').onclick = (e) => {
    if (!UI.cur || UI.cur.type !== 'img') return;
    const fn = UI.cur.filename;
    openPop(e.currentTarget, `
      <button class="pop__item" data-v="copy">${ic('copy')}复制词</button>
      <button class="pop__item" data-v="apply">${ic('apply')}套用词<span class="hint">填入输入框</span></button>
      <button class="pop__item" data-v="edit">${ic('edit')}编辑词</button>
      <button class="pop__item" data-v="reverse">${ic('reverse')}反推词<span class="hint">看图生成</span></button>
      <div class="pop__sep"></div>
      <button class="pop__item" data-v="continue">${ic('image')}基于此图继续改</button>
      <button class="pop__item" data-v="select">${ic('apply')}${UI.selection.has(fn) ? '取消勾选' : '勾选'}<span class="hint">Space</span></button>`, {
      align: 'right',
      onPick: (v) => {
        if (v === 'copy') actions.copyPrompt(fn); else if (v === 'apply') actions.applyPrompt(fn);
        else if (v === 'edit') actions.editPrompt(fn); else if (v === 'reverse') actions.reverse(fn);
        else if (v === 'continue') actions.continueFrom(fn); else if (v === 'select') toggleSelect(fn);
      },
    });
  };

  /* ---- 放大镜 2.6×（直接用原图 URL） ---- */
  function setLoupe(on) {
    UI.loupe = on;
    document.body.classList.toggle('is-loupe', on);
    $('btnLoupe').classList.toggle('is-on', on);
    if (!on) $('loupe').style.display = 'none';
  }
  canvas.addEventListener('pointermove', (e) => {
    const L = $('loupe');
    if (!UI.loupe || !artEl) { L.style.display = 'none'; return; }
    const r = artEl.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { L.style.display = 'none'; return; }
    const Z = 2.6, size = 176;
    const rx = (e.clientX - r.left) / r.width, ry = (e.clientY - r.top) / r.height;
    const item = byName(artEl.dataset.fn);
    L.style.display = 'block';
    L.style.left = `${e.clientX}px`; L.style.top = `${e.clientY}px`;
    L.style.backgroundImage = `url("${item ? item.url : artEl.src}")`;
    L.style.backgroundSize = `${r.width * Z}px ${r.height * Z}px`;
    L.style.backgroundPosition = `${size / 2 - rx * r.width * Z}px ${size / 2 - ry * r.height * Z}px`;
    const nat = item && UI.natural.get(item.filename);
    $('loupeRead').textContent = nat ? `2.6× · ${Math.round(rx * nat.w)}, ${Math.round(ry * nat.h)} px` : `2.6× · ${Math.round(rx * 100)}%, ${Math.round(ry * 100)}%`;
  });
  canvas.addEventListener('pointerleave', () => { $('loupe').style.display = 'none'; });
  $('btnLoupe').onclick = () => { setLoupe(!UI.loupe); C.toast(UI.loupe ? '放大镜已开启 · 2.6× 原图' : '放大镜已关闭'); };

  /* ---- 展陈 ---- */
  function setExhibit(on) {
    if (on && UI.view !== 'stage') go('stage');
    UI.exhibit = on;
    document.body.classList.toggle('is-exhibit', on);
    $('btnExhibit').classList.toggle('is-on', on);
    if (on) { const h = document.querySelector('.exhibit-hint'); h.style.animation = 'none'; void h.offsetWidth; h.style.animation = ''; }
    requestAnimationFrame(fitStage);
  }
  $('btnExhibit').onclick = () => setExhibit(!UI.exhibit);

  /* ======================= 胶片条 ======================= */
  const track = $('filmTrack');
  const filmIO = lazyIO(track, '0px 900px');
  const frameEls = new Map();
  function sessionJobs() {
    const live = [...S.active, ...S.queue];
    const errs = S.finished.filter((j) => j.status === 'error' && !UI.dismissed.has(j.id));
    return [...live, ...errs].sort((a, b) => b.createdAt - a.createdAt);
  }
  function filmEntries() {
    const out = [];
    let imgs;
    if (UI.film === 'fav') imgs = sorted.filter((g) => g.favorite);
    else if (UI.film === 'session') imgs = UI.sessionFiles.map(byName).filter(Boolean);
    else {
      const front = UI.sessionFiles.map(byName).filter(Boolean);
      const seen = new Set(UI.sessionFiles);
      imgs = front.concat(sorted.filter((g) => !seen.has(g.filename)));
    }
    if (UI.film !== 'fav') sessionJobs().forEach((job) => out.push({ type: 'job', job }));
    let lastDay = null;
    imgs.forEach((item, i) => {
      if (UI.film !== 'session') {
        const day = UI.sessionFiles.includes(item.filename) ? '本轮' : C.dayBucket(item.created_at);
        if (day !== lastDay) { out.push({ type: 'sep', label: day, first: i === 0 }); lastDay = day; }
      }
      out.push({ type: 'img', item });
    });
    return out;
  }
  const RING_C = 2 * Math.PI * 12;
  function jobFrameHTML(job) {
    const w = Math.round(84 * clamp(reqRatio(job.params.size), 0.45, 1.9));
    const cls = job.status === 'error' ? ' is-err' : job.status === 'queued' ? ' is-wait' : '';
    const inner = job.status === 'error'
      ? `<span class="dot"></span><span class="x">失败</span><span class="fr__close" data-dismiss="${job.id}" title="移除">${ic('x')}</span>`
      : `<svg class="ring" viewBox="0 0 30 30"><circle class="bg" cx="15" cy="15" r="12"/><circle class="fg" cx="15" cy="15" r="12" stroke-dasharray="${RING_C}" stroke-dashoffset="${RING_C * (1 - (job.progress || 0))}" transform="rotate(-90 15 15)"/></svg><span class="pct">${job.status === 'queued' ? '等待' : Math.round((job.progress || 0) * 100)}</span>`;
    return `<button class="fr fr--job${cls}" data-job="${job.id}" style="width:${w}px" title="${esc(C.firstLine(job.prompt, 50))}">${inner}</button>`;
  }
  function renderFilm() {
    filmIO.disconnect();
    frameEls.clear();
    const entries = filmEntries();
    const html = [];
    let imgCount = 0;
    for (const e of entries) {
      if (e.type === 'sep') { html.push(`<div class="film-sep"><i></i><span>${esc(e.label)}</span></div>`); continue; }
      if (e.type === 'job') { html.push(jobFrameHTML(e.job)); continue; }
      imgCount++;
      const it = e.item;
      const w = Math.round(84 * clamp(ratioFor(it), 0.4, 2));
      const isNew = UI.newFiles.has(it.filename);
      html.push(`<button class="fr${isNew ? ' is-new' : ''}${UI.selection.has(it.filename) ? ' is-sel' : ''}" data-fn="${esc(it.filename)}" style="width:${w}px" title="${esc(C.firstLine(it.prompt, 60))}"><img alt="" draggable="false">${it.mode === 'edit' ? '<span class="fr__tag">续改</span>' : ''}${it.favorite ? `<span class="fr__fav">${ic('star')}</span>` : ''}</button>`);
    }
    if (!entries.length) html.push(`<div class="film-empty">${UI.film === 'fav' ? '还没有收藏作品 · 在舞台按 F 收藏' : UI.film === 'session' ? '本轮还没有生成作品' : '图库是空的'}</div>`);
    track.innerHTML = html.join('');
    track.querySelectorAll('.fr[data-fn]').forEach((el) => {
      frameEls.set(el.dataset.fn, el);
      const img = el.firstElementChild;
      const it = byName(el.dataset.fn);
      if (!setThumbImg(img, it.url)) filmIO.observe(img);
    });
    UI.newFiles.clear();
    $('filmCount').textContent = `${imgCount} 张`;
    markFilmCur();
    syncNav();
  }
  function markFilmCur(scroll = true) {
    track.querySelectorAll('.fr.is-cur').forEach((x) => x.classList.remove('is-cur'));
    if (!UI.cur) return;
    const el = UI.cur.type === 'img' ? frameEls.get(UI.cur.filename) : track.querySelector(`[data-job="${UI.cur.id}"]`);
    if (!el) return;
    el.classList.add('is-cur');
    if (scroll) {
      const left = el.offsetLeft - track.clientWidth / 2 + el.offsetWidth / 2;
      track.scrollTo({ left, behavior: Math.abs(track.scrollLeft - left) > 2400 ? 'auto' : 'smooth' });
    }
  }
  function updateJobFrame(job) {
    const el = track.querySelector(`[data-job="${job.id}"]`);
    if (!el) return;
    const fg = el.querySelector('.fg');
    if (fg) fg.setAttribute('stroke-dashoffset', RING_C * (1 - (job.progress || 0)));
    const pct = el.querySelector('.pct');
    if (pct) pct.textContent = job.status === 'queued' ? '等待' : Math.round((job.progress || 0) * 100);
    el.classList.toggle('is-wait', job.status === 'queued');
  }
  track.addEventListener('click', (e) => {
    const dis = e.target.closest('[data-dismiss]');
    if (dis) { e.stopPropagation(); const j = jobById(dis.dataset.dismiss); if (j) jobAction(j, 'dismiss'); return; }
    const fr = e.target.closest('.fr');
    if (!fr) return;
    if (fr.dataset.fn) {
      if (e.shiftKey || e.ctrlKey) { toggleSelect(fr.dataset.fn); return; }
      const curI = filmImageOrder().findIndex((x) => x.type === 'img' && UI.cur && x.item.filename === UI.cur.filename);
      const toI = filmImageOrder().findIndex((x) => x.type === 'img' && x.item.filename === fr.dataset.fn);
      showImage(fr.dataset.fn, { dir: toI > curI ? 1 : -1 });
    } else if (fr.dataset.job) showJob(jobById(fr.dataset.job));
  });
  track.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); track.scrollLeft += e.deltaY; }
  }, { passive: false });
  $('filmSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    UI.film = b.dataset.f;
    $('filmSeg').querySelectorAll('.seg__item').forEach((x) => x.classList.toggle('is-on', x === b));
    renderFilm();
  });
  C.on('ratio', ({ filename, ratio }) => {
    const el = frameEls.get(filename);
    if (el) el.style.width = `${Math.round(84 * clamp(ratio, 0.4, 2))}px`;
    if (artEl && artEl.dataset.fn === filename && !UI.natural.has(filename)) fitStage();
  });

  /* ---- 勾选（与图库网格共用 STUDIO.selection） ---- */
  function toggleSelect(fn, on) {
    const want = on === undefined ? !UI.selection.has(fn) : Boolean(on);
    if (want) UI.selection.add(fn); else UI.selection.delete(fn);
    const el = frameEls.get(fn);
    if (el) el.classList.toggle('is-sel', want);
    C.emit('selection', { selection: UI.selection, changed: [fn] });
  }
  function setSelection(list) {
    UI.selection.clear();
    (list || []).forEach((f) => UI.selection.add(f));
    frameEls.forEach((el, fn) => el.classList.toggle('is-sel', UI.selection.has(fn)));
    C.emit('selection', { selection: UI.selection });
  }

  /* ======================= 历史 ======================= */
  async function openHistory() {
    const m = openModal(`<div class="modal__head"><h2>生成历史</h2><span class="mono t3" id="hsCount"></span><span class="grow"></span>
      ${has('clearHistory') ? '<button class="btn btn--danger btn--sm" id="hsClear">' + ic('trash') + '清空历史</button>' : ''}
      <button class="icon-btn" data-close>${ic('x')}</button></div><div class="modal__body"><div class="hist" id="hsList"><div class="empty"><small>读取中…</small></div></div></div>`, { wide: true });
    await C.loadHistory();
    if (!m.isConnected) return;
    const io = lazyIO(m.querySelector('.modal__body'), '400px 0px');
    const draw = () => {
      const list = S.history;
      $('hsCount').textContent = `${list.length} 条`;
      $('hsList').innerHTML = list.length ? list.map((h) => {
        const outs = Array.isArray(h.output_files) ? h.output_files : [];
        const ok = h.status !== 'error' && outs.length;
        return `<div class="hist__row" data-id="${esc(h.id)}">
          <div class="th">${ok ? `<img data-src="/outputs/${esc(outs[0])}" alt="">` : '<i></i>'}</div>
          <div style="min-width:0"><div class="p">${esc(C.firstLine(h.prompt, 90) || '（无提示词）')}</div>
            <div class="m"><span>${esc(String(h.created_at || '').slice(0, 16))}</span><span>${h.mode === 'edit' ? '改图' : '文生图'}</span>${h.elapsed_ms ? `<span>${(h.elapsed_ms / 1000).toFixed(1)}s</span>` : ''}${outs.length > 1 ? `<span>${outs.length} 张</span>` : ''}${h.status === 'error' ? `<span class="e">失败 · ${esc(C.firstLine(h.error, 40))}</span>` : ''}</div></div>
          <div class="a">${ok ? `<button class="btn btn--ghost btn--sm" data-a="show">上舞台</button>` : ''}<button class="btn btn--ghost btn--sm" data-a="apply">套用词</button>${has('deleteHistoryItem') ? `<button class="btn btn--ghost btn--sm btn--icon" data-a="del" title="删除这条记录（不删图片）">${ic('trash')}</button>` : ''}</div></div>`;
      }).join('') : '<div class="empty">' + ic('history') + '<b>没有历史记录</b></div>';
      m.querySelectorAll('img[data-src]').forEach((img) => io.observe(img));
    };
    draw();
    m.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      const row = a.closest('.hist__row');
      const h = S.history.find((x) => String(x.id) === row.dataset.id);
      if (!h) return;
      if (a.dataset.a === 'show') { closeModal(); go('stage'); showImage(h.output_files[0]); }
      else if (a.dataset.a === 'apply') { setPrompt(h.prompt || ''); closeModal(); go('stage'); }
      else if (a.dataset.a === 'del') { await C.deleteHistoryItem(h.id); row.remove(); $('hsCount').textContent = `${S.history.length} 条`; }
    });
    const clr = $('hsClear');
    if (clr) clr.onclick = async () => {
      const n = S.history.length;
      // 确认框是独立顶层（#confirmLayer），叠在历史弹窗之上：取消后历史弹窗原样保留
      if (!(await confirmDialog({ title: '清空生成历史？', body: `<p class="t2" style="margin:0">将删除全部 <b>${n}</b> 条生成记录。<br>只删记录，<b>图库里的图片不会被删除</b>。</p>`, ok: '清空历史', danger: true }))) return;
      try { await C.clearHistory(); closeModal(); C.toast(`已清空 ${n} 条生成历史 · 图片未受影响`); }
      catch (err) { C.toast(`清空失败：${err.message || err}`, 'error'); }
    };
  }
  $('btnHistory').onclick = openHistory;
  C.on('history', () => { $('histCount').textContent = S.history.length || ''; });

  /* ======================= 创作台 ======================= */
  const ta = $('promptInput');
  function autosize() {
    ta.style.height = 'auto';
    ta.style.height = `${clamp(ta.scrollHeight, 140, 260)}px`;
    $('charCount').textContent = `${ta.value.length} 字`;
    syncPoseLock();
  }
  function setPrompt(text) {
    ta.value = C.applyPosePrefixToText(String(text || ''));
    autosize();
    try { localStorage.setItem('lumen_draft', ta.value); } catch (_) {}
  }
  function focusComposer() {
    if (UI.view !== 'stage') go('stage');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  ta.addEventListener('input', () => { autosize(); try { localStorage.setItem('lumen_draft', ta.value); } catch (_) {} });

  function syncPoseLock() {
    const lock = $('poseLock');
    const on = C.hasPoseRef();
    lock.classList.toggle('is-on', on);
    if (on) {
      const kept = ta.value.trim().startsWith(POSE);
      lock.querySelector('span').innerHTML = kept
        ? `提示词最前端已锁定「<em>${POSE}</em>」`
        : `前缀被删掉了 · 发送时会自动补回「<em>${POSE}</em>」`;
    }
  }
  function renderRefs() {
    const tray = $('refTray');
    tray.querySelectorAll('.ref').forEach((x) => x.remove());
    const html = S.refs.map((r) => `<div class="ref${r.isPose ? ' is-pose' : ''}" data-id="${r.id}" title="${esc(r.name || '')}">
      <img src="${esc(r.src)}" alt=""><span class="ref__kind">${r.isPose ? '姿势' : r.kind === 'output' ? '作品' : r.kind === 'asset' ? '资产' : '上传'}</span>
      <button class="ref__x" data-rm="${r.id}" title="移除">${ic('x')}</button></div>`).join('');
    $('btnUpload').insertAdjacentHTML('beforebegin', html);
    $('refsHint').hidden = S.refs.length > 2;
    $('refsHint').innerHTML = S.refs.length ? '再加一张，<br>或直接描述要怎么改' : '拖入、Ctrl+V 粘贴，<br>或在舞台上「基于此图继续改」';
    $('btnClearRefs').hidden = !S.refs.length;
    syncPoseLock();
    renderSendMeta();
  }
  $('refTray').addEventListener('click', (e) => { const x = e.target.closest('[data-rm]'); if (x) C.removeRef(x.dataset.rm); });
  $('btnClearRefs').onclick = () => C.clearRefs();
  $('btnUpload').onclick = () => $('fileInput').click();
  $('fileInput').onchange = (e) => { C.addFiles(e.target.files); e.target.value = ''; };
  C.on('refs', renderRefs);
  C.on('pose-ref', () => setPrompt(ta.value));

  /* ---- 参数：尺寸档位 + 比例格子 + 张数 + 胶囊 ---- */
  const TIERS = [{ key: 'auto', label: '自动', gi: 0 }, { key: '1k', label: '1K', gi: 1 }, { key: '2k', label: '2K', gi: 2 }, { key: '4k', label: '4K', gi: 3 }];
  const tierOf = (v) => { const gi = C.OPTIONS.size.findIndex((g) => g.items.some((it) => it.value === v)); return TIERS.find((t) => t.gi === gi) || TIERS[0]; };
  const ratioShort = (r) => String(r || '').split(' ')[0];
  function renderParams() {
    const p = S.params;
    const tier = tierOf(p.size);
    $('tierSeg').innerHTML = TIERS.map((t) => `<button class="seg__item${t === tier ? ' is-on' : ''}" data-tier="${t.gi}">${t.label}</button>`).join('');
    const group = C.OPTIONS.size[tier.gi];
    $('ratioGrid').innerHTML = group.items.map((it) => {
      const wh = parseWH(it.value);
      let bw = 22, bh = 22;
      if (wh) { const r = wh.w / wh.h; if (r >= 1) { bw = 26; bh = Math.round(26 / r); } else { bh = 26; bw = Math.round(26 * r); } }
      return `<button class="ratio${it.value === p.size ? ' is-on' : ''}" data-size="${it.value}" title="${esc(it.label)} · ${esc(it.ratio)}">
        <span class="ratio__box"><i style="width:${bw}px;height:${bh}px${wh ? '' : ';border-style:dashed'}"></i></span>
        <span class="ratio__r">${esc(ratioShort(it.ratio))}</span><span class="ratio__px">${wh ? `${wh.w}×${wh.h}` : 'auto'}</span></button>`;
    }).join('');
    $('ratioGrid').style.gridTemplateColumns = group.items.length < 3 ? 'repeat(5, minmax(0,1fr))' : `repeat(${Math.max(3, group.items.length)}, minmax(0,1fr))`;
    const mdl = String((S.config && S.config.image_model) || '').toLowerCase();
    const limitHint = ((tier.key === '2k' || tier.key === '4k') && mdl.includes('gpt-image')) ? ' · 当前模型上限约 1K' : '';
    $('sizeReadout').textContent = `${C.sizeMeta(p.size).label}${limitHint}`;
    $('nSeg').innerHTML = C.OPTIONS.n.map((o) => `<button class="seg__item${Number(p.n) === o.value ? ' is-on' : ''}" data-n="${o.value}">${o.value}</button>`).join('') ;
    const lab = (key, v) => { const o = (C.OPTIONS[key] || []).find((x) => String(x.value) === String(v)); return o ? o.label : v; };
    $('paramChips').innerHTML = [
      ['moderation', '审核', p.moderation], ['quality', '画质', p.quality], ['background', '背景', p.background], ['concurrency', '并发', S.concurrency],
    ].map(([k, l, v]) => `<button class="chip" data-chip="${k}">${l} <b>${esc(k === 'concurrency' ? v : lab(k, v))}</b><svg class="ic" style="width:12px;height:12px"><use href="#i-chev"/></svg></button>`).join('');
    renderSendMeta();
  }
  $('tierSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tier]');
    if (!b) return;
    const group = C.OPTIONS.size[Number(b.dataset.tier)];
    const curR = ratioShort(C.sizeMeta(S.params.size).ratio);
    const same = group.items.find((it) => ratioShort(it.ratio) === curR);
    C.setParam('size', (same || group.items[0]).value);
  });
  $('ratioGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-size]'); if (b) C.setParam('size', b.dataset.size); });
  $('nSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) C.setParam('n', Number(b.dataset.n)); });
  $('paramChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]');
    if (!b) return;
    const key = b.dataset.chip;
    const cur = key === 'concurrency' ? S.concurrency : S.params[key];
    const titles = { moderation: '审核强度', quality: '画质', background: '背景', concurrency: '同时生成几路' };
    openPop(b, `<div class="pop__label">${titles[key]}</div>` + C.OPTIONS[key].map((o) => `<button class="pop__item${String(o.value) === String(cur) ? ' is-on' : ''}" data-v="${o.value}">${esc(o.label)}${o.hint ? `<span class="hint">${esc(o.hint)}</span>` : ''}</button>`).join(''), {
      onPick: (v) => C.setParam(key, key === 'concurrency' ? Number(v) : v),
    });
  });
  C.on('params', renderParams);

  function renderSendMeta() {
    const p = S.params;
    const sm = C.sizeMeta(p.size);
    const mode = S.refs.length ? `改图 · ${S.refs.length} 张参考` : '文生图';
    $('sendMeta').innerHTML = `<span>${mode}</span><span>·</span><span>${p.n} 张 · ${esc(sm.group ? sm.group.split(' ')[0] : '')} ${esc(ratioShort(sm.ratio))}</span><span class="grow"></span><span>${S.live ? '' : '演示模式 · 不扣费'}</span>`;
  }

  /* ---- 生成 ---- */
  function followJob(job) {
    UI.cur = { type: 'job', id: job.id };
    renderFilm();
    if (UI.view === 'stage') showJob(job);
  }
  function send(ev) {
    const count = Math.max(1, Number(S.params.n) || 1);
    const jobs = typeof C.enqueueCopies === 'function'
      ? C.enqueueCopies(ta.value, count)
      : [C.enqueue(ta.value)].filter(Boolean);
    if (!jobs.length) return;
    const job = jobs[0];
    if (job.prompt !== ta.value.trim()) setPrompt(job.prompt);
    const btn = $('btnSend');
    const r = btn.getBoundingClientRect();
    const x = ev && ev.clientX ? ev.clientX - r.left : r.width / 2, y = ev && ev.clientY ? ev.clientY - r.top : r.height / 2;
    const d = Math.max(r.width, r.height) * 2.2;
    btn.insertAdjacentHTML('beforeend', `<span class="ripple" style="left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px"></span>`);
    setTimeout(() => { const rp = btn.querySelector('.ripple'); if (rp) rp.remove(); }, 700);
    go('stage');
    followJob(job);
    if (jobs.length > 1) C.toast(`已加入 ${jobs.length} 张生成任务（并发队列执行）`);
  }
  $('btnSend').onclick = (e) => send(e);

  async function optimize() {
    const b = $('btnOptimize');
    const text = ta.value.trim();
    if (!text) { C.toast('先写一点提示词再优化', 'error'); return; }
    b.classList.add('is-busy');
    try {
      const r = await C.optimizePrompt(text);
      setPrompt(r.optimized);
      C.toast(r.demo ? '演示模式：已模拟优化（不扣费）' : '已优化为防误杀版本');
    } catch (e) { C.toast(`优化失败：${e.message}`, 'error'); }
    finally { b.classList.remove('is-busy'); }
  }
  $('btnOptimize').onclick = optimize;
  async function quickMix() {
    const b = $('btnQuickMix');
    b.classList.add('is-busy');
    try {
      const r = await C.randomMix();
      if (!r || !r.prompt) { C.toast('混搭积木为空', 'error'); return; }
      setPrompt(r.prompt);
      const skipped = (r.skippedGroups || []).length;
      C.toast(
        skipped
          ? `已随机混搭 ${r.chosen ? r.chosen.length : ''} 组积木（已避让 ${skipped} 个参考图冲突维度）`
          : `已随机混搭 ${r.chosen ? r.chosen.length : ''} 组积木`
      );
    } catch (e) { C.toast(`混搭失败：${e.message}`, 'error'); }
    finally { b.classList.remove('is-busy'); }
  }
  $('btnQuickMix').onclick = quickMix;

  /* ---- 迷你队列 + 顶栏队列胶囊 ---- */
  function renderQueue() {
    const act = S.active, wait = S.queue;
    $('miniQueue').innerHTML = act.map((j) => `<div class="mq__row" data-mq="${j.id}"><span class="p">${esc(C.firstLine(j.prompt, 34))}</span><span class="v">${Math.round((j.progress || 0) * 100)}%</span><div class="mq__bar"><i style="width:${(j.progress || 0) * 100}%"></i></div></div>`).join('')
      + (wait.length ? `<div class="mq__wait"><span>还有 ${wait.length} 个在等待</span><span class="grow"></span><button class="linkbtn" data-clear-wait>清空等待</button></div>` : '');
    const slots = $('qcapSlots');
    slots.innerHTML = Array.from({ length: S.concurrency }, (_, i) => `<i class="${i < act.length ? 'on' : ''}"></i>`).join('');
    $('qcapText').textContent = act.length || wait.length ? `${act.length}/${S.concurrency}${wait.length ? ` · 等待 ${wait.length}` : ''}` : '空闲';
    $('queueCap').classList.toggle('is-busy', Boolean(act.length));
  }
  $('miniQueue').addEventListener('click', (e) => {
    if (e.target.closest('[data-clear-wait]')) { C.clearWaiting(); return; }
    const r = e.target.closest('[data-mq]');
    if (r) showJob(jobById(r.dataset.mq));
  });
  $('queueCap').onclick = (e) => {
    const row = (j) => {
      const st = j.status === 'running' ? `${Math.round(j.progress * 100)}%` : j.status === 'queued' ? '等待' : j.status === 'error' ? '失败' : `${((j.elapsed || 0) / 1000).toFixed(0)}s`;
      return `<button class="pop__item" data-v="job:${j.id}"><span style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(C.firstLine(j.prompt, 30))}</span><span class="hint">${st}</span></button>`;
    };
    const fin = S.finished.slice(0, 5);
    openPop(e.currentTarget, `<div style="width:320px">
      <div class="pop__label">运行中 ${S.active.length} / ${S.concurrency} 路${S.queue.length ? ` · 等待 ${S.queue.length}` : ''}</div>
      ${S.active.map(row).join('') || '<div class="pop__label" style="color:var(--text-2)">没有正在生成的任务</div>'}
      ${S.queue.length ? `<div class="pop__sep"></div><div class="pop__label">等待中</div>${S.queue.map(row).join('')}<button class="pop__item" data-v="clear" style="color:var(--danger)">${ic('trash')}清空等待</button>` : ''}
      ${fin.length ? `<div class="pop__sep"></div><div class="pop__label">最近完成</div>${fin.map(row).join('')}` : ''}
      <div class="pop__sep"></div><button class="pop__item" data-v="history">${ic('history')}生成历史<span class="hint">${S.history.length || ''}</span></button></div>`, {
      align: 'right',
      onPick: (v) => {
        if (v === 'clear') C.clearWaiting();
        else if (v === 'history') openHistory();
        else if (v.startsWith('job:')) { go('stage'); showJob(jobById(v.slice(4))); }
      },
    });
  };
  C.on('queue', () => {
    renderQueue();
    // 胶片条里的活槽位：结构变化才重绘
    const ids = sessionJobs().map((j) => `${j.id}:${j.status}`).join();
    if (ids !== renderFilm._jobs) { renderFilm._jobs = ids; renderFilm(); }
    if (UI.cur && UI.cur.type === 'job') renderHead();
  });
  C.on('progress', (job) => {
    updateJobFrame(job);
    const r = document.querySelector(`[data-mq="${job.id}"]`);
    if (r) { r.querySelector('.v').textContent = `${Math.round(job.progress * 100)}%`; r.querySelector('i').style.width = `${job.progress * 100}%`; }
  });
  C.on('job-done', (job) => {
    if (job.status === 'done') {
      const fns = job.results.map((g) => g.filename);
      job.results.forEach((g) => UI.sessionItems.set(g.filename, g));
      UI.sessionFiles = fns.concat(UI.sessionFiles.filter((f) => !fns.includes(f)));
      fns.forEach((f) => UI.newFiles.add(f));
      sortGallery();
      const watching = UI.cur && UI.cur.type === 'job' && UI.cur.id === job.id;
      const actSz = job.record && job.record.actual_size ? String(job.record.actual_size).replace('x', '×') : '';
      const reqSz = job.params && job.params.size ? String(job.params.size).replace('x', '×') : '';
      const downgraded = Boolean(actSz && reqSz && reqSz !== 'auto' && actSz !== reqSz);
      renderFilm._jobs = null;
      if (watching && fns.length) {
        UI.cur = { type: 'img', filename: fns[0] };
        renderFilm();
        if (UI.view === 'stage') showImage(fns[0], { develop: true });
        if (downgraded) C.toast(`实际输出 ${actSz}（请求 ${reqSz}，受上游模型分辨率上限影响）`);
      } else {
        renderFilm();
        C.toast(`新作品已入胶片条 · ${fns.length} 张${downgraded ? ` · 实际 ${actSz}（请求 ${reqSz}）` : ''}${job.demo ? '（演示回放）' : ''}`);
      }
      renderFavs(); renderGalleryCount();
    } else {
      renderFilm._jobs = null; renderFilm();
      if (UI.cur && UI.cur.type === 'job' && UI.cur.id === job.id) showJob(job);
    }
  });

  /* ======================= 详情 / 收藏 标签 ======================= */
  $('panelTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    UI.tab = b.dataset.tab;
    $('panelTabs').querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t === b));
    document.querySelectorAll('.ppane').forEach((p) => { p.hidden = p.dataset.pane !== UI.tab; });
    if (UI.tab === 'favs') renderFavs();
    C.emit('panel-tab', { tab: UI.tab });
  });
  function promptHTML(p) {
    const t = String(p || '');
    if (!t) return '<span class="t3">（这张图没有记录提示词）</span>';
    return t.startsWith(POSE) ? `<mark>${POSE}</mark>${esc(t.slice(POSE.length))}` : esc(t);
  }
  function renderDetail() {
    const box = $('tabDetail');
    const cur = UI.cur;
    if (!cur) { box.innerHTML = '<div class="empty"><small>舞台上还没有作品</small></div>'; return; }
    if (cur.type === 'job') {
      const j = jobById(cur.id);
      if (!j) { box.innerHTML = ''; return; }
      box.innerHTML = `<div class="detail__prompt">${promptHTML(j.prompt)}</div>
        <div class="detail__acts">${j.status === 'error' ? `<button class="btn btn--primary" data-jd="opt">${ic('spark')}优化防误杀词后重试</button><button class="btn btn--sm" data-jd="retry">原样重试</button>` : ''}<button class="btn btn--sm" data-jd="back">放回输入框</button></div>
        <dl class="kv"><dt>状态</dt><dd>${{ queued: '排队中', running: '生成中', error: '失败', done: '完成' }[j.status]}</dd><dt>模型</dt><dd class="mono">${esc(j.model)}</dd>
        <dt>尺寸</dt><dd class="mono">${esc(C.sizeMeta(j.params.size).label)}</dd><dt>参数</dt><dd>${j.params.n} 张 · 画质 ${esc(j.params.quality)} · 审核 ${esc(j.params.moderation)}</dd><dt>参考图</dt><dd>${j.refs.length ? `${j.refs.length} 张${j.refs.some((r) => r.isPose) ? ' · 含姿势' : ''}` : '无'}</dd></dl>`;
      box.querySelectorAll('[data-jd]').forEach((b) => { b.onclick = () => jobAction(j, b.dataset.jd); });
      return;
    }
    const it = byName(cur.filename);
    if (!it) { box.innerHTML = ''; return; }
    const nat = UI.natural.get(it.filename);
    box.innerHTML = `<div class="detail__prompt">${promptHTML(it.prompt)}</div>
      <div class="detail__acts">
        <button class="btn btn--primary" data-d="continue">${ic('image')}基于此图继续改</button>
        <button class="btn btn--sm" data-d="apply">${ic('apply')}套用词</button>
        <button class="btn btn--sm" data-d="copy">${ic('copy')}复制词</button>
        <button class="btn btn--sm" data-d="edit">${ic('edit')}编辑词</button>
        <button class="btn btn--sm" data-d="reverse">${ic('reverse')}反推词</button>
      </div>
      <dl class="kv">
        <dt>模型</dt><dd class="mono">${esc(it.model || '—')}</dd>
        <dt>实际尺寸</dt><dd class="mono">${nat ? `${nat.w}×${nat.h}` : (it.actual_size ? esc(String(it.actual_size).replace('x', '×')) : '读取中')}</dd>
        <dt>请求尺寸</dt><dd class="mono">${esc(it.size || 'auto')} ${esc(C.sizeMeta(it.size).ratio || '')}</dd>
        <dt>模式</dt><dd>${it.mode === 'edit' ? '改图（续改）' : '文生图'}</dd>
        <dt>时间</dt><dd class="mono">${esc(it.created_at || '')}</dd>
        <dt>文件</dt><dd class="mono" title="${esc(it.filename)}">${esc(it.filename)} · ${esc(C.fmtBytes(Number(it.file_size)))}</dd>
      </dl>`;
    box.querySelectorAll('[data-d]').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.d;
        if (a === 'continue') actions.continueFrom(it.filename); else if (a === 'apply') actions.applyPrompt(it.filename);
        else if (a === 'copy') actions.copyPrompt(it.filename); else if (a === 'edit') actions.editPrompt(it.filename);
        else if (a === 'reverse') actions.reverse(it.filename);
      };
    });
  }
  const favIO = lazyIO($('panel'), '300px 0px');
  function renderFavs() {
    const favs = sorted.filter((g) => g.favorite);
    $('favBadge').textContent = favs.length;
    if (UI.tab !== 'favs') return;
    const box = $('tabFavs');
    favIO.disconnect();
    box.innerHTML = favs.length ? `<div class="favs">${favs.map((g) => `<button data-fn="${esc(g.filename)}" class="${UI.cur && UI.cur.filename === g.filename ? 'is-cur' : ''}" title="${esc(C.firstLine(g.prompt, 50))}"><img alt=""></button>`).join('')}</div>`
      : `<div class="empty">${ic('star')}<b>还没有收藏</b><small>在舞台按 F 收藏；清空图库时收藏会被保护</small></div>`;
    box.querySelectorAll('[data-fn]').forEach((b) => { const img = b.firstElementChild; if (!setThumbImg(img, byName(b.dataset.fn).url)) favIO.observe(img); });
  }
  $('tabFavs').addEventListener('click', (e) => { const b = e.target.closest('[data-fn]'); if (b) showImage(b.dataset.fn); });

  /* ======================= 顶栏杂项 ======================= */
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('lumen_theme', t); } catch (_) {}
    $('btnTheme').innerHTML = ic(t === 'gallery' ? 'moon' : 'sun');
    $('btnTheme').title = t === 'gallery' ? '切换到暗房（深色）' : '切换到美术馆（浅色）';
    if (formingEl && formingEl._job) showJob(formingEl._job);
  }
  $('btnTheme').onclick = () => { setTheme(document.documentElement.dataset.theme === 'gallery' ? 'darkroom' : 'gallery'); };
  function renderConn() {
    const b = $('btnConn');
    const ok = C.isConnected();
    b.classList.toggle('is-ok', ok); b.classList.toggle('is-bad', !ok);
    $('connModel').textContent = ok ? (S.config.image_model || '未选模型') : '未连接 · 去设置';
    b.title = ok ? `${S.config.base_url} · ${C.maskedKey()}\n点击打开「连接与模型」` : '尚未配置网关，点击打开「连接与模型」';
  }
  $('btnConn').onclick = openSettings;
  C.on('config', renderConn);
  C.on('need-settings', openSettings);

  /* ======================= 图库视图外壳（网格由 features/gallery.js 填充） ======================= */
  function renderGalleryCount() {
    const f = sorted.reduce((s, g) => s + (g.favorite ? 1 : 0), 0);
    $('galleryCount').textContent = `${sorted.length} 张 · 收藏 ${f}`;
  }
  function setGalleryMode(mode) {
    UI.galleryMode = mode;
    try { localStorage.setItem('lumen_gallery_mode', mode); } catch (_) {}
    $('galleryModeSeg').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === mode));
    $('galleryGridRoot').hidden = mode === 'roam';
    $('roamRoot').hidden = mode !== 'roam';
    $('galleryBody').classList.toggle('is-flush', mode === 'roam');
    Roam.setActive(UI.view === 'gallery' && mode === 'roam');
    C.emit('gallery-mode', { mode });
  }
  $('galleryModeSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) setGalleryMode(b.dataset.mode); });
  function setGalleryFilter(patch) {
    Object.assign(UI.galleryFilter, patch || {});
    Roam.refresh();
    C.emit('gallery-filter', { ...UI.galleryFilter });
  }
  function filteredGallery() {
    const q = UI.galleryFilter.q.trim().toLowerCase();
    return sorted.filter((g) => (!UI.galleryFilter.favOnly || g.favorite) && (!q || String(g.prompt || '').toLowerCase().includes(q) || String(g.model || '').toLowerCase().includes(q) || g.filename.toLowerCase().includes(q)));
  }
  function mountPlaceholders() {
    const ph = (title, sub) => `<div class="empty mount-ph" style="min-height:50vh">${ic('layers')}<b>${title}</b><small>${sub}</small></div>`;
    if (!$('galleryGridRoot').children.length) $('galleryGridRoot').innerHTML = ph('网格管理', '功能模块 features/gallery.js 加载后出现：勾选、Shift 连选、ZIP、删除（跳过收藏）、清空保护');
    if (!$('assetsRoot').children.length) $('assetsRoot').innerHTML = ph('资产库', '功能模块 features/assets.js 加载后出现：6 个子库、5 视角、批量入队');
    if (!$('mixerRoot').children.length) $('mixerRoot').innerHTML = ph('提示词混搭', '功能模块 features/mixer.js 加载后出现：积木、锁定、组合、批量随机');
    if (!$('quickAssetsRoot').children.length) $('quickAssetsRoot').innerHTML = `<div class="empty"><small>资产速配由 features/assets.js 提供</small></div><button class="btn btn--sm" style="width:100%" onclick="STUDIO.go('assets')">去资产库全宽挑选 →</button>`;
  }

  /* ======================= 漫游（图库的一个模式） ======================= */
  const Roam = (() => {
    const TW = 176, TH = 258, GX = 22, GY = 30, SX = TW + GX, SY = TH + GY;
    let root = null, wall = null, hud = null, active = false, raf = 0, data = [], R = 1;
    const cam = { x: 0, y: 0, z: 1, tz: 1 }, vel = { x: 0, y: 0 };
    const tiles = new Map(), pool = [];
    let dragging = false, down = null, last = null, lastT = 0, fly = null;

    function spiralIndex(x, y) {
      const k = Math.max(Math.abs(x), Math.abs(y));
      if (!k) return 0;
      const s = (2 * k - 1) ** 2;
      if (x === k && y > -k) return s + (y + k - 1);
      if (y === k) return s + 2 * k + (k - 1 - x);
      if (x === -k) return s + 4 * k + (k - 1 - y);
      return s + 6 * k + (x + k - 1);
    }
    function init() {
      if (root) return;
      root = $('roamRoot');
      root.style.setProperty('--tw', `${TW}px`); root.style.setProperty('--th', `${TH}px`);
      root.innerHTML = `<div class="roam__wall"></div><div class="roam__hud"><span>最新作品在中心，越往外越早</span><span>拖拽 · 滚轮平移 · Ctrl+滚轮缩放 · 点击作品回舞台</span><b id="roamRead"></b></div>`;
      wall = root.firstElementChild; hud = $('roamRead');
      root.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        down = { x: e.clientX, y: e.clientY }; last = { x: e.clientX, y: e.clientY, t: performance.now() };
        fly = null; vel.x = vel.y = 0; root.setPointerCapture(e.pointerId);
      });
      root.addEventListener('pointermove', (e) => {
        if (!down) return;
        const now = performance.now(), dx = e.clientX - last.x, dy = e.clientY - last.y;
        if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { dragging = true; root.classList.add('is-drag'); }
        if (dragging) {
          cam.x -= dx / cam.z; cam.y -= dy / cam.z;
          const k = 16.67 / Math.max(1, now - last.t);
          vel.x = vel.x * 0.4 + (-dx / cam.z * k) * 0.6; vel.y = vel.y * 0.4 + (-dy / cam.z * k) * 0.6;
        }
        last = { x: e.clientX, y: e.clientY, t: now };
      });
      root.addEventListener('pointerup', (e) => {
        const was = dragging;
        dragging = false; root.classList.remove('is-drag');
        if (last && performance.now() - last.t > 90) { vel.x = vel.y = 0; }
        if (!was && down) {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const node = el && el.closest('.rt');
          const t = node && tiles.get(node.dataset.k);
          if (t && t.item) {
            const pic = t.el.querySelector('.rt__pic');
            const rect = pic.getBoundingClientRect();
            const src = t.img.currentSrc || t.img.src;
            go('stage');
            showImage(t.item.filename, { flipFrom: { rect, src } });
          }
        }
        down = null;
      });
      root.addEventListener('wheel', (e) => {
        e.preventDefault(); fly = null;
        if (e.ctrlKey) { cam.tz = clamp(cam.tz * (e.deltaY > 0 ? 0.9 : 1.1), 0.45, 1.8); return; }
        const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
        vel.x += dx * 0.05 / cam.z; vel.y += dy * 0.05 / cam.z;
      }, { passive: false });
      C.on('favorite', ({ filename }) => tiles.forEach((t) => { if (t.item && t.item.filename === filename) caption(t); }));
    }
    function refresh() {
      data = filteredGallery();
      R = Math.max(1, Math.ceil((Math.sqrt(data.length) - 1) / 2));
      tiles.forEach((t, k) => { recycle(t, k); });
    }
    function recycle(t, k) { tiles.delete(k); t.el.remove(); t.want = null; pool.push(t); }
    function tileEl() {
      const t = pool.pop();
      if (t) { wall.appendChild(t.el); return t; }
      const el = document.createElement('div');
      el.className = 'rt';
      el.innerHTML = '<div class="rt__pic"><img alt="" draggable="false"></div><div class="rt__cap"><span class="a"></span><span class="b"></span></div>';
      wall.appendChild(el);
      return { el, img: el.querySelector('img'), a: el.querySelector('.a'), b: el.querySelector('.b') };
    }
    function caption(t) {
      const it = t.item;
      t.a.innerHTML = `№${String(sorted.length - Math.max(0, frameIndex(it.filename))).padStart(4, '0')}${it.favorite ? ' <span class="f">★</span>' : ''}`;
      t.b.textContent = String(it.created_at || '').slice(5, 10);
    }
    function assign(t, c, r, i, k) {
      t.item = data[i]; t.el.dataset.k = k;
      caption(t);
      const u = t.item.url;
      t.want = u;
      t.img.classList.remove('on'); t.img.removeAttribute('src');
      const hit = thumbUrl.get(u);
      if (hit) { t.img.src = hit; t.img.classList.add('on'); return; }
      const prio = 10 - Math.min(9, Math.hypot(c * SX - cam.x, r * SY - cam.y) / 400);
      getThumb(u, prio).then((src) => { if (t.want !== u) return; t.img.onload = () => t.img.classList.add('on'); t.img.src = src; });
    }
    function frame(now) {
      if (!active) return;
      const dt = Math.min(48, now - lastT) / 16.67; lastT = now;
      const vw = root.clientWidth, vh = root.clientHeight;
      if (!dragging) {
        cam.x += vel.x * dt; cam.y += vel.y * dt;
        const f = Math.pow(0.935, dt); vel.x *= f; vel.y *= f;
        if (Math.abs(vel.x) < 0.01) vel.x = 0; if (Math.abs(vel.y) < 0.01) vel.y = 0;
        // 软边界：超出最外圈会被轻轻拉回
        const bx = R * SX, by = R * SY;
        if (Math.abs(cam.x) > bx) cam.x += (Math.sign(cam.x) * bx - cam.x) * 0.08 * dt;
        if (Math.abs(cam.y) > by) cam.y += (Math.sign(cam.y) * by - cam.y) * 0.08 * dt;
      }
      if (fly) { cam.x += (fly.x - cam.x) * 0.09 * dt; cam.y += (fly.y - cam.y) * 0.09 * dt; if (Math.hypot(fly.x - cam.x, fly.y - cam.y) < 0.6) fly = null; }
      cam.z += (cam.tz - cam.z) * 0.12 * dt;
      const z = cam.z;
      const speed = Math.min(60, Math.hypot(vel.x, vel.y));
      const warp = 0.07 + speed * 0.0028;
      const halfW = vw / 2 / z * 1.3 + SX, halfH = vh / 2 / z * 1.3 + SY;
      const c0 = Math.floor((cam.x - halfW) / SX), c1 = Math.ceil((cam.x + halfW) / SX);
      const r0 = Math.floor((cam.y - halfH) / SY) - 1, r1 = Math.ceil((cam.y + halfH) / SY);
      const seen = new Set();
      const N = data.length;
      for (let c = c0; c <= c1; c++) {
        const off = (c & 1) ? SY / 2 : 0;
        for (let r = r0; r <= r1; r++) {
          const i = spiralIndex(c, r);
          if (i >= N) continue;
          let sx = (c * SX - cam.x) * z, sy = (r * SY + off - cam.y) * z;
          const nx = sx / (vw / 2), ny = sy / (vh / 2);
          const r2 = (nx * nx + ny * ny) / 2;
          if (r2 > 2.2) continue;
          const k = `${c},${r}`;
          seen.add(k);
          let t = tiles.get(k);
          if (!t) { t = tileEl(); assign(t, c, r, i, k); tiles.set(k, t); }
          const lens = 1 - warp * r2;
          sx = sx * lens + vw / 2; sy = sy * lens + vh / 2;
          const s = z * (1 - 0.15 * Math.min(1.4, r2));
          t.el.style.transform = `translate3d(${(sx - TW / 2).toFixed(1)}px,${(sy - TH / 2).toFixed(1)}px,0) scale(${s.toFixed(4)})`;
        }
      }
      tiles.forEach((t, k) => { if (!seen.has(k)) recycle(t, k); });
      hud.textContent = `${N} 张 · ${z.toFixed(2)}×`;
      raf = requestAnimationFrame(frame);
    }
    function setActive(on) {
      if (on === active) return;
      active = on;
      if (on) { init(); if (!data.length || data.length !== filteredGallery().length) refresh(); lastT = performance.now(); raf = requestAnimationFrame(frame); }
      else cancelAnimationFrame(raf);
    }
    function home() { fly = { x: 0, y: 0 }; cam.tz = 1; }
    return { setActive, refresh: () => { if (root) refresh(); }, home };
  })();

  /* ======================= 命令面板 Ctrl+K ======================= */
  let cmdItems = [], cmdIdx = 0;
  function curFn() { return UI.cur && UI.cur.type === 'img' ? UI.cur.filename : null; }
  function commandList() {
    const fn = curFn();
    const list = [
      { g: '视图', l: '舞台', k: '1', ic: 'stage', run: () => go('stage') },
      { g: '视图', l: '图库 · 网格', k: '2', ic: 'grid', run: () => { go('gallery'); setGalleryMode('grid'); } },
      { g: '视图', l: '图库 · 漫游', s: '画墙快速扫千图', ic: 'roam', run: () => { go('gallery'); setGalleryMode('roam'); } },
      { g: '视图', l: '资产库', k: '3', ic: 'layers', run: () => go('assets') },
      { g: '视图', l: '提示词混搭', k: '4', ic: 'mix', run: () => go('mixer') },
      { g: '创作', l: '生成', k: 'Ctrl ↵', ic: 'spark', run: () => send() },
      { g: '创作', l: '优化防误杀词', ic: 'spark', run: optimize },
      { g: '创作', l: '快速混搭', ic: 'dice', run: quickMix },
      { g: '创作', l: '上传参考图', ic: 'plus', run: () => $('fileInput').click() },
      { g: '创作', l: '清空参考图', ic: 'x', run: () => C.clearRefs(), hide: !S.refs.length },
      { g: '创作', l: '聚焦输入框', k: '/', ic: 'edit', run: focusComposer },
    ];
    if (fn) list.push(
      { g: '当前作品', l: byName(fn) && byName(fn).favorite ? '取消收藏' : '收藏', k: 'F', ic: 'star', run: () => C.toggleFavorite(fn) },
      { g: '当前作品', l: '基于此图继续改', ic: 'image', run: () => actions.continueFrom(fn) },
      { g: '当前作品', l: '套用词', ic: 'apply', run: () => actions.applyPrompt(fn) },
      { g: '当前作品', l: '复制词', ic: 'copy', run: () => actions.copyPrompt(fn) },
      { g: '当前作品', l: '编辑词', ic: 'edit', run: () => actions.editPrompt(fn) },
      { g: '当前作品', l: '反推词', ic: 'reverse', run: () => actions.reverse(fn) },
      { g: '当前作品', l: '下载原图', ic: 'down', run: () => actions.download(fn) },
      { g: '当前作品', l: UI.selection.has(fn) ? '取消勾选' : '勾选', k: 'Space', ic: 'apply', run: () => toggleSelect(fn) },
    );
    list.push(
      { g: '查看', l: UI.exhibit ? '退出展陈' : '展陈模式', k: 'E', ic: 'frame', run: () => setExhibit(!UI.exhibit) },
      { g: '查看', l: UI.loupe ? '关闭放大镜' : '2.6× 放大镜', k: 'L', ic: 'loupe', run: () => setLoupe(!UI.loupe) },
      { g: '查看', l: '切换主题（暗房 / 美术馆）', ic: 'sun', run: () => $('btnTheme').click() },
      { g: '队列与历史', l: '生成历史', s: '含失败记录 · 可删除', ic: 'history', run: openHistory },
      { g: '队列与历史', l: '清空历史', s: '只删记录，不删图片', ic: 'trash', run: async () => { await openHistory(); const b = $('hsClear'); if (b) b.click(); }, hide: !has('clearHistory') },
      { g: '队列与历史', l: '清空等待队列', ic: 'trash', run: () => C.clearWaiting(), hide: !S.queue.length },
      { g: '设置', l: '连接与模型', s: 'Base URL · API Key · 模型', ic: 'settings', run: openSettings },
    );
    C.OPTIONS.size.forEach((g) => g.items.forEach((it) => list.push({ g: '尺寸', l: `尺寸 ${g.group.split(' ')[0]} ${ratioShort(it.ratio)}`, s: it.label, ic: 'frame', on: S.params.size === it.value, run: () => C.setParam('size', it.value), more: true })));
    C.OPTIONS.concurrency.forEach((o) => list.push({ g: '并发', l: `并发 ${o.value} 路`, s: o.value === 3 ? '推荐' : '', ic: 'layers', on: S.concurrency === o.value, run: () => C.setParam('concurrency', o.value), more: true }));
    C.OPTIONS.n.forEach((o) => list.push({ g: '张数', l: `每次 ${o.label}`, ic: 'image', on: Number(S.params.n) === o.value, run: () => C.setParam('n', o.value), more: true }));
    return list.filter((x) => !x.hide);
  }
  function openCmdk() {
    closePop();
    $('cmdkLayer').hidden = false;
    $('cmdkInput').value = '';
    renderCmdk();
    setTimeout(() => $('cmdkInput').focus(), 20);
  }
  function closeCmdk() { $('cmdkLayer').hidden = true; }
  bindLayer($('cmdkLayer'), closeCmdk);
  const cmdIO = lazyIO($('cmdkList'), '200px 0px');
  function renderCmdk() {
    const q = $('cmdkInput').value.trim().toLowerCase();
    let cmds = commandList();
    cmds = q ? cmds.filter((c) => `${c.l} ${c.s || ''} ${c.g}`.toLowerCase().includes(q)) : cmds.filter((c) => !c.more);
    const works = q.length >= 1 ? sorted.filter((g) => String(g.prompt || '').toLowerCase().includes(q)).slice(0, 8).map((g) => ({ g: `作品 · 提示词含「${q}」`, l: C.firstLine(g.prompt, 46), img: g.url, run: () => { go('stage'); showImage(g.filename); } })) : [];
    cmdItems = cmds.concat(works);
    cmdIdx = 0;
    let lastG = '';
    cmdIO.disconnect();
    $('cmdkList').innerHTML = cmdItems.map((c, i) => {
      const head = c.g !== lastG ? `<div class="cmdk__group">${esc(c.g)}</div>` : '';
      lastG = c.g;
      return `${head}<button class="cmdk__item${i === 0 ? ' is-active' : ''}" data-i="${i}">${c.img ? `<img data-src="${esc(c.img)}" alt="">` : ic(c.ic || 'cmd')}<span class="main"${c.on ? ' style="color:var(--accent)"' : ''}>${esc(c.l)}</span>${c.s ? `<span class="sub">${esc(c.s)}</span>` : '<span class="sub"></span>'}${c.k ? `<kbd>${esc(c.k)}</kbd>` : '<span class="cmdk__go">↵</span>'}</button>`;
    }).join('') || `<div class="empty"><small>没有匹配的指令或作品</small></div>`;
    $('cmdkList').querySelectorAll('img[data-src]').forEach((img) => cmdIO.observe(img));
  }
  function runCmd(i) { const c = cmdItems[i]; if (!c) return; closeCmdk(); c.run(); }
  $('cmdkInput').addEventListener('input', renderCmdk);
  $('cmdkInput').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      cmdIdx = clamp(cmdIdx + (e.key === 'ArrowDown' ? 1 : -1), 0, cmdItems.length - 1);
      $('cmdkList').querySelectorAll('.cmdk__item').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.i) === cmdIdx));
      const a = $('cmdkList').querySelector('.is-active');
      if (a) a.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdIdx); }
    else if (e.key === 'Escape') { e.preventDefault(); closeCmdk(); }
  });
  $('cmdkList').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) runCmd(Number(b.dataset.i)); });
  $('cmdkList').addEventListener('pointermove', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b || Number(b.dataset.i) === cmdIdx) return;
    cmdIdx = Number(b.dataset.i);
    $('cmdkList').querySelectorAll('.cmdk__item').forEach((x) => x.classList.toggle('is-active', x === b));
  });
  $('btnCmdk').onclick = openCmdk;

  /* ======================= 键盘 ======================= */
  const typing = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  document.addEventListener('keydown', (e) => {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'k' || k === 'K')) { e.preventDefault(); if ($('cmdkLayer').hidden) openCmdk(); else closeCmdk(); return; }
    if (!$('cmdkLayer').hidden) return;
    if ((e.ctrlKey || e.metaKey) && k === 'Enter') {
      if (layers().length) return;
      e.preventDefault(); send(); return;
    }
    if (k === 'Escape') {
      if (curPop) { closePop(); return; }
      if ($('confirmLayer') && !$('confirmLayer').hidden) { closeConfirm(false); return; }
      if (!$('modalRoot').hidden) { closeModal(); return; }
      if (!$('promptEditModal').hidden) { closeLayer('promptEditModal'); return; }
      if (!$('settingsModal').hidden) { closeLayer('settingsModal'); return; }
      if (typing(e.target)) { e.target.blur(); return; }
      if (UI.exhibit) { setExhibit(false); return; }
      if (UI.loupe) { setLoupe(false); return; }
      return;
    }
    if (layers().length || typing(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (k >= '1' && k <= '4') { go(VIEWS[Number(k) - 1]); return; }
    if (k === '/') { e.preventDefault(); focusComposer(); return; }
    if (UI.view !== 'stage') return;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); stepStage(k === 'ArrowLeft' ? -1 : 1); }
    else if (k === 'f' || k === 'F') { if (curFn()) { e.preventDefault(); C.toggleFavorite(curFn()); } }
    else if (k === ' ') { if (curFn()) { e.preventDefault(); toggleSelect(curFn()); C.toast(UI.selection.has(curFn()) ? `已勾选 · 共 ${UI.selection.size} 张` : `已取消勾选 · 共 ${UI.selection.size} 张`); } }
    else if (k === 'e' || k === 'E') { e.preventDefault(); setExhibit(!UI.exhibit); }
    else if (k === 'l' || k === 'L') { e.preventDefault(); setLoupe(!UI.loupe); }
  });

  /* ======================= 数据事件 ======================= */
  C.on('gallery', () => {
    sortGallery();
    renderFilm(); renderFavs(); renderGalleryCount(); Roam.refresh();
    if (UI.cur && UI.cur.type === 'img' && !byName(UI.cur.filename)) {
      if (sorted.length) showImage(sorted[0].filename); else showEmpty();
    } else { renderHead(); renderDetail(); }
  });
  C.on('favorite', ({ filename, favorite }) => {
    const el = frameEls.get(filename);
    if (el) {
      const star = el.querySelector('.fr__fav');
      if (favorite && !star) el.insertAdjacentHTML('beforeend', `<span class="fr__fav">${ic('star')}</span>`);
      else if (!favorite && star) star.remove();
    }
    if (UI.cur && UI.cur.filename === filename) renderHead();
    renderFavs(); renderGalleryCount();
    if (UI.film === 'fav') renderFilm();
  });

  /* ======================= 对外 API ======================= */
  window.STUDIO = {
    showStage(filename, opts) { go('stage'); showImage(filename, opts); },
    setPrompt, focusComposer, getPrompt: () => ta.value,
    openModal, closeModal, confirm: confirmDialog,
    go, refreshFilmstrip: renderFilm,
    openSettings, closeSettings: () => closeLayer('settingsModal'),
    openPromptEdit, closePromptEdit: () => closeLayer('promptEditModal'),
    openHistory, exhibit: setExhibit,
    openPop, closePop,
    selection: UI.selection, toggleSelect, setSelection,
    galleryFilter: UI.galleryFilter, setGalleryFilter, filteredGallery,
    sortedGallery: () => sorted,
    current: () => (UI.cur ? { ...UI.cur } : null),
    thumb: getThumb, lazyIO, setThumbImg,
    actions, ic,
  };

  /* ======================= 启动 ======================= */
  function boot() {
    setTheme(document.documentElement.dataset.theme || 'darkroom');
    document.body.classList.toggle('is-demo', !S.live);
    try { const d = localStorage.getItem('lumen_draft'); if (d) ta.value = d; } catch (_) {}
    autosize(); renderParams(); renderRefs(); renderQueue(); renderConn();
    C.bindDrop(document, (on) => $('dropHint').classList.toggle('is-on', on));
    C.on('ready', () => {
      sortGallery();
      renderFilm(); renderFavs(); renderGalleryCount(); renderParams();
      if (sorted.length) showImage(sorted[0].filename); else showEmpty();
      mountPlaceholders();
      setGalleryMode(UI.galleryMode);
      C.loadHistory().catch(() => {});
    });
    C.boot();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot);
})();
