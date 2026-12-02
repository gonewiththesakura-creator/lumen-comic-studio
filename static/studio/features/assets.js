/* ==========================================================================
   Lumen Studio · 资产库与资产速配 features/assets.js
   挂载点：#assetsRoot（全宽资产库） + #quickAssetsRoot（创作台资产速配）
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  const ST = window.STUDIO;
  if (!C || !ST) return;

  const $ = (id) => document.getElementById(id);
  const esc = C.esc;

  const LIB_ORDER = ['costume', 'costume-anime', 'portrait', 'pose', 'depth', 'anime'];
  const SHORT_LABELS = {
    costume: '写实',
    'costume-anime': '动漫',
    portrait: '脸型',
    pose: '姿势',
    depth: '深度',
    anime: '人设',
  };
  const ANGLES = C.ANGLES || [
    { key: '正面', suffix: 'front', short: '正' },
    { key: '斜侧', suffix: 'diag', short: '斜' },
    { key: '侧面', suffix: 'side', short: '侧' },
    { key: '俯视', suffix: 'high', short: '俯' },
    { key: '仰视', suffix: 'low', short: '仰' },
  ];
  const isGroupedLib = (lib) => lib === 'pose' || lib === 'depth';

  function toAssetUrl(val) {
    const s = String(val || '').trim();
    if (!s) return '';
    if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('/')) return s;
    return `/api/asset-file/${s.replace(/^[/\\]+/, '').replace(/\\/g, '/')}`;
  }

  /* ---------------- 共享摘要与分组索引缓存 ---------------- */
  let summary = null;
  let summaryPromise = null;
  const groupedCache = {}; // lib -> Group[]

  async function ensureSummary(force = false) {
    if (force) {
      summary = null;
      summaryPromise = null;
      Object.keys(groupedCache).forEach((k) => delete groupedCache[k]);
    }
    if (summary) return summary;
    if (!summaryPromise) {
      summaryPromise = C.assetSummary()
        .then((res) => {
          summary = res || { available: false, libraries: [] };
          return summary;
        })
        .catch(() => {
          summary = { available: false, libraries: [] };
          return summary;
        });
    }
    return summaryPromise;
  }

  /** 读取姿势/深度全量分组索引（支持「体系」筛选与完整 5 视角），失败回退到 C.queryAssets */
  async function loadGroupedIndex(lib) {
    if (groupedCache[lib]) return groupedCache[lib];
    const rawList = await C.api(`/api/asset-file/${encodeURIComponent(lib)}/data/${encodeURIComponent(lib)}-zh.json`);
    if (!Array.isArray(rawList)) throw new Error('索引格式无效');
    const byGroup = new Map();
    rawList.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      const gid = String(row['组ID'] || row.id || '');
      if (!gid) return;
      const angle = String(row['角度'] || '正面');
      if (!byGroup.has(gid)) {
        const sysName = String(row['体系'] || '');
        const cat = String(row['分类'] || '其他');
        const name = String(row['姿势名称'] || gid);
        const code = String(row['姿势编号'] || '');
        byGroup.set(gid, {
          isGroup: true,
          id: gid,
          groupId: gid,
          lib,
          system: sysName,
          category: cat,
          title: name,
          code,
          subtitle: [cat, code, sysName].filter(Boolean).join(' · '),
          tags: [name, cat, sysName, code].filter(Boolean).join(', '),
          views: {},
          search_blob: '',
        });
      }
      const grp = byGroup.get(gid);
      const thumb = toAssetUrl(row['缩略图'] || row.thumb || '');
      const full = toAssetUrl(row['原图'] || row['预览图'] || row.full || thumb);
      grp.views[angle] = {
        id: String(row.id || gid),
        angle,
        thumb_url: thumb,
        full_url: full,
      };
      grp.search_blob = `${grp.search_blob} ${row['检索'] || ''} ${gid} ${grp.title} ${grp.category} ${grp.system} ${grp.code}`.toLowerCase();
    });
    const list = Array.from(byGroup.values());
    groupedCache[lib] = list;
    return list;
  }

  function resolveGroupView(group, cardAngles, globalAngle) {
    const wanted = (cardAngles && cardAngles[group.groupId]) || globalAngle || '正面';
    if (group.views && group.views[wanted]) return { angle: wanted, view: group.views[wanted] };
    for (const a of ANGLES) {
      if (group.views && group.views[a.key]) return { angle: a.key, view: group.views[a.key] };
    }
    const keys = Object.keys(group.views || {});
    const k = keys[0] || '正面';
    return { angle: k, view: (group.views && group.views[k]) || { id: group.groupId, thumb_url: '', full_url: '' } };
  }

  function toAssetSnapshot(item, cardAngles, globalAngle) {
    if (item && item.isGroup) {
      const { angle, view } = resolveGroupView(item, cardAngles, globalAngle);
      return {
        id: view.id || item.groupId,
        lib: item.lib,
        category: item.category,
        title: `${item.title} (${angle})`,
        subtitle: [item.code, angle, item.system].filter(Boolean).join(' · '),
        tags: [item.tags || item.title, angle].filter(Boolean).join(', '),
        thumb_url: view.thumb_url || view.full_url || '',
        full_url: view.full_url || view.thumb_url || '',
      };
    }
    return item;
  }

  function normalizeFallbackGroups(groups, lib) {
    return (groups || []).map((g) => ({
      isGroup: true,
      id: g.groupId,
      groupId: g.groupId,
      lib: g.lib || lib,
      system: '',
      category: g.category || '',
      title: g.title || g.groupId,
      code: g.code || '',
      subtitle: g.subtitle || '',
      tags: [g.title, g.category, g.code].filter(Boolean).join(', '),
      views: g.views || {},
      search_blob: `${g.title || ''} ${g.category || ''} ${g.subtitle || ''}`.toLowerCase(),
    }));
  }

  function getLibraryList() {
    const map = new Map();
    ((summary && summary.libraries) || []).forEach((l) => map.set(l.key, l));
    const ordered = [];
    LIB_ORDER.forEach((key) => {
      const meta = (C.LIB_META && C.LIB_META[key]) || {};
      const srv = map.get(key);
      ordered.push({
        key,
        label: (srv && srv.label) || meta.label || key,
        count: srv ? Number(srv.count || 0) : 0,
        pose: Boolean(meta.pose),
      });
      map.delete(key);
    });
    map.forEach((srv) => {
      const meta = (C.LIB_META && C.LIB_META[srv.key]) || {};
      ordered.push({
        key: srv.key,
        label: srv.label || meta.label || srv.key,
        count: Number(srv.count || 0),
        pose: Boolean(meta.pose),
      });
    });
    return ordered;
  }

  function skeletonsHTML(count = 18) {
    return Array.from({ length: count }, () =>
      '<div class="fx-skel"><div class="fx-skel__img"></div><div class="fx-skel__line"></div><div class="fx-skel__line fx-skel__line--sm"></div></div>'
    ).join('');
  }

  /* ==========================================================================
     全宽资产库（#assetsRoot）
     ========================================================================== */
  const full = {
    mounted: false,
    loaded: false,
    loading: false,
    error: '',
    lib: 'costume',
    sys: '',
    cat: '',
    q: '',
    page: 1,
    totalPages: 1,
    total: 0,
    systems: [],
    categories: [],
    items: [],
    globalAngle: '正面',
    cardAngles: {},
    selected: new Map(), // `${lib}:${id}` -> snapshot
    reqSeq: 0,
  };

  function mountFullShell() {
    const root = $('assetsRoot');
    if (!root) return;
    full.mounted = true;
    root.innerHTML = `
      <div class="fx-assets">
        <div class="tabs fx-assets__tabs" id="assetLibsBar" role="tablist" aria-label="资产子库"></div>
        <div class="fx-afilters" id="fxAssetFilters">
          <select class="input fx-aselect" id="assetSysSelect" style="display:none" title="按体系筛选">
            <option value="">全部体系</option>
          </select>
          <div class="fx-acats" id="assetCatChips"></div>
          <div class="fx-search">
            ${ST.ic('search')}
            <input class="input fx-search__in" id="assetSearch" type="search" autocomplete="off" spellcheck="false"
              placeholder="搜索中文关键词、英文或编号…" />
          </div>
          <div class="angle-switch" id="assetGlobalAngles" style="display:none" title="统一切换本页所有姿势视角">
            ${ANGLES.map((a) => `<button type="button" class="${a.key === full.globalAngle ? 'is-on' : ''}" data-global-angle="${esc(a.key)}">${esc(a.short)}</button>`).join('')}
          </div>
        </div>
        <div class="grid-assets fx-agrid" id="assetGrid"></div>
        <div class="fx-pager" id="fxAssetPager" hidden>
          <button class="btn btn--ghost btn--sm" type="button" id="btnAssetPrev">${ST.ic('left')}上一页</button>
          <span class="mono t3" id="assetPageInfo">第 1 / 1 页</span>
          <button class="btn btn--ghost btn--sm" type="button" id="btnAssetNext">下一页${ST.ic('right')}</button>
        </div>
      </div>
      <div class="fx-abar" id="fxAssetActionBar" hidden>
        <span class="fx-abar__cnt" id="assetSelectedCount">已选 0</span>
        <span class="fx-sep"></span>
        <button class="btn btn--sm" type="button" id="btnAssetImportSelected">${ST.ic('plus')}设为参考</button>
        <button class="btn btn--primary btn--sm" type="button" id="btnAssetBatchEnqueue">${ST.ic('spark')}搭配底图批量入队</button>
        <button class="btn btn--ghost btn--sm" type="button" id="btnAssetUnselect">清除选择</button>
      </div>
    `;

    // 绑定顶部子库切换
    $('assetLibsBar').addEventListener('click', (e) => {
      const tab = e.target.closest('[data-lib]');
      if (!tab) return;
      const nextLib = tab.dataset.lib;
      if (full.lib === nextLib) return;
      full.lib = nextLib;
      full.sys = '';
      full.cat = '';
      full.page = 1;
      renderFullTabs();
      loadFullAssets();
    });

    // 体系下拉
    $('assetSysSelect').addEventListener('change', (e) => {
      full.sys = e.target.value;
      full.cat = '';
      full.page = 1;
      loadFullAssets();
    });

    // 分类 chip 条
    $('assetCatChips').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cat]');
      if (!chip) return;
      const nextCat = chip.dataset.cat;
      if (full.cat === nextCat) return;
      full.cat = nextCat;
      full.page = 1;
      loadFullAssets();
    });

    // 搜索防抖
    let searchT = 0;
    $('assetSearch').addEventListener('input', (e) => {
      full.q = e.target.value;
      full.page = 1;
      clearTimeout(searchT);
      searchT = setTimeout(() => loadFullAssets(), 220);
    });

    // 全局视角切换（重置单卡视角）
    $('assetGlobalAngles').addEventListener('click', (e) => {
      const b = e.target.closest('[data-global-angle]');
      if (!b) return;
      const ang = b.dataset.globalAngle;
      full.globalAngle = ang;
      full.cardAngles = {};
      $('assetGlobalAngles').querySelectorAll('[data-global-angle]').forEach((el) => {
        el.classList.toggle('is-on', el.dataset.globalAngle === ang);
      });
      renderFullGrid();
    });

    // 分页
    $('btnAssetPrev').onclick = () => {
      if (full.page > 1) { full.page -= 1; loadFullAssets(); scrollAssetsTop(); }
    };
    $('btnAssetNext').onclick = () => {
      if (full.page < full.totalPages) { full.page += 1; loadFullAssets(); scrollAssetsTop(); }
    };

    // 卡片委托点击
    $('assetGrid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-aidx]');
      if (!card) return;
      const item = full.items[Number(card.dataset.aidx)];
      if (!item) return;

      // 单卡视角切换
      const angBtn = e.target.closest('[data-angle]');
      if (angBtn && item.isGroup) {
        e.stopPropagation();
        const ang = angBtn.dataset.angle;
        if (!item.views[ang]) return;
        full.cardAngles[item.groupId] = ang;
        const v = item.views[ang];
        const img = card.querySelector('img');
        if (img) img.src = v.thumb_url || v.full_url || '';
        card.querySelectorAll('[data-angle]').forEach((b) => b.classList.toggle('is-on', b.dataset.angle === ang));
        const key = `${item.lib}:${v.id || item.groupId}`;
        card.classList.toggle('is-on', full.selected.has(key));
        return;
      }

      // 复制词
      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        e.stopPropagation();
        const snap = toAssetSnapshot(item, full.cardAngles, full.globalAngle);
        const txt = String(snap.tags || snap.subtitle || snap.title || '').trim();
        if (txt) C.copy(txt);
        return;
      }

      // 单击卡片 = 切换勾选
      const snap = toAssetSnapshot(item, full.cardAngles, full.globalAngle);
      const key = `${snap.lib}:${snap.id}`;
      if (full.selected.has(key)) full.selected.delete(key);
      else full.selected.set(key, snap);
      card.classList.toggle('is-on', full.selected.has(key));
      syncFullActionBar();
    });

    // 底部浮动操作条
    $('btnAssetUnselect').onclick = () => {
      full.selected.clear();
      $('assetGrid').querySelectorAll('.fx-acard.is-on').forEach((el) => el.classList.remove('is-on'));
      syncFullActionBar();
    };

    $('btnAssetImportSelected').onclick = () => {
      const picked = Array.from(full.selected.values());
      if (!picked.length) return;
      picked.forEach((snap) => C.addAssetRef(snap));
      full.selected.clear();
      $('assetGrid').querySelectorAll('.fx-acard.is-on').forEach((el) => el.classList.remove('is-on'));
      syncFullActionBar();
      ST.go('stage');
      ST.focusComposer();
    };

    $('btnAssetBatchEnqueue').onclick = async () => {
      const picked = Array.from(full.selected.values());
      if (!picked.length) return;
      if (C.LIVE && !C.isConnected()) {
        C.toast('尚未配置网关，请先打开「连接与模型」', 'error');
        ST.openSettings();
        return;
      }
      const curPrompt = typeof ST.getPrompt === 'function' ? ST.getPrompt().trim() : '';
      const baseRefCount = (C.state.refs || []).length;
      const poseCount = picked.filter((it) => C.isPoseAsset(it)).length;
      const ok = await ST.confirm({
        title: '搭配底图批量入队',
        body: `<p class="t2" style="margin:0">将入队 <b>${picked.length}</b> 个任务，每个 = 当前参考图（${baseRefCount} 张）+ 该资产 + ${
          curPrompt ? '当前提示词' : '默认穿搭融合提示词'
        }；${poseCount > 0 ? `其中 <b>${poseCount}</b> 个姿势资产将自动锁定「${esc(C.POSE_PREFIX)}」前缀。` : '姿势资产自动锁前缀。'}</p>`,
        ok: `批量入队 ${picked.length} 个`,
      });
      if (!ok) return;
      const jobs = C.enqueueAssetBatch(picked, curPrompt);
      if (jobs && jobs.length) {
        full.selected.clear();
        $('assetGrid').querySelectorAll('.fx-acard.is-on').forEach((el) => el.classList.remove('is-on'));
        syncFullActionBar();
        ST.go('stage');
      }
    };
  }

  function scrollAssetsTop() {
    const body = document.querySelector('#viewAssets .wide__body');
    if (body) body.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function syncFullActionBar() {
    const bar = $('fxAssetActionBar');
    const cnt = $('assetSelectedCount');
    if (!bar || !cnt) return;
    const n = full.selected.size;
    cnt.textContent = `已选 ${n}`;
    bar.hidden = n === 0;
    syncLibBubbles();
  }

  /** 子库标签上的「已选」数字气泡：首次出现时弹出，数字变化时轻跳一下；quiet = 重绘标签时原样还原，不再弹 */
  function syncLibBubbles(quiet) {
    const bar = $('assetLibsBar');
    if (!bar) return;
    const counts = new Map();
    for (const snap of full.selected.values()) counts.set(snap.lib, (counts.get(snap.lib) || 0) + 1);
    bar.querySelectorAll('.tab[data-lib]').forEach((tab) => {
      const host = tab.querySelector('.fx-tablab');
      if (!host) return;
      const n = counts.get(tab.dataset.lib) || 0;
      let bub = host.querySelector('.fx-selbub');
      tab.classList.toggle('has-sel', n > 0);
      if (!n) { if (bub) bub.remove(); return; }
      if (!bub) {
        bub = document.createElement('i');
        bub.className = `fx-selbub${quiet ? ' is-quiet' : ''}`;
        host.appendChild(bub);
      } else if (bub.dataset.n !== String(n)) {
        bub.classList.remove('is-quiet', 'is-bump');
        void bub.offsetWidth; // 重新触发动画
        bub.classList.add('is-bump');
      }
      bub.dataset.n = String(n);
      bub.textContent = n > 99 ? '99+' : String(n);
      bub.setAttribute('aria-label', `已选 ${n} 个`);
    });
  }

  function renderFullTabs() {
    const bar = $('assetLibsBar');
    if (!bar) return;
    const libs = getLibraryList();
    bar.innerHTML = libs.map((l) => {
      const on = l.key === full.lib;
      const grouped = groupedCache[l.key];
      const countText = grouped ? `${grouped.length}组` : String(l.count);
      return `<button type="button" class="tab${on ? ' is-on' : ''}" data-lib="${esc(l.key)}" role="tab" aria-selected="${on}">
        <span class="fx-tablab">${esc(l.label)}</span>
        <span class="badge">${esc(countText)}</span>
        ${l.pose ? '<span class="badge badge--accent">POSE</span>' : ''}
      </button>`;
    }).join('');
    syncLibBubbles(true);
  }

  function renderFullFilters() {
    const grouped = isGroupedLib(full.lib);
    const sysSel = $('assetSysSelect');
    const angleBar = $('assetGlobalAngles');
    if (sysSel) {
      const showSys = grouped && full.systems.length > 0;
      sysSel.style.display = showSys ? '' : 'none';
      if (showSys) {
        sysSel.innerHTML = '<option value="">全部体系</option>' +
          full.systems.map((s) => `<option value="${esc(s)}"${s === full.sys ? ' selected' : ''}>${esc(s)}</option>`).join('');
      }
    }
    if (angleBar) {
      angleBar.style.display = grouped ? '' : 'none';
    }
    const catsEl = $('assetCatChips');
    if (catsEl) {
      const chips = [`<button type="button" class="chip${!full.cat ? ' chip--on' : ''}" data-cat="">全部</button>`];
      full.categories.forEach((c) => {
        chips.push(`<button type="button" class="chip${c === full.cat ? ' chip--on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`);
      });
      catsEl.innerHTML = chips.join('');
    }
  }

  function renderFullGrid() {
    const grid = $('assetGrid');
    const pager = $('fxAssetPager');
    if (!grid) return;

    if (full.loading) {
      grid.innerHTML = skeletonsHTML(18);
      if (pager) pager.hidden = true;
      return;
    }

    if (summary && !summary.available) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;min-height:42vh">
        ${ST.ic('folder')}
        <b>未检测到本地资产仓库</b>
        <small>请在「连接与模型」设置中检查本地资产仓库目录路径（如 sample_assets 或自定义资产目录）</small>
        <button class="btn btn--primary btn--sm" type="button" id="btnAssetOpenSettings" style="margin-top:8px">${ST.ic('settings')}打开设置</button>
      </div>`;
      if (pager) pager.hidden = true;
      const sb = $('btnAssetOpenSettings');
      if (sb) sb.onclick = () => ST.openSettings();
      return;
    }

    if (full.error) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;min-height:42vh">
        ${ST.ic('x')}
        <b>资产加载失败</b>
        <small>${esc(full.error)}</small>
        <button class="btn btn--sm" type="button" id="btnAssetRetry" style="margin-top:8px">${ST.ic('retry')}重试</button>
      </div>`;
      if (pager) pager.hidden = true;
      const rb = $('btnAssetRetry');
      if (rb) rb.onclick = () => loadFullAssets(true);
      return;
    }

    if (!full.items.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;min-height:42vh">
        ${ST.ic('search')}
        <b>当前筛选条件下暂无匹配资产</b>
        <small>试试切换其他分类或清空搜索关键词</small>
      </div>`;
      if (pager) pager.hidden = true;
      return;
    }

    const grouped = isGroupedLib(full.lib);
    grid.innerHTML = full.items.map((item, idx) => {
      if (item.isGroup) {
        const cur = resolveGroupView(item, full.cardAngles, full.globalAngle);
        const key = `${item.lib}:${cur.view.id || item.groupId}`;
        const on = full.selected.has(key);
        const sub = [item.category, item.code, item.system].filter(Boolean).join(' · ');
        const angleBtns = ANGLES.map((a) => {
          const exists = Boolean(item.views[a.key]);
          const active = cur.angle === a.key;
          return `<button type="button" class="${active ? 'is-on' : ''}" data-angle="${esc(a.key)}" ${exists ? '' : 'disabled'}>${esc(a.short)}</button>`;
        }).join('');
        return `<div class="card-asset fx-acard${on ? ' is-on' : ''}" data-aidx="${idx}" title="${esc(item.title)}">
          <div class="fx-acard__pic">
            <img class="card-asset__img" src="${esc(cur.view.thumb_url || cur.view.full_url || '')}" loading="lazy" decoding="async" alt="" />
            <span class="fx-acard__chk">${ST.ic('apply')}</span>
            <button type="button" class="fx-acard__copy" data-copy title="复制资产标签词">${ST.ic('copy')}</button>
          </div>
          <div class="fx-acard__meta">
            <div class="card-asset__title">${esc(item.title)}</div>
            <div class="card-asset__sub">${esc(sub)}</div>
          </div>
          <div class="angle-switch fx-acard__angles">${angleBtns}</div>
        </div>`;
      }

      const key = `${item.lib}:${item.id}`;
      const on = full.selected.has(key);
      const sub = [item.category, item.subtitle].filter(Boolean).join(' · ');
      return `<div class="card-asset fx-acard${on ? ' is-on' : ''}" data-aidx="${idx}" title="${esc(item.subtitle || item.title)}">
        <div class="fx-acard__pic">
          <img class="card-asset__img" src="${esc(item.thumb_url || item.full_url || '')}" loading="lazy" decoding="async" alt="" />
          <span class="fx-acard__chk">${ST.ic('apply')}</span>
          <button type="button" class="fx-acard__copy" data-copy title="复制资产标签词">${ST.ic('copy')}</button>
        </div>
        <div class="fx-acard__meta">
          <div class="card-asset__title">${esc(item.title)}</div>
          <div class="card-asset__sub">${esc(sub)}</div>
        </div>
      </div>`;
    }).join('');

    if (pager) {
      pager.hidden = false;
      $('assetPageInfo').textContent = `第 ${full.page} / ${full.totalPages} 页 · 共 ${full.total} ${grouped ? '组' : '条'}`;
      $('btnAssetPrev').disabled = full.page <= 1;
      $('btnAssetNext').disabled = full.page >= full.totalPages;
    }
    syncFullActionBar();
  }

  async function loadFullAssets(forceSummary = false) {
    if (!full.mounted) mountFullShell();
    const seq = ++full.reqSeq;
    full.loading = true;
    full.error = '';
    renderFullGrid();

    try {
      const sum = await ensureSummary(forceSummary);
      if (seq !== full.reqSeq) return;
      renderFullTabs();
      if (!sum.available) {
        full.loading = false;
        full.items = [];
        renderFullFilters();
        renderFullGrid();
        return;
      }

      if (isGroupedLib(full.lib)) {
        let groups = null;
        try {
          groups = await loadGroupedIndex(full.lib);
        } catch (_) {
          // 降级：直接走内核 queryAssets
          const data = await C.queryAssets({ lib: full.lib, cat: full.cat, q: full.q, page: full.page, page_size: 60 });
          if (seq !== full.reqSeq) return;
          full.systems = [];
          full.categories = data.categories || [];
          full.items = normalizeFallbackGroups(data.groups, full.lib);
          full.total = data.total || full.items.length;
          full.page = data.page || 1;
          full.totalPages = data.total_pages || 1;
          full.loading = false;
          full.loaded = true;
          renderFullTabs();
          renderFullFilters();
          renderFullGrid();
          return;
        }
        if (seq !== full.reqSeq) return;
        const systems = Array.from(new Set(groups.map((g) => g.system).filter(Boolean)));
        const sysFiltered = full.sys ? groups.filter((g) => g.system === full.sys) : groups;
        const categories = Array.from(new Set(sysFiltered.map((g) => g.category).filter(Boolean))).sort();
        let filtered = full.cat ? sysFiltered.filter((g) => g.category === full.cat) : sysFiltered;
        const qClean = full.q.trim().toLowerCase();
        if (qClean) {
          const terms = qClean.split(/\s+/).filter(Boolean);
          filtered = filtered.filter((g) => terms.every((t) => g.search_blob.includes(t)));
        }
        const pageSize = 48;
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.max(1, Math.min(full.page, totalPages));
        const start = (page - 1) * pageSize;

        full.systems = systems;
        full.categories = categories;
        full.total = total;
        full.totalPages = totalPages;
        full.page = page;
        full.items = filtered.slice(start, start + pageSize);
        full.loading = false;
        full.loaded = true;
        renderFullTabs();
        renderFullFilters();
        renderFullGrid();
        return;
      }

      const data = await C.queryAssets({
        lib: full.lib,
        cat: full.cat,
        q: full.q,
        page: full.page,
        page_size: 60,
      });
      if (seq !== full.reqSeq) return;
      full.systems = [];
      full.categories = data.categories || [];
      full.items = data.items || [];
      full.total = data.total || 0;
      full.page = data.page || 1;
      full.totalPages = data.total_pages || 1;
      full.loading = false;
      full.loaded = true;
      renderFullFilters();
      renderFullGrid();
    } catch (err) {
      if (seq !== full.reqSeq) return;
      full.loading = false;
      full.error = err.message || String(err);
      renderFullGrid();
    }
  }

  /* ==========================================================================
     创作台「资产速配」面板（#quickAssetsRoot）
     ========================================================================== */
  const quick = {
    mounted: false,
    loaded: false,
    loading: false,
    error: '',
    lib: 'pose',
    q: '',
    page: 1,
    totalPages: 1,
    items: [],
    cardAngles: {},
    reqSeq: 0,
  };

  function mountQuickShell() {
    const root = $('quickAssetsRoot');
    if (!root) return;
    quick.mounted = true;
    root.innerHTML = `
      <div class="fx-qassets">
        <div class="seg fx-qseg" id="fxQuickLibSeg" role="tablist" aria-label="速配子库">
          ${LIB_ORDER.map((k) => `<button type="button" class="seg__item${k === quick.lib ? ' is-on' : ''}" data-qlib="${esc(k)}">${esc(SHORT_LABELS[k] || k)}</button>`).join('')}
        </div>
        <div class="fx-search" style="width:100%">
          ${ST.ic('search')}
          <input class="input fx-search__in" id="fxQuickSearch" type="search" autocomplete="off" spellcheck="false"
            placeholder="快搜资产，单击即设为参考…" />
        </div>
        <div class="grid-assets fx-qgrid" id="fxQuickGrid"></div>
        <div class="fx-qfoot">
          <button class="btn btn--ghost btn--sm" type="button" id="fxQuickMore" hidden>加载更多</button>
          <button class="btn btn--sm" type="button" id="fxQuickGoFull" style="width:100%">去资产库全宽挑选 →</button>
        </div>
      </div>
    `;

    $('fxQuickLibSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-qlib]');
      if (!b) return;
      const next = b.dataset.qlib;
      if (quick.lib === next) return;
      quick.lib = next;
      quick.page = 1;
      quick.items = [];
      $('fxQuickLibSeg').querySelectorAll('[data-qlib]').forEach((el) => {
        el.classList.toggle('is-on', el.dataset.qlib === next);
      });
      loadQuickAssets(false);
    });

    let qTimer = 0;
    $('fxQuickSearch').addEventListener('input', (e) => {
      quick.q = e.target.value;
      quick.page = 1;
      quick.items = [];
      clearTimeout(qTimer);
      qTimer = setTimeout(() => loadQuickAssets(false), 220);
    });

    $('fxQuickMore').onclick = () => {
      if (quick.page < quick.totalPages && !quick.loading) {
        quick.page += 1;
        loadQuickAssets(true);
      }
    };

    $('fxQuickGoFull').onclick = () => ST.go('assets');

    $('fxQuickGrid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-qidx]');
      if (!card) return;
      const item = quick.items[Number(card.dataset.qidx)];
      if (!item) return;

      // 单卡视角切换
      const angBtn = e.target.closest('[data-angle]');
      if (angBtn && item.isGroup) {
        e.stopPropagation();
        const ang = angBtn.dataset.angle;
        if (!item.views[ang]) return;
        quick.cardAngles[item.groupId] = ang;
        const v = item.views[ang];
        const img = card.querySelector('img');
        if (img) img.src = v.thumb_url || v.full_url || '';
        card.querySelectorAll('[data-angle]').forEach((b) => b.classList.toggle('is-on', b.dataset.angle === ang));
        return;
      }

      // 单击 = 设为参考（内核自带 toast + 姿势自动锁前缀）
      const snap = toAssetSnapshot(item, quick.cardAngles, '正面');
      C.addAssetRef(snap);
    });
  }

  function renderQuickGrid() {
    const grid = $('fxQuickGrid');
    const moreBtn = $('fxQuickMore');
    if (!grid) return;

    if (quick.loading && !quick.items.length) {
      grid.innerHTML = skeletonsHTML(9);
      if (moreBtn) moreBtn.hidden = true;
      return;
    }

    if (summary && !summary.available) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:24px 8px">
        ${ST.ic('folder')}
        <small>未配置本地资产目录</small>
        <button class="btn btn--sm" type="button" id="fxQuickOpenSet">打开设置</button>
      </div>`;
      if (moreBtn) moreBtn.hidden = true;
      const sb = $('fxQuickOpenSet');
      if (sb) sb.onclick = () => ST.openSettings();
      return;
    }

    if (quick.error) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:24px 8px">
        <small>${esc(quick.error)}</small>
        <button class="btn btn--sm" type="button" id="fxQuickRetry">重试</button>
      </div>`;
      if (moreBtn) moreBtn.hidden = true;
      const rb = $('fxQuickRetry');
      if (rb) rb.onclick = () => loadQuickAssets(false);
      return;
    }

    if (!quick.items.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;padding:24px 8px"><small>暂无匹配资产</small></div>`;
      if (moreBtn) moreBtn.hidden = true;
      return;
    }

    grid.innerHTML = quick.items.map((item, idx) => {
      if (item.isGroup) {
        const cur = resolveGroupView(item, quick.cardAngles, '正面');
        const angleBtns = ANGLES.map((a) => {
          const exists = Boolean(item.views[a.key]);
          const active = cur.angle === a.key;
          return `<button type="button" class="${active ? 'is-on' : ''}" data-angle="${esc(a.key)}" ${exists ? '' : 'disabled'}>${esc(a.short)}</button>`;
        }).join('');
        return `<div class="card-asset fx-qcard" data-qidx="${idx}" title="点击设为参考 · ${esc(item.title)}">
          <img class="card-asset__img" src="${esc(cur.view.thumb_url || cur.view.full_url || '')}" loading="lazy" decoding="async" alt="" />
          <div class="card-asset__title">${esc(item.title)}</div>
          <div class="angle-switch fx-qcard__angles">${angleBtns}</div>
        </div>`;
      }
      return `<div class="card-asset fx-qcard" data-qidx="${idx}" title="点击设为参考 · ${esc(item.title)}">
        <img class="card-asset__img" src="${esc(item.thumb_url || item.full_url || '')}" loading="lazy" decoding="async" alt="" />
        <div class="card-asset__title">${esc(item.title)}</div>
      </div>`;
    }).join('');

    if (moreBtn) {
      moreBtn.hidden = quick.page >= quick.totalPages;
      moreBtn.disabled = quick.loading;
      moreBtn.textContent = quick.loading ? '加载中…' : `加载更多（第 ${quick.page} / ${quick.totalPages} 页）`;
    }
  }

  async function loadQuickAssets(append = false) {
    if (!quick.mounted) mountQuickShell();
    const seq = ++quick.reqSeq;
    quick.loading = true;
    quick.error = '';
    renderQuickGrid();

    try {
      const sum = await ensureSummary(false);
      if (seq !== quick.reqSeq) return;
      if (!sum.available) {
        quick.loading = false;
        quick.items = [];
        renderQuickGrid();
        return;
      }

      const pageSize = 30;
      if (isGroupedLib(quick.lib)) {
        let groups = null;
        try {
          groups = await loadGroupedIndex(quick.lib);
        } catch (_) {
          const data = await C.queryAssets({ lib: quick.lib, q: quick.q, page: quick.page, page_size: pageSize });
          if (seq !== quick.reqSeq) return;
          const chunk = normalizeFallbackGroups(data.groups, quick.lib);
          quick.items = append ? quick.items.concat(chunk) : chunk;
          quick.totalPages = data.total_pages || 1;
          quick.loading = false;
          quick.loaded = true;
          renderQuickGrid();
          return;
        }
        if (seq !== quick.reqSeq) return;
        let filtered = groups;
        const qClean = quick.q.trim().toLowerCase();
        if (qClean) {
          const terms = qClean.split(/\s+/).filter(Boolean);
          filtered = filtered.filter((g) => terms.every((t) => g.search_blob.includes(t)));
        }
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const start = (quick.page - 1) * pageSize;
        const chunk = filtered.slice(start, start + pageSize);
        quick.items = append ? quick.items.concat(chunk) : chunk;
        quick.totalPages = totalPages;
        quick.loading = false;
        quick.loaded = true;
        renderQuickGrid();
        return;
      }

      const data = await C.queryAssets({ lib: quick.lib, q: quick.q, page: quick.page, page_size: pageSize });
      if (seq !== quick.reqSeq) return;
      const chunk = data.items || [];
      quick.items = append ? quick.items.concat(chunk) : chunk;
      quick.totalPages = data.total_pages || 1;
      quick.loading = false;
      quick.loaded = true;
      renderQuickGrid();
    } catch (err) {
      if (seq !== quick.reqSeq) return;
      quick.loading = false;
      quick.error = err.message || String(err);
      renderQuickGrid();
    }
  }

  /* ---------------- 生命周期与事件 ---------------- */
  let lastRepoDir = null;

  C.on('ready', () => {
    lastRepoDir = (C.state.config && C.state.config.asset_repo_dir) || '';
    mountFullShell();
    mountQuickShell();
    // 预拉取 summary 填充顶部子库计数；速配面板等第一次点到「资产速配」标签再加载列表
    ensureSummary(false).then(() => {
      renderFullTabs();
    });
  });

  C.on('view', ({ view } = {}) => {
    if (view === 'assets' && !full.loaded && !full.loading) {
      loadFullAssets(false);
    }
    // 离开资产库时隐藏底部悬浮选择条，防止遮挡舞台/图库
    const bar = $('fxAssetActionBar');
    if (bar) bar.hidden = view !== 'assets' || full.selected.size === 0;
  });

  C.on('panel-tab', ({ tab } = {}) => {
    if (tab === 'assets' && !quick.loaded && !quick.loading) {
      loadQuickAssets(false);
    }
  });

  C.on('config', (cfg) => {
    const dir = (cfg && cfg.asset_repo_dir) || '';
    if (lastRepoDir !== null && dir !== lastRepoDir) {
      lastRepoDir = dir;
      full.loaded = false;
      quick.loaded = false;
      ensureSummary(true).then(() => {
        renderFullTabs();
        if (document.querySelector('#viewAssets.is-on')) loadFullAssets(false);
      });
    }
  });
})();
