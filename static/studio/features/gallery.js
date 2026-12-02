/* ==========================================================================
   Lumen Studio · 图库管理模块 features/gallery.js
   挂载点：#galleryToolsRoot（工具条） + #galleryGridRoot（真实比例行式网格）
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  const ST = window.STUDIO;
  if (!C || !ST) return;

  const $ = (id) => document.getElementById(id);
  const esc = C.esc;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const TARGET_H = 220;
  const MIN_H = 136;
  const MAX_H = 310;
  const GAP = 10;

  let currentView = 'stage';
  let galleryMode = localStorage.getItem('lumen_gallery_mode') === 'roam' ? 'roam' : 'grid';
  let gridDirty = true;
  let lastWidth = 0;

  // 当前渲染快照，用于快速增量更新和原地重排
  let currentItems = [];
  let sections = []; // [{ label, items: [{ item, idx, ratio }], el, rowsEl }]
  const cardByFn = new Map(); // filename -> { el, secIdx, item, ratio }
  let lastCheckedFn = null;
  let lastCheckedIdx = -1;

  let io = null;
  let resizeObs = null;
  let resizeRaf = 0;
  let ratioTimer = 0;
  const dirtySecSet = new Set();
  let zipBusy = false;

  function safeRatio(item) {
    const r = C.ratioOf(item);
    return clamp(Number.isFinite(r) && r > 0 ? r : 0.72, 0.4, 2.3);
  }

  function measureWidth() {
    const root = $('galleryGridRoot');
    if (root && root.clientWidth > 120) return root.clientWidth;
    const body = $('galleryBody');
    if (body && body.clientWidth > 120) return body.clientWidth - 56;
    return Math.max(720, (window.innerWidth || 1440) - 56);
  }

  /* ---------------- Justified Rows 计算 ---------------- */
  function layoutRows(entries, containerWidth) {
    const W = Math.max(260, Math.floor(containerWidth));
    const boxes = new Array(entries.length);
    let row = [];
    let sumR = 0;
    let totalH = 0;

    const flush = (isLast) => {
      if (!row.length) return;
      const gapTotal = (row.length - 1) * GAP;
      let h;
      if (isLast) {
        h = TARGET_H;
        // 最后一行不拉伸；仅当单行本身比容器宽时按比例缩小
        if (sumR * h + gapTotal > W) {
          h = Math.max(MIN_H, (W - gapTotal) / sumR);
        }
      } else {
        h = clamp((W - gapTotal) / sumR, MIN_H, MAX_H);
      }
      const hPx = Math.round(h);
      let usedW = 0;
      row.forEach((entry, i) => {
        let wPx;
        if (!isLast && i === row.length - 1) {
          wPx = Math.max(60, W - gapTotal - usedW);
        } else {
          wPx = Math.max(60, Math.min(W, Math.round(entry.ratio * h)));
          usedW += wPx;
        }
        boxes[entry.localIdx] = { w: wPx, h: hPx };
      });
      totalH += hPx + GAP;
      row = [];
      sumR = 0;
    };

    entries.forEach((e, localIdx) => {
      const ratio = e.ratio;
      row.push({ localIdx, ratio });
      sumR += ratio;
      const estW = sumR * TARGET_H + (row.length - 1) * GAP;
      if (estW >= W) {
        flush(false);
      }
    });
    flush(true);

    return { boxes, totalH: Math.max(240, totalH + 44) };
  }

  function applySectionLayout(sec, width) {
    if (!sec || !sec.rowsEl) return;
    const { boxes, totalH } = layoutRows(sec.items, width);
    sec.items.forEach((entry, i) => {
      const box = boxes[i];
      const rec = cardByFn.get(entry.item.filename);
      if (rec && rec.el && box) {
        rec.el.style.width = `${box.w}px`;
        rec.el.style.height = `${box.h}px`;
      }
    });
    if (sec.el) {
      sec.el.style.containIntrinsicHeight = `auto ${totalH}px`;
    }
  }

  function relayoutAll() {
    if (galleryMode === 'roam') return;
    const w = measureWidth();
    if (!w || !sections.length) return;
    lastWidth = w;
    for (const sec of sections) applySectionLayout(sec, w);
  }

  /* ---------------- 工具条（#galleryToolsRoot） ---------------- */
  function renderToolbar() {
    const root = $('galleryToolsRoot');
    if (!root) return;
    root.innerHTML = `
      <div class="fx-gtools">
        <div class="fx-search">
          ${ST.ic('search')}
          <input class="input fx-search__in" id="gallerySearch" type="search" autocomplete="off" spellcheck="false"
            value="${esc((ST.galleryFilter && ST.galleryFilter.q) || '')}" placeholder="搜索提示词或文件名…" />
        </div>
        <button class="chip${ST.galleryFilter && ST.galleryFilter.favOnly ? ' chip--on' : ''}" type="button" id="btnGalleryFavOnly" title="仅显示收藏作品">
          ${ST.ic('star')}<span>仅看收藏</span><span class="mono" id="galleryFavCount">0</span>
        </button>
        <span class="fx-sep"></span>
        <span class="fx-sel-count mono" id="gallerySelectedCount">已选 0</span>
        <button class="btn btn--ghost btn--sm" type="button" id="btnGallerySelectAll" title="选中当前筛选结果中的全部图片">全选当前</button>
        <button class="btn btn--ghost btn--sm" type="button" id="btnGalleryRangeFill" title="补选已选中最早与最晚之间的全部（也支持 Shift+点击勾选框连选）">区间填充</button>
        <button class="btn btn--ghost btn--sm" type="button" id="btnGalleryUnselect">取消选择</button>
        <span class="fx-sep"></span>
        <button class="btn btn--sm" type="button" id="btnGalleryZipSelected" title="打包下载选中图片为 ZIP">${ST.ic('down')}下载选中</button>
        <button class="btn btn--danger btn--sm" type="button" id="btnGalleryDelete" title="删除选中的未收藏图片（收藏自动跳过）">${ST.ic('trash')}删除选中</button>
        <button class="btn btn--ghost btn--sm btn--icon" type="button" id="btnGalleryMore" title="更多：刷新 / 全部打包 / 打开文件夹 / 清空图库">${ST.ic('more')}</button>
      </div>
    `;

    let searchTimer = 0;
    const searchEl = $('gallerySearch');
    searchEl.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ST.setGalleryFilter({ q: searchEl.value });
      }, 150);
    });

    $('btnGalleryFavOnly').onclick = () => {
      const cur = Boolean(ST.galleryFilter && ST.galleryFilter.favOnly);
      ST.setGalleryFilter({ favOnly: !cur });
    };

    $('btnGallerySelectAll').onclick = () => {
      const list = ST.filteredGallery();
      if (!list.length) return;
      const merged = new Set(ST.selection);
      list.forEach((it) => merged.add(it.filename));
      ST.setSelection([...merged]);
    };

    $('btnGalleryRangeFill').onclick = () => {
      const list = ST.filteredGallery();
      let first = -1;
      let last = -1;
      list.forEach((it, i) => {
        if (ST.selection.has(it.filename)) {
          if (first === -1) first = i;
          last = i;
        }
      });
      if (first === -1 || first === last) {
        C.toast('请先勾选区间的最早和最晚两张图，再点「区间填充」（也可按住 Shift 点击勾选框连选）');
        return;
      }
      const merged = new Set(ST.selection);
      for (let i = first; i <= last; i += 1) merged.add(list[i].filename);
      lastCheckedIdx = last;
      lastCheckedFn = list[last].filename;
      ST.setSelection([...merged]);
      C.toast(`已选中区间内共 ${last - first + 1} 张图片`);
    };

    $('btnGalleryUnselect').onclick = () => {
      lastCheckedIdx = -1;
      lastCheckedFn = null;
      ST.setSelection([]);
    };

    $('btnGalleryZipSelected').onclick = () => runZip([...ST.selection]);
    $('btnGalleryDelete').onclick = deleteSelected;

    const moreBtn = $('btnGalleryMore');
    moreBtn.onclick = () => {
      ST.openPop(moreBtn, `
        <button class="pop__item" type="button" id="btnGalleryRefresh" data-v="refresh">${ST.ic('retry')}刷新图库</button>
        <button class="pop__item" type="button" id="btnGalleryZipAll" data-v="zip-all">${ST.ic('down')}全部打包 (ZIP)</button>
        <button class="pop__item" type="button" id="btnGalleryOpenFolder" data-v="folder">${ST.ic('folder')}打开本地文件夹</button>
        <div class="pop__sep"></div>
        <button class="pop__item" type="button" id="btnGalleryClearAll" data-v="clear" style="color:var(--danger)">${ST.ic('trash')}清空图库…</button>
      `, {
        align: 'right',
        onPick: (val) => {
          if (val === 'refresh') {
            C.loadGallery().then(() => C.toast('图库已刷新')).catch((e) => C.toast(`刷新失败：${e.message}`, 'error'));
          } else if (val === 'zip-all') {
            runZip(ST.filteredGallery().map((g) => g.filename));
          } else if (val === 'folder') {
            C.openOutputsFolder()
              .then((r) => C.toast(r && r.path ? `已打开目录：${r.path}` : '已打开本地输出目录'))
              .catch((e) => C.toast(`打开目录失败：${e.message}`, 'error'));
          } else if (val === 'clear') {
            openClearGalleryModal();
          }
        },
      });
    };

    syncToolbarState();
  }

  function syncToolbarState() {
    const selCount = ST.selection ? ST.selection.size : 0;
    const cntEl = $('gallerySelectedCount');
    if (cntEl) cntEl.textContent = `已选 ${selCount}`;

    const favEl = $('galleryFavCount');
    if (favEl) favEl.textContent = String(C.favCount());

    const favBtn = $('btnGalleryFavOnly');
    if (favBtn) favBtn.classList.toggle('chip--on', Boolean(ST.galleryFilter && ST.galleryFilter.favOnly));

    const searchEl = $('gallerySearch');
    const qVal = (ST.galleryFilter && ST.galleryFilter.q) || '';
    if (searchEl && document.activeElement !== searchEl && searchEl.value !== qVal) {
      searchEl.value = qVal;
    }

    const noSel = selCount === 0;
    const setDis = (id, dis) => { const b = $(id); if (b) b.disabled = dis; };
    setDis('btnGalleryRangeFill', noSel);
    setDis('btnGalleryUnselect', noSel);
    setDis('btnGalleryZipSelected', noSel || zipBusy);
    setDis('btnGalleryDelete', noSel);
  }

  async function runZip(filenames) {
    const list = (filenames || []).filter(Boolean);
    if (!list.length) {
      C.toast('没有可打包的图片', 'error');
      return;
    }
    if (zipBusy) return;
    zipBusy = true;
    const btn = $('btnGalleryZipSelected');
    const prevHTML = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = '打包中…'; }
    C.toast(`正在打包 ${list.length} 张图片，请稍候…`);
    try {
      await C.prepareZip(list);
    } catch (err) {
      C.toast(`打包失败：${err.message || err}`, 'error');
    } finally {
      zipBusy = false;
      if (btn && btn.isConnected) {
        btn.innerHTML = prevHTML;
      }
      syncToolbarState();
    }
  }

  async function deleteSelected() {
    const fns = [...ST.selection];
    if (!fns.length) return;
    const plan = C.planClearGallery(fns);
    const delN = plan.deletable.length;
    const protN = plan.protectedItems.length;

    const ok = await ST.confirm({
      title: '删除选中的图片？',
      body: `<p class="t2" style="margin:0">将删除 <b>${delN}</b> 张 · 其中 <b>${protN}</b> 张收藏会被保护跳过。</p>${
        !C.LIVE ? '<p class="t3" style="margin:8px 0 0;font-size:12px">演示模式：不会真正删除本地文件。</p>' : ''
      }`,
      ok: C.LIVE ? `删除 ${delN} 张` : '删除（演示，不会真删）',
      danger: true,
    });
    if (!ok) return;
    try {
      await C.deleteGalleryFiles(fns);
      ST.setSelection([]);
      lastCheckedIdx = -1;
      lastCheckedFn = null;
    } catch (err) {
      C.toast(`删除失败：${err.message || err}`, 'error');
    }
  }

  /* ---------------- 清空图库保护弹窗 ---------------- */
  function openClearGalleryModal() {
    const { deletable, protectedItems } = C.planClearGallery();
    const previewFavs = protectedItems.slice(0, 24);
    const extraFavs = Math.max(0, protectedItems.length - previewFavs.length);
    const btnLabel = C.LIVE ? '确认清空' : '确认清空（演示，不会真删）';

    const stripHTML = protectedItems.length
      ? `<div class="fx-fav-strip-wrap">
          <div class="fx-fav-strip-label">以下收藏作品将被完整保留（共 ${protectedItems.length} 张）：</div>
          <div class="fx-fav-strip" id="fxClearFavStrip">
            ${previewFavs.map((it) => {
              const w = Math.round(64 * clamp(safeRatio(it), 0.45, 2));
              return `<div class="fx-fav-strip__item" style="width:${w}px" title="${esc(it.filename)}"><img data-fav-src="${esc(it.url)}" alt="" /></div>`;
            }).join('')}
            ${extraFavs > 0 ? `<div class="fx-fav-strip__more">+${extraFavs}</div>` : ''}
          </div>
        </div>`
      : `<p class="t3" style="margin:0 0 14px;font-size:12px">当前没有收藏作品；如需保留重要图片，请先为它们点亮星标。</p>`;

    const modal = ST.openModal(`
      <div class="modal__head">
        <h2>清空图库</h2>
        <span class="grow"></span>
        <button class="icon-btn" type="button" data-close title="关闭 Esc">${ST.ic('x')}</button>
      </div>
      <div class="modal__body">
        <div class="fx-clear-stats">
          <div class="fx-clear-stat">
            <span class="fx-clear-stat__label">将删除未收藏作品</span>
            <div class="fx-clear-stat__val">
              <span class="num fx-clear-num fx-clear-num--danger">${deletable.length}</span>
              <span class="t2">张</span>
            </div>
          </div>
          <div class="fx-clear-stat">
            <span class="fx-clear-stat__label">受保护保留收藏</span>
            <div class="fx-clear-stat__val">
              <span class="num fx-clear-num fx-clear-num--ok">${protectedItems.length}</span>
              <span class="t2">张</span>
            </div>
          </div>
        </div>
        ${stripHTML}
        <div class="field">
          <label for="clearConfirmInput">${
            deletable.length > 0
              ? '请输入「清空」两字以解锁删除按钮'
              : '没有可删除的未收藏作品'
          }</label>
          <input class="input" id="clearConfirmInput" type="text" autocomplete="off" spellcheck="false"
            placeholder="输入：清空" ${deletable.length === 0 ? 'disabled' : ''} />
        </div>
      </div>
      <div class="modal__foot">
        <button class="btn btn--ghost" type="button" data-close>取消</button>
        <button class="btn btn--danger" type="button" id="btnConfirmClearGallery" disabled>${esc(btnLabel)}</button>
      </div>
    `, { wide: true });

    // 收藏缩略图走外壳缩略图管线
    modal.querySelectorAll('img[data-fav-src]').forEach((img) => {
      const url = img.dataset.favSrc;
      if (!ST.setThumbImg(img, url)) {
        ST.thumb(url, 2).then((u) => {
          if (!img.isConnected) return;
          img.onload = () => img.classList.add('on');
          img.src = u;
        }).catch(() => {});
      }
    });

    const inputEl = $('clearConfirmInput');
    const confirmBtn = $('btnConfirmClearGallery');
    if (inputEl && deletable.length > 0) {
      setTimeout(() => { if (inputEl.isConnected) inputEl.focus(); }, 30);
      inputEl.addEventListener('input', () => {
        confirmBtn.disabled = inputEl.value.trim() !== '清空';
      });
    }

    confirmBtn.onclick = async () => {
      if (confirmBtn.disabled) return;
      confirmBtn.disabled = true;
      confirmBtn.textContent = '清空中…';
      try {
        await C.executeClearGallery();
        ST.setSelection([]);
        lastCheckedIdx = -1;
        lastCheckedFn = null;
        ST.closeModal();
      } catch (err) {
        C.toast(`清空失败：${err.message || err}`, 'error');
        if (confirmBtn.isConnected) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = btnLabel;
        }
      }
    };
  }

  /* ---------------- 网格渲染（#galleryGridRoot） ---------------- */
  function renderGrid() {
    const root = $('galleryGridRoot');
    if (!root) return;
    if (galleryMode === 'roam') {
      gridDirty = true;
      return;
    }
    gridDirty = false;

    if (io) io.disconnect();
    cardByFn.clear();
    sections = [];
    dirtySecSet.clear();

    const items = ST.filteredGallery();
    currentItems = items;
    syncToolbarState();

    if (!items.length) {
      const hasAny = C.state.gallery.length > 0;
      const q = (ST.galleryFilter && ST.galleryFilter.q || '').trim();
      const favOnly = Boolean(ST.galleryFilter && ST.galleryFilter.favOnly);
      let icon = 'image';
      let title = '图库还是空的';
      let sub = '在舞台生成作品后，它们会自动收录到这里';
      if (hasAny && favOnly && !q) {
        icon = 'star';
        title = '还没有收藏作品';
        sub = '在舞台按 F 或点击卡片右上角星标即可收藏，清空图库时会自动保护';
      } else if (hasAny && q) {
        icon = 'search';
        title = '没有找到匹配的作品';
        sub = `没有提示词或文件名包含「${q}」的图片，换个关键词试试`;
      } else if (hasAny && favOnly && q) {
        icon = 'search';
        title = '收藏中没有匹配的作品';
        sub = '取消「仅看收藏」或清空搜索词查看更多';
      }
      root.innerHTML = `<div class="empty" style="min-height:46vh">${ST.ic(icon)}<b>${esc(title)}</b><small>${esc(sub)}</small></div>`;
      return;
    }

    // 按日期分节
    const bucketMap = new Map();
    const bucketOrder = [];
    items.forEach((item, idx) => {
      const label = C.dayBucket(item.created_at);
      if (!bucketMap.has(label)) {
        const arr = [];
        bucketMap.set(label, arr);
        bucketOrder.push({ label, items: arr });
      }
      bucketMap.get(label).push({ item, idx, ratio: safeRatio(item) });
    });

    const width = measureWidth();
    lastWidth = width;

    const parts = ['<div class="fx-ggrid">'];
    bucketOrder.forEach((sec, secIdx) => {
      const { boxes, totalH } = layoutRows(sec.items, width);
      parts.push(`<section class="fx-gsec" data-sec="${secIdx}" style="contain-intrinsic-height:auto ${totalH}px">`);
      parts.push(`<div class="fx-gsec__head"><span class="fx-gsec__title">${esc(sec.label)}</span><span class="fx-gsec__cnt">${sec.items.length} 张</span></div>`);
      parts.push('<div class="fx-grows">');
      sec.items.forEach((entry, i) => {
        const it = entry.item;
        const box = boxes[i];
        const isSel = ST.selection.has(it.filename);
        const isFav = Boolean(it.favorite);
        const tip = C.firstLine(it.prompt, 70) || it.filename;
        parts.push(
          `<div class="fx-gcard${isSel ? ' is-sel' : ''}" data-fn="${esc(it.filename)}" data-idx="${entry.idx}" style="width:${box.w}px;height:${box.h}px" title="${esc(tip)}">` +
            `<img class="fx-gcard__img" loading="lazy" decoding="async" alt="" draggable="false" />` +
            `<button class="fx-gcard__chk" type="button" data-act="chk" aria-label="勾选" title="勾选/取消（支持 Shift 连选）">${ST.ic('apply')}</button>` +
            `<button class="fx-gcard__fav${isFav ? ' is-fav' : ''}" type="button" data-act="fav" aria-label="${isFav ? '取消收藏' : '收藏'}" title="${isFav ? '取消收藏' : '收藏'}">${ST.ic('star')}</button>` +
            `${it.mode === 'edit' ? '<span class="fx-gcard__tag">续改</span>' : ''}` +
          `</div>`
        );
      });
      parts.push('</div></section>');
    });
    parts.push('</div>');
    root.innerHTML = parts.join('');

    io = ST.lazyIO($('galleryBody'), '800px 0px');

    const secEls = root.querySelectorAll('.fx-gsec');
    bucketOrder.forEach((sec, secIdx) => {
      const secEl = secEls[secIdx];
      const rowsEl = secEl ? secEl.querySelector('.fx-grows') : null;
      sections.push({ label: sec.label, items: sec.items, el: secEl, rowsEl });
    });

    root.querySelectorAll('.fx-gcard').forEach((card) => {
      const fn = card.dataset.fn;
      const idx = Number(card.dataset.idx);
      const secEl = card.closest('.fx-gsec');
      const secIdx = secEl ? Number(secEl.dataset.sec) : 0;
      const item = items[idx];
      if (!item) return;
      cardByFn.set(fn, { el: card, secIdx, item, ratio: safeRatio(item) });
      const img = card.firstElementChild;
      if (!ST.setThumbImg(img, item.url)) {
        io.observe(img);
      }
    });
  }

  /* ---------------- 卡片事件委托 ---------------- */
  function bindGridEvents() {
    const root = $('galleryGridRoot');
    if (!root) return;

    root.addEventListener('click', (e) => {
      const card = e.target.closest('.fx-gcard');
      if (!card) return;
      const fn = card.dataset.fn;
      const idx = Number(card.dataset.idx);
      const actBtn = e.target.closest('[data-act]');

      if (actBtn && actBtn.dataset.act === 'fav') {
        e.stopPropagation();
        C.toggleFavorite(fn);
        return;
      }

      if ((actBtn && actBtn.dataset.act === 'chk') || e.ctrlKey || e.metaKey) {
        e.stopPropagation();
        const willSelect = !ST.selection.has(fn);

        // Shift + 单击勾选框 = 从上次点选位置到当前连续选中/取消
        let anchorIdx = lastCheckedIdx;
        if (lastCheckedFn && (anchorIdx < 0 || !currentItems[anchorIdx] || currentItems[anchorIdx].filename !== lastCheckedFn)) {
          anchorIdx = currentItems.findIndex((x) => x.filename === lastCheckedFn);
        }

        if (e.shiftKey && anchorIdx >= 0 && anchorIdx < currentItems.length) {
          const start = Math.min(anchorIdx, idx);
          const end = Math.max(anchorIdx, idx);
          const next = new Set(ST.selection);
          for (let i = start; i <= end; i += 1) {
            if (willSelect) next.add(currentItems[i].filename);
            else next.delete(currentItems[i].filename);
          }
          lastCheckedIdx = idx;
          lastCheckedFn = fn;
          ST.setSelection([...next]);
          C.toast(willSelect ? `已区间选中 ${end - start + 1} 张` : `已区间取消 ${end - start + 1} 张`);
        } else {
          lastCheckedIdx = idx;
          lastCheckedFn = fn;
          ST.toggleSelect(fn, willSelect);
        }
        return;
      }

      // 普通单击卡片：上舞台
      ST.showStage(fn);
    });

    root.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-act]')) return;
      const card = e.target.closest('.fx-gcard');
      if (!card) return;
      const fn = card.dataset.fn;
      ST.showStage(fn);
      if (typeof ST.exhibit === 'function') {
        ST.exhibit(true);
      }
    });

    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(() => {
        if (currentView !== 'gallery' || galleryMode === 'roam') return;
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = 0;
          const w = measureWidth();
          if (Math.abs(w - lastWidth) >= 4) {
            relayoutAll();
          }
        });
      });
      resizeObs.observe(root);
    }
  }

  /* ---------------- 增量更新事件订阅 ---------------- */
  C.on('gallery', () => {
    // 清除选择集中已不存在的文件名
    if (ST.selection && ST.selection.size) {
      const alive = new Set(C.state.gallery.map((g) => g.filename));
      const kept = [...ST.selection].filter((fn) => alive.has(fn));
      if (kept.length !== ST.selection.size) ST.setSelection(kept);
    }
    renderGrid();
  });

  C.on('favorite', ({ filename, favorite }) => {
    syncToolbarState();
    if (ST.galleryFilter && ST.galleryFilter.favOnly) {
      renderGrid();
      return;
    }
    const rec = cardByFn.get(filename);
    if (rec && rec.el) {
      const btn = rec.el.querySelector('.fx-gcard__fav');
      if (btn) {
        btn.classList.toggle('is-fav', Boolean(favorite));
        btn.title = favorite ? '取消收藏' : '收藏';
        btn.setAttribute('aria-label', favorite ? '取消收藏' : '收藏');
      }
    }
  });

  C.on('selection', ({ changed } = {}) => {
    syncToolbarState();
    if (Array.isArray(changed) && changed.length) {
      changed.forEach((fn) => {
        const rec = cardByFn.get(fn);
        if (rec && rec.el) rec.el.classList.toggle('is-sel', ST.selection.has(fn));
      });
    } else {
      cardByFn.forEach((rec, fn) => {
        if (rec.el) rec.el.classList.toggle('is-sel', ST.selection.has(fn));
      });
    }
  });

  C.on('gallery-filter', () => {
    lastCheckedIdx = -1;
    lastCheckedFn = null;
    syncToolbarState();
    renderGrid();
  });

  C.on('gallery-mode', ({ mode } = {}) => {
    galleryMode = mode === 'roam' ? 'roam' : 'grid';
    if (galleryMode === 'grid') {
      if (gridDirty) renderGrid();
      else requestAnimationFrame(relayoutAll);
    }
  });

  C.on('view', ({ view } = {}) => {
    currentView = view || 'stage';
    if (currentView === 'gallery' && galleryMode === 'grid') {
      if (gridDirty) renderGrid();
      else {
        requestAnimationFrame(() => {
          const w = measureWidth();
          if (Math.abs(w - lastWidth) >= 4) relayoutAll();
        });
      }
    }
  });

  // 缩略图解码后若真实宽高比与估计值差 > 3%，批量合并只重排脏节
  C.on('ratio', ({ filename, ratio } = {}) => {
    if (!filename || !ratio || galleryMode === 'roam') return;
    const rec = cardByFn.get(filename);
    if (!rec) return;
    const nextR = clamp(ratio, 0.4, 2.3);
    if (Math.abs(nextR - rec.ratio) / Math.max(0.1, rec.ratio) <= 0.03) return;
    rec.ratio = nextR;
    const sec = sections[rec.secIdx];
    if (sec) {
      const target = sec.items.find((x) => x.item.filename === filename);
      if (target) target.ratio = nextR;
      dirtySecSet.add(rec.secIdx);
    }
    if (!ratioTimer) {
      ratioTimer = setTimeout(() => {
        ratioTimer = 0;
        requestAnimationFrame(() => {
          const w = measureWidth();
          if (!w) return;
          lastWidth = w;
          dirtySecSet.forEach((secIdx) => applySectionLayout(sections[secIdx], w));
          dirtySecSet.clear();
        });
      }, 160);
    }
  });

  /* ---------------- 首次挂载 ---------------- */
  C.on('ready', () => {
    const gridRoot = $('galleryGridRoot');
    if (gridRoot && gridRoot.querySelector('.mount-ph')) gridRoot.innerHTML = '';
    renderToolbar();
    bindGridEvents();
    renderGrid();
  });
})();
