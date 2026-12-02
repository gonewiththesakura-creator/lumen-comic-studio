/* ==========================================================================
   Lumen Studio · 提示词混搭模块 features/mixer.js
   挂载点：#mixerRoot（全宽两栏：积木区 1fr | 预览与操作 380px sticky）
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  const ST = window.STUDIO;
  if (!C || !ST) return;

  const $ = (id) => document.getElementById(id);
  const esc = C.esc;

  const AUTO_YIELD_KEY = 'studio_mixer_auto_yield';

  function loadAutoYieldPref() {
    try {
      const v = localStorage.getItem(AUTO_YIELD_KEY);
      return v === null ? true : v !== '0';
    } catch (_) {
      return true;
    }
  }

  const state = {
    mounted: false,
    loaded: false,
    loading: false,
    selections: {}, // { [groupKey]: string[] }
    locks: {},      // { [groupKey]: boolean }
    includeNegatives: true,
    overrideOutput: null, // mixer-sync 同步的原始完整词，用户改动积木即清空
    autoYield: loadAutoYieldPref(),
    forcedGroups: {}, // { [groupKey]: boolean } 单独放行某个冲突维度
  };

  function getActiveSkipInfo() {
    const conflicts = typeof C.getMixerRefConflicts === 'function'
      ? C.getMixerRefConflicts()
      : { hasCostume: false, hasPortrait: false, hasPose: false, groups: {} };
    const skippedMap = {};
    const skippedKeys = [];
    if (state.autoYield) {
      Object.keys(conflicts.groups || {}).forEach((k) => {
        if (!state.forcedGroups[k]) {
          skippedMap[k] = true;
          skippedKeys.push(k);
        }
      });
    }
    return {
      conflicts,
      skippedMap,
      skippedKeys,
      costumeAnchor: Boolean(state.autoYield && conflicts.hasCostume && (skippedMap.structure || skippedMap.material || skippedMap.coverage)),
      portraitAnchor: Boolean(state.autoYield && conflicts.hasPortrait && skippedMap.face),
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj || {}));
  }

  function groups() {
    return (C.state.mixer && Array.isArray(C.state.mixer.groups)) ? C.state.mixer.groups : [];
  }

  function mountShell() {
    const root = $('mixerRoot');
    if (!root) return;
    state.mounted = true;
    root.innerHTML = `
      <div class="fx-mixer">
        <div class="fx-mbar">
          <button class="btn btn--primary btn--sm" type="button" id="btnMixerRandom">${ST.ic('dice')}随机混搭</button>
          <button class="btn btn--ghost btn--sm" type="button" id="btnMixerUnlockAll">${ST.ic('lock')}全部解锁</button>
          <button class="btn btn--ghost btn--sm" type="button" id="btnMixerClearSel">清空已选</button>
          <button class="btn btn--sm" type="button" id="btnMixerOpenAdd">${ST.ic('plus')}新增积木</button>
          <button class="btn btn--ghost btn--sm" type="button" id="btnMixerResetDefault" title="恢复默认积木库与预设">${ST.ic('retry')}重置默认</button>
          <label class="fx-chk fx-mbar__yield" for="chkMixerAutoYield" title="检测到服饰或姿势参考图时，自动跳过会与参考图冲突的积木维度">
            <input type="checkbox" id="chkMixerAutoYield" ${state.autoYield ? 'checked' : ''} />
            <span>参考图冲突避让</span>
          </label>
          <span class="fx-mbar__conflict" id="fxMixerConflictBanner" hidden></span>
          <span class="fx-mbar__hint">点击组右上角锁定，随机混搭时将保留该维度</span>
        </div>

        <div class="fx-mlayout">
          <div class="fx-mgroups" id="mixerGroupsContainer">
            <div class="empty"><small>正在读取积木库…</small></div>
          </div>

          <aside class="fx-mside">
            <div class="fx-mside__head">
              <span class="fx-mside__title">实时混搭成品</span>
              <span class="mono t3" id="fxMixerCharCount">0 字</span>
              <span class="fx-grow"></span>
              <label class="fx-chk" for="chkMixerIncludeNeg">
                <input type="checkbox" id="chkMixerIncludeNeg" checked />
                <span>含负面词</span>
              </label>
            </div>

            <textarea class="textarea fx-moutput" id="mixerOutput" spellcheck="false"
              placeholder="点击左侧积木或点击「随机混搭」自动组合提示词…"></textarea>

            <div class="fx-mref-status" id="fxMixerRefStatus"></div>

            <div class="fx-macts">
              <button class="btn btn--sm" type="button" id="btnMixerCopy">${ST.ic('copy')}复制</button>
              <button class="btn btn--sm" type="button" id="btnMixerToInput">${ST.ic('apply')}填入创作台</button>
              <button class="btn btn--primary btn--sm" type="button" id="btnMixerSendQueue">${ST.ic('spark')}直接入队</button>
            </div>

            <div class="fx-mbatch">
              <select class="input fx-mbatch-sel" id="selMixerBatchCount" title="批量随机生成组数">
                <option value="3">3 组</option>
                <option value="5" selected>5 组</option>
                <option value="10">10 组</option>
              </select>
              <button class="btn btn--sm" type="button" id="btnMixerBatchQueue" title="按当前锁定条件自动随机混搭 N 组并全部入队">${ST.ic('dice')}批量随机入队</button>
            </div>

            <div class="fx-mcombos">
              <div class="fx-row">
                <span class="fx-mside__title">收藏方案</span>
                <span class="fx-grow"></span>
                <button class="btn btn--ghost btn--sm" type="button" id="btnMixerSaveCombo">${ST.ic('star')}收藏当前</button>
              </div>
              <div class="fx-mcombos__list" id="mixerCombosList"></div>
            </div>
          </aside>
        </div>
      </div>
    `;

    bindToolbarEvents();
    bindGroupEvents();
    bindComboEvents();
  }

  /* ---------------- 渲染 ---------------- */
  function refreshOutput() {
    const chk = $('chkMixerIncludeNeg');
    if (chk) chk.checked = state.includeNegatives;
    const ay = $('chkMixerAutoYield');
    if (ay) ay.checked = state.autoYield;
    const skipInfo = getActiveSkipInfo();
    const banner = $('fxMixerConflictBanner');
    if (banner) {
      const { conflicts, skippedKeys } = skipInfo;
      if (conflicts.hasCostume || conflicts.hasPortrait || conflicts.hasPose) {
        const kinds = [];
        if (conflicts.hasPortrait) kinds.push('人脸参考');
        if (conflicts.hasCostume) kinds.push('服饰参考');
        if (conflicts.hasPose) kinds.push('姿势参考');
        banner.hidden = false;
        banner.textContent = state.autoYield
          ? `已挂载${kinds.join('+')} · 自动避让 ${skippedKeys.length} 组`
          : `已挂载${kinds.join('+')} · 避让已关闭`;
      } else {
        banner.hidden = true;
      }
    }

    const refStatus = $('fxMixerRefStatus');
    if (refStatus) {
      const refs = Array.isArray(C.state && C.state.refs) ? C.state.refs : [];
      if (refs.length) {
        const tags = refs.map((r) => (
          r.isPose || r.lib === 'pose' || r.lib === 'depth' ? '姿势'
            : r.lib === 'portrait' ? '人脸'
            : (r.lib === 'costume' || r.lib === 'costume-anime') ? '服饰'
            : r.kind === 'output' ? '底图' : '参考'
        ));
        refStatus.className = 'fx-mref-status is-armed';
        refStatus.textContent = `当前已挂 ${refs.length} 张参考图（${tags.join(' + ')}）· 入队将自动携带并标注分工`;
      } else {
        refStatus.className = 'fx-mref-status';
        refStatus.textContent = '当前未挂参考图 · 将按纯文生图入队';
      }
    }

    const out = $('mixerOutput');
    if (!out) return;
    const text = state.overrideOutput !== null
      ? state.overrideOutput
      : C.assembleMixerPrompt(state.selections, state.includeNegatives, {
          skipGroups: skipInfo.skippedMap,
          costumeAnchor: skipInfo.costumeAnchor,
          portraitAnchor: skipInfo.portraitAnchor,
        });
    out.value = text;
    const cnt = $('fxMixerCharCount');
    if (cnt) cnt.textContent = `${text.length} 字`;
  }

  function renderGroups() {
    const box = $('mixerGroupsContainer');
    if (!box) return;
    const list = groups();
    if (!list.length) {
      box.innerHTML = `<div class="empty">${ST.ic('mix')}<b>积木库为空</b><small>点击上方「新增积木」或「重置默认」开始混搭</small></div>`;
      refreshOutput();
      return;
    }

    const { conflicts } = getActiveSkipInfo();

    box.innerHTML = list.map((g) => {
      const locked = Boolean(state.locks[g.key]);
      const selSet = new Set(state.selections[g.key] || []);
      const isNeg = g.key === 'negatives';
      const conflictKind = conflicts.groups && conflicts.groups[g.key];
      const isForced = Boolean(state.forcedGroups[g.key]);
      const isYielded = Boolean(state.autoYield && conflictKind && !isForced);
      const conflictLabel = conflictKind === 'pose'
        ? '由姿势图接管'
        : conflictKind === 'portrait'
          ? '由人脸图接管'
          : '由服饰图接管';

      const chipsHtml = (g.items || []).map((it) => {
        const active = selSet.has(it.id);
        return `<span class="chip fx-mchip${active ? ' chip--on' : ''}" data-gkey="${esc(g.key)}" data-iid="${esc(it.id)}" title="${esc(it.text || '')}" role="button" tabindex="0">
          <span>${esc(it.label)}</span>
          <button type="button" class="fx-mchip__act" data-act="edit" title="编辑此积木">${ST.ic('edit')}</button>
          ${it.custom ? `<button type="button" class="fx-mchip__act fx-mchip__act--del" data-act="del" title="删除自定义积木">${ST.ic('x')}</button>` : ''}
        </span>`;
      }).join('');

      const conflictHtml = (state.autoYield && conflictKind)
        ? (isYielded
            ? `<span class="badge badge--yield" title="已挂在参考图中存在同维度资产，自动跳过避免冲突">${conflictLabel} · 已跳过</span>
               <button type="button" class="chip fx-mgroup__force" data-force="${esc(g.key)}" title="单独放行此分组参与混搭">强制启用</button>`
            : `<span class="badge badge--forced" title="已忽略冲突并单独放行此维度">已强制启用</span>
               <button type="button" class="chip fx-mgroup__force chip--on" data-force="${esc(g.key)}" title="恢复为由参考图自动接管跳过">恢复避让</button>`)
        : '';

      return `<section class="fx-mgroup${isNeg ? ' fx-mgroup--neg' : ''}${isYielded ? ' fx-mgroup--yielded' : ''}" data-group="${esc(g.key)}">
        <div class="fx-mgroup__head">
          <span class="fx-mgroup__title">${esc(g.title || g.key)}</span>
          <span class="badge">${g.multi ? '多选' : '单选'}</span>
          ${isNeg ? '<span class="badge badge--danger">负面</span>' : ''}
          ${conflictHtml}
          <button type="button" class="chip fx-mgroup__lock${locked ? ' chip--on' : ''}" data-lock="${esc(g.key)}" title="${locked ? '点击解锁此维度' : '锁定此维度（随机混搭时不变）'}">
            ${ST.ic('lock')}<span>${locked ? '已锁定' : '锁定'}</span>
          </button>
        </div>
        <div class="fx-mchips">
          ${chipsHtml}
          <button type="button" class="chip fx-mchip-add" data-add-group="${esc(g.key)}" title="在此分组新增积木">${ST.ic('plus')}新增</button>
        </div>
      </section>`;
    }).join('');

    refreshOutput();
  }

  function renderCombos() {
    const listEl = $('mixerCombosList');
    if (!listEl) return;
    const combos = C.listCombos();
    if (!combos.length) {
      listEl.innerHTML = '<div class="t3" style="font-size:12px;padding:6px 2px">暂无收藏方案，点右上角「收藏当前」保存组合</div>';
      return;
    }
    listEl.innerHTML = combos.map((c) => `
      <div class="fx-mcombo" data-cid="${esc(c.id)}" title="点击载入方案：${esc(c.name)}">
        <span class="fx-mcombo__name">${esc(c.name)}</span>
        <button type="button" class="fx-mcombo__del" data-del-cid="${esc(c.id)}" title="删除此方案">${ST.ic('trash')}</button>
      </div>
    `).join('');
  }

  function renderAll() {
    if (!state.mounted) mountShell();
    renderGroups();
    renderCombos();
  }

  /* ---------------- 积木新增 / 编辑弹窗 ---------------- */
  function openBlockModal(presetGroupKey = null, editItem = null) {
    const list = groups();
    if (!list.length) {
      C.toast('积木分组尚未加载，请先稍候或重置默认', 'error');
      return;
    }
    const isEdit = Boolean(editItem && presetGroupKey);
    const defaultKey = presetGroupKey || list[0].key;

    const modal = ST.openModal(`
      <div class="modal__head">
        <h2 id="mixerBlockModalTitle">${isEdit ? '编辑提示词积木' : '新增自定义提示词积木'}</h2>
        <span class="grow"></span>
        <button class="icon-btn" type="button" data-close title="关闭 Esc">${ST.ic('x')}</button>
      </div>
      <div class="modal__body fx-stack">
        <div class="field">
          <label for="mixAddGroup">所属分组</label>
          <select class="input" id="mixAddGroup" ${isEdit ? 'disabled' : ''}>
            ${list.map((g) => `<option value="${esc(g.key)}"${g.key === defaultKey ? ' selected' : ''}>${esc(g.title || g.key)}${g.key === 'negatives' ? '（负面）' : ''}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="mixAddLabel">积木标签名（显示在芯片上）</label>
          <input class="input" id="mixAddLabel" type="text" autocomplete="off" spellcheck="false"
            value="${esc(isEdit ? (editItem.label || '') : '')}" placeholder="例如：黑红金 · 狐耳礼服" />
        </div>
        <div class="field">
          <label for="mixAddText">完整描述词内容</label>
          <textarea class="textarea" id="mixAddText" style="min-height:170px" spellcheck="false"
            placeholder="填入这一维度的提示词正文…">${esc(isEdit ? (editItem.text || '') : '')}</textarea>
        </div>
      </div>
      <div class="modal__foot">
        ${isEdit ? `<button class="btn btn--danger" type="button" id="btnMixerBlockDelete">${ST.ic('trash')}删除积木</button><span class="grow"></span>` : ''}
        <button class="btn btn--ghost" type="button" id="btnMixerAddCancel" data-close>取消</button>
        <button class="btn btn--primary" type="button" id="btnMixerAddSave">保存积木</button>
      </div>
    `);

    const labelEl = $('mixAddLabel');
    setTimeout(() => { if (labelEl && labelEl.isConnected) labelEl.focus(); }, 30);

    if (isEdit) {
      const delBtn = $('btnMixerBlockDelete');
      if (delBtn) {
        delBtn.onclick = async () => {
          const ok = await ST.confirm({
            title: '删除此积木？',
            body: `<p class="t2" style="margin:0">将从分组中永久移除「<b>${esc(editItem.label || '')}</b>」。</p>`,
            ok: '删除',
            danger: true,
          });
          if (!ok) return;
          const nextData = clone(C.state.mixer);
          const grp = (nextData.groups || []).find((g) => g.key === presetGroupKey);
          if (grp) grp.items = (grp.items || []).filter((x) => x.id !== editItem.id);
          state.selections[presetGroupKey] = (state.selections[presetGroupKey] || []).filter((id) => id !== editItem.id);
          state.overrideOutput = null;
          try {
            await C.saveMixer(nextData);
            C.toast('已删除积木');
          } catch (err) {
            C.toast(`删除失败：${err.message || err}`, 'error');
          }
        };
      }
    }

    const saveBtn = $('btnMixerAddSave');
    saveBtn.onclick = async () => {
      const key = $('mixAddGroup').value;
      const label = $('mixAddLabel').value.trim();
      const text = $('mixAddText').value.trim();
      if (!label || !text) {
        C.toast('请填写积木标签名和描述词内容', 'error');
        return;
      }
      const nextData = clone(C.state.mixer);
      const grp = (nextData.groups || []).find((g) => g.key === key);
      if (!grp) return;

      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      try {
        if (isEdit) {
          const target = (grp.items || []).find((it) => it.id === editItem.id);
          if (target) {
            target.label = label;
            target.text = text;
          }
        } else {
          const newId = `custom_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`;
          grp.items = grp.items || [];
          grp.items.push({ id: newId, label, text, custom: true });
          state.selections[key] = grp.multi
            ? [...(state.selections[key] || []), newId]
            : [newId];
        }
        state.overrideOutput = null;
        await C.saveMixer(nextData);
        ST.closeModal();
        C.toast(isEdit ? '已更新并保存积木' : '已新增自定义积木');
      } catch (err) {
        C.toast(`保存积木失败：${err.message || err}`, 'error');
        if (saveBtn.isConnected) {
          saveBtn.disabled = false;
          saveBtn.textContent = '保存积木';
        }
      }
    };
  }

  /* ---------------- 收藏方案命名弹窗 ---------------- */
  function openSaveComboModal() {
    const modal = ST.openModal(`
      <div class="modal__head">
        <h2>收藏当前混搭方案</h2>
        <span class="grow"></span>
        <button class="icon-btn" type="button" data-close title="关闭 Esc">${ST.ic('x')}</button>
      </div>
      <div class="modal__body">
        <div class="field">
          <label for="fxComboName">方案名称</label>
          <input class="input" id="fxComboName" type="text" autocomplete="off" spellcheck="false"
            value="我的自定义混搭" placeholder="给这套混搭方案起个名字…" />
        </div>
      </div>
      <div class="modal__foot">
        <button class="btn btn--ghost" type="button" data-close>取消</button>
        <button class="btn btn--primary" type="button" id="fxComboSaveBtn">保存方案</button>
      </div>
    `);

    const nameEl = $('fxComboName');
    const saveBtn = $('fxComboSaveBtn');
    setTimeout(() => {
      if (nameEl && nameEl.isConnected) { nameEl.focus(); nameEl.select(); }
    }, 30);

    const submit = async () => {
      const name = nameEl.value.trim();
      if (!name) { C.toast('请输入方案名称', 'error'); return; }
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      try {
        await C.saveCombo(name, state.selections, state.includeNegatives);
        ST.closeModal();
        C.toast(`已收藏方案：${name}`);
      } catch (err) {
        C.toast(`收藏失败：${err.message || err}`, 'error');
        if (saveBtn.isConnected) {
          saveBtn.disabled = false;
          saveBtn.textContent = '保存方案';
        }
      }
    };

    saveBtn.onclick = submit;
    nameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
    });
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindToolbarEvents() {
    // 与现网一致：预览框可手改，复制/填入/入队都读框里的当前文字；再点积木或随机则重新组合覆盖
    $('mixerOutput').oninput = (e) => {
      state.overrideOutput = e.target.value;
      const cnt = $('fxMixerCharCount');
      if (cnt) cnt.textContent = `${e.target.value.length} 字`;
    };
    $('btnMixerRandom').onclick = () => {
      state.overrideOutput = null;
      const skipInfo = getActiveSkipInfo();
      state.selections = C.buildRandomSelections(state.selections, state.locks, Math.random, {
        skipGroups: skipInfo.skippedMap,
      });
      renderGroups();
    };

    $('btnMixerUnlockAll').onclick = () => {
      state.locks = {};
      renderGroups();
      C.toast('已解锁所有维度');
    };

    $('btnMixerClearSel').onclick = () => {
      state.overrideOutput = null;
      state.selections = {};
      renderGroups();
    };

    $('btnMixerOpenAdd').onclick = () => openBlockModal();

    $('btnMixerResetDefault').onclick = async () => {
      const ok = await ST.confirm({
        title: '重置为默认积木库？',
        body: '<p class="t2" style="margin:0">将恢复默认积木与预设方案，自定义积木和已收藏方案会被清空。</p>',
        ok: '重置默认',
        danger: true,
      });
      if (!ok) return;
      try {
        await C.resetMixer();
        state.locks = {};
        state.overrideOutput = null;
        const combos = C.listCombos();
        state.selections = combos.length ? clone(combos[0].selections) : {};
        renderAll();
        C.toast('已恢复默认积木库与预设');
      } catch (err) {
        C.toast(`重置失败：${err.message || err}`, 'error');
      }
    };

    $('chkMixerIncludeNeg').addEventListener('change', (e) => {
      state.overrideOutput = null;
      state.includeNegatives = Boolean(e.target.checked);
      refreshOutput();
    });

    $('chkMixerAutoYield').addEventListener('change', (e) => {
      state.overrideOutput = null;
      state.autoYield = Boolean(e.target.checked);
      try { localStorage.setItem(AUTO_YIELD_KEY, state.autoYield ? '1' : '0'); } catch (_) {}
      renderGroups();
      C.toast(state.autoYield ? '已开启参考图冲突智能避让' : '已关闭参考图冲突避让');
    });

    $('btnMixerCopy').onclick = () => {
      const txt = ($('mixerOutput').value || '').trim();
      if (!txt) { C.toast('当前没有可复制的提示词', 'error'); return; }
      C.copy(txt);
    };

    $('btnMixerToInput').onclick = () => {
      const txt = ($('mixerOutput').value || '').trim();
      if (!txt) { C.toast('当前提示词为空', 'error'); return; }
      ST.setPrompt(txt);
      ST.go('stage');
      ST.focusComposer();
      C.toast('已填入创作台输入框');
    };

    $('btnMixerSendQueue').onclick = () => {
      const txt = ($('mixerOutput').value || '').trim();
      if (!txt) { C.toast('当前提示词为空', 'error'); return; }
      const count = Math.max(1, Number(C.state.params && C.state.params.n) || 1);
      const jobs = typeof C.enqueueCopies === 'function'
        ? C.enqueueCopies(txt, count)
        : [C.enqueue(txt)].filter(Boolean);
      if (jobs.length) {
        C.toast(
          jobs.length > 1
            ? `已将混搭提示词加入生成队列（共 ${jobs.length} 张，并发执行）`
            : '已将混搭提示词加入生成队列'
        );
      }
    };

    $('btnMixerBatchQueue').onclick = () => {
      const count = Math.max(1, Number($('selMixerBatchCount').value) || 5);
      if (C.LIVE && !C.isConnected()) {
        C.toast('尚未配置网关，请先打开「连接与模型」', 'error');
        ST.openSettings();
        return;
      }
      state.overrideOutput = null;
      const skipInfo = getActiveSkipInfo();
      let queued = 0;
      for (let i = 0; i < count; i += 1) {
        const randSel = C.buildRandomSelections(state.selections, state.locks, Math.random, {
          skipGroups: skipInfo.skippedMap,
        });
        const prompt = C.assembleMixerPrompt(randSel, state.includeNegatives, {
          skipGroups: skipInfo.skippedMap,
          costumeAnchor: skipInfo.costumeAnchor,
          portraitAnchor: skipInfo.portraitAnchor,
        });
        if (!prompt) continue;
        state.selections = randSel;
        const job = C.enqueue(prompt, { params: { n: 1 } });
        if (!job) break;
        queued += 1;
      }
      renderGroups();
      if (queued > 0) {
        C.toast(`已批量随机混搭 ${queued} 组并加入并发队列`);
      }
    };

    $('btnMixerSaveCombo').onclick = openSaveComboModal;
  }

  function bindGroupEvents() {
    const box = $('mixerGroupsContainer');
    if (!box) return;

    const handleChipToggle = (chip) => {
      const gkey = chip.dataset.gkey;
      const iid = chip.dataset.iid;
      const grp = groups().find((g) => g.key === gkey);
      if (!grp) return;
      state.overrideOutput = null;
      const cur = state.selections[gkey] || [];
      if (grp.multi) {
        state.selections[gkey] = cur.includes(iid)
          ? cur.filter((x) => x !== iid)
          : [...cur, iid];
      } else {
        state.selections[gkey] = cur.includes(iid) ? [] : [iid];
      }
      renderGroups();
    };

    box.addEventListener('click', async (e) => {
      const forceBtn = e.target.closest('[data-force]');
      if (forceBtn) {
        const key = forceBtn.dataset.force;
        state.forcedGroups[key] = !state.forcedGroups[key];
        state.overrideOutput = null;
        renderGroups();
        C.toast(state.forcedGroups[key] ? '已单独放行该维度' : '已恢复由参考图自动避让');
        return;
      }

      const lockBtn = e.target.closest('[data-lock]');
      if (lockBtn) {
        const key = lockBtn.dataset.lock;
        state.locks[key] = !state.locks[key];
        renderGroups();
        return;
      }

      const addBtn = e.target.closest('[data-add-group]');
      if (addBtn) {
        openBlockModal(addBtn.dataset.addGroup, null);
        return;
      }

      const actBtn = e.target.closest('[data-act]');
      const chip = e.target.closest('.fx-mchip');
      if (!chip) return;
      const gkey = chip.dataset.gkey;
      const iid = chip.dataset.iid;
      const grp = groups().find((g) => g.key === gkey);
      const item = grp && (grp.items || []).find((x) => x.id === iid);

      if (actBtn) {
        e.stopPropagation();
        if (actBtn.dataset.act === 'edit' && item) {
          openBlockModal(gkey, item);
        } else if (actBtn.dataset.act === 'del' && item) {
          const nextData = clone(C.state.mixer);
          const nextGrp = (nextData.groups || []).find((g) => g.key === gkey);
          if (nextGrp) nextGrp.items = (nextGrp.items || []).filter((x) => x.id !== iid);
          state.selections[gkey] = (state.selections[gkey] || []).filter((x) => x !== iid);
          state.overrideOutput = null;
          try {
            await C.saveMixer(nextData);
            C.toast('已删除自定义积木');
          } catch (err) {
            C.toast(`删除失败：${err.message || err}`, 'error');
          }
        }
        return;
      }

      handleChipToggle(chip);
    });

    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const chip = e.target.closest('.fx-mchip');
      if (!chip || e.target !== chip) return;
      e.preventDefault();
      handleChipToggle(chip);
    });
  }

  function bindComboEvents() {
    const listEl = $('mixerCombosList');
    if (!listEl) return;

    listEl.addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-del-cid]');
      if (delBtn) {
        e.stopPropagation();
        const cid = delBtn.dataset.delCid;
        try {
          await C.deleteCombo(cid);
          C.toast('已删除收藏方案');
        } catch (err) {
          C.toast(`删除方案失败：${err.message || err}`, 'error');
        }
        return;
      }
      const row = e.target.closest('[data-cid]');
      if (!row) return;
      const combo = C.listCombos().find((c) => c.id === row.dataset.cid);
      if (!combo) return;
      state.overrideOutput = null;
      state.selections = clone(combo.selections);
      state.includeNegatives = combo.include_negatives !== false;
      renderGroups();
      C.toast(`已载入方案：${combo.name}`);
    });
  }

  /* ---------------- 接收 prompt-tools.js 的 mixer-sync 同步 ---------------- */
  async function syncPromptToMixer({ prompt, onResult } = {}) {
    const raw = String(prompt || '').trim();
    if (!raw) {
      if (typeof onResult === 'function') onResult(0);
      return;
    }
    if (!state.loaded) {
      await ensureLoaded();
    }
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const normPrompt = norm(raw);
    const nextSel = {};
    let matchedCount = 0;

    groups().forEach((g) => {
      const candidates = [...(g.items || [])]
        .filter((it) => it && norm(it.text))
        .sort((a, b) => norm(b.text).length - norm(a.text).length);
      const hits = [];
      for (const it of candidates) {
        if (normPrompt.includes(norm(it.text))) {
          hits.push(it.id);
          if (!g.multi) break;
        }
      }
      if (hits.length) {
        nextSel[g.key] = hits;
        matchedCount += hits.length;
      }
    });

    if (matchedCount > 0) {
      state.selections = nextSel;
      state.includeNegatives = Boolean(
        (nextSel.negatives && nextSel.negatives.length) || normPrompt.includes('负面提示词')
      );
      state.overrideOutput = raw;
      renderGroups();
    }
    if (typeof onResult === 'function') onResult(matchedCount);
  }

  async function ensureLoaded() {
    if (state.loading) return;
    state.loading = true;
    try {
      await C.loadMixer();
      state.loaded = true;
      if (!Object.keys(state.selections).length) {
        const combos = C.listCombos();
        if (combos.length) {
          state.selections = clone(combos[0].selections);
          state.includeNegatives = combos[0].include_negatives !== false;
        }
      }
      renderAll();
    } finally {
      state.loading = false;
    }
  }

  /* ---------------- 事件订阅 ---------------- */
  C.on('mixer', () => {
    state.loaded = true;
    renderAll();
  });

  C.on('refs', () => {
    if (state.mounted) renderGroups();
  });

  C.on('mixer-sync', (payload) => {
    syncPromptToMixer(payload).catch(() => {});
  });

  C.on('view', ({ view } = {}) => {
    if (view === 'mixer' && !state.loaded && !state.loading) {
      ensureLoaded();
    }
  });

  C.on('ready', () => {
    mountShell();
    ensureLoaded();
  });
})();
