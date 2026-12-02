/* ==========================================================================
   Lumen Studio · 设置模块 features/settings.js
   挂载点：#settingsBody（响应 settings-open 事件同步渲染）
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  const ST = window.STUDIO;
  if (!C || !ST) return;

  const $ = (id) => document.getElementById(id);
  const esc = C.esc;

  const DEFAULT_IMAGE_MODELS = [
    'gpt-image-1',
    'gpt-image-1.5',
    'gpt-image-2',
    'dall-e-3',
  ];
  const DEFAULT_TEXT_MODELS = [
    'gpt-4o-mini',
    'gpt-4.1-mini',
    'gpt-5-mini',
  ];
  const IMG_KEYWORDS = ['image', 'dall', 'flux', 'imagen', 'gpt-image'];
  const isImageModel = (id) => IMG_KEYWORDS.some((k) => String(id).toLowerCase().includes(k));

  let fetchedModels = [];
  let selectedMod = 'low';

  function statusHTML() {
    const ok = C.isConnected();
    const cfg = C.state.config || {};
    const detail = ok
      ? `${cfg.base_url || ''} · Key ${C.maskedKey()}`
      : '请填写 Base URL 与 API Key 后保存';
    return `<span class="fx-conn-dot"></span>
      <span class="fx-conn-state">${ok ? '已连接' : '未配置'}</span>
      <span class="fx-conn-detail" title="${esc(detail)}">${esc(detail)}</span>`;
  }

  function refreshStatusBar() {
    const modal = $('settingsModal');
    if (!modal || modal.hidden) return;
    const bar = $('fxSettingsConn');
    if (bar) {
      bar.classList.toggle('is-ok', C.isConnected());
      bar.innerHTML = statusHTML();
    }
    const keyInput = $('cfgApiKey');
    if (keyInput) {
      keyInput.placeholder = `${C.maskedKey()} · 留空则保留原 Key`;
    }
  }

  function openModelPicker(anchor, targetInputId, kind) {
    const inputEl = $(targetInputId);
    const curVal = inputEl ? inputEl.value.trim() : '';
    const defaults = kind === 'image' ? DEFAULT_IMAGE_MODELS : DEFAULT_TEXT_MODELS;
    const source = fetchedModels.length ? fetchedModels : defaults;
    let list = source.slice();

    if (kind === 'image') {
      list.sort((a, b) => {
        const ai = isImageModel(a) ? 0 : 1;
        const bi = isImageModel(b) ? 0 : 1;
        if (ai !== bi) return ai - bi;
        return String(a).localeCompare(String(b));
      });
    } else {
      list.sort((a, b) => String(a).localeCompare(String(b)));
    }

    const label = fetchedModels.length
      ? `已拉取 ${fetchedModels.length} 个模型（点击填入）`
      : `常用${kind === 'image' ? '生图' : '文本'}模型（可先点「拉取」获取完整列表）`;

    const html = `<div class="fx-model-pop">
      <div class="pop__label">${esc(label)}</div>
      ${list.map((id) => {
        const badge = kind === 'image' && isImageModel(id) ? '<span class="hint">生图</span>' : '';
        return `<button class="pop__item${id === curVal ? ' is-on' : ''}" data-v="${esc(id)}">${esc(id)}${badge}</button>`;
      }).join('')}
    </div>`;

    ST.openPop(anchor, html, {
      align: 'right',
      onPick: (val) => {
        const target = $(targetInputId);
        if (target) {
          target.value = val;
          target.focus();
        }
      },
    });
  }

  function render() {
    const root = $('settingsBody');
    if (!root) return;
    const c = C.state.config || {};
    selectedMod = c.default_moderation === 'auto' ? 'auto' : 'low';

    root.innerHTML = `
      <div class="modal__body fx-stack">
        <div class="fx-conn-bar${C.isConnected() ? ' is-ok' : ''}" id="fxSettingsConn">${statusHTML()}</div>

        <div class="field">
          <label for="cfgBaseUrl">网关地址（Base URL）</label>
          <input class="input mono" id="cfgBaseUrl" type="text" autocomplete="off" spellcheck="false"
            value="${esc(c.base_url || '')}" placeholder="例如 https://api.openai.com 或任意 OpenAI 兼容网关（无需带 /v1）" />
        </div>

        <div class="field">
          <label for="cfgApiKey">API Key</label>
          <div class="fx-input-group">
            <input class="input mono" id="cfgApiKey" type="password" autocomplete="new-password" spellcheck="false"
              value="" placeholder="${esc(C.maskedKey())} · 留空则保留原 Key" />
            <button class="btn btn--sm" type="button" id="btnToggleApiKey">显示</button>
          </div>
          <span class="field__hint">留空保存不会清除已配置的 Key；填写新值将覆盖原 Key。</span>
        </div>

        <div class="field">
          <label for="cfgImageModel">生图模型</label>
          <div class="fx-input-group">
            <input class="input mono" id="cfgImageModel" type="text" autocomplete="off" spellcheck="false"
              value="${esc(c.image_model || 'gpt-image-1')}" placeholder="gpt-image-1" />
            <button class="btn btn--sm" type="button" id="btnPickImageModel" title="从模型列表选择">${ST.ic('chev')}选择</button>
            <button class="btn btn--sm" type="button" id="btnFetchModels">${ST.ic('retry')}拉取</button>
          </div>
        </div>

        <div class="field">
          <label for="cfgTextModel">文本改写模型（防误杀优化 / 提示词反推）</label>
          <div class="fx-input-group">
            <input class="input mono" id="cfgTextModel" type="text" autocomplete="off" spellcheck="false"
              value="${esc(c.text_model || 'gpt-4o-mini')}" placeholder="gpt-4o-mini" />
            <button class="btn btn--sm" type="button" id="btnPickTextModel" title="从模型列表选择">${ST.ic('chev')}选择</button>
          </div>
        </div>

        <div class="field">
          <span class="field__label">默认审核宽松度（Moderation）</span>
          <div class="seg" id="cfgDefaultMod" data-value="${esc(selectedMod)}" role="radiogroup" aria-label="默认审核宽松度">
            <button type="button" class="seg__item${selectedMod === 'low' ? ' is-on' : ''}" data-mod="low" aria-selected="${selectedMod === 'low'}">low · 宽松推荐</button>
            <button type="button" class="seg__item${selectedMod === 'auto' ? ' is-on' : ''}" data-mod="auto" aria-selected="${selectedMod === 'auto'}">auto · 官方默认</button>
          </div>
        </div>

        <div class="field">
          <label for="cfgAssetRepoDir">本地资产仓库目录</label>
          <input class="input mono" id="cfgAssetRepoDir" type="text" autocomplete="off" spellcheck="false"
            value="${esc(c.asset_repo_dir || 'sample_assets')}" placeholder="sample_assets" />
          <span class="field__hint">默认使用内置示例资产库 sample_assets，也可填写本地自定义资产目录。</span>
        </div>
      </div>

      <div class="modal__foot">
        <button class="btn btn--ghost" type="button" id="btnCloseSettings" data-close>取消</button>
        <button class="btn btn--primary" type="button" id="btnSaveSettings">保存</button>
      </div>
    `;

    // API Key 显隐切换
    const keyInput = $('cfgApiKey');
    const toggleBtn = $('btnToggleApiKey');
    toggleBtn.onclick = () => {
      const show = keyInput.type === 'password';
      keyInput.type = show ? 'text' : 'password';
      toggleBtn.textContent = show ? '隐藏' : '显示';
    };

    // 默认审核分段切换
    const modSeg = $('cfgDefaultMod');
    modSeg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mod]');
      if (!b) return;
      selectedMod = b.dataset.mod === 'auto' ? 'auto' : 'low';
      modSeg.dataset.value = selectedMod;
      modSeg.querySelectorAll('[data-mod]').forEach((item) => {
        const on = item.dataset.mod === selectedMod;
        item.classList.toggle('is-on', on);
        item.setAttribute('aria-selected', String(on));
      });
    });

    // 模型选择弹层
    const pickImgBtn = $('btnPickImageModel');
    const pickTxtBtn = $('btnPickTextModel');
    pickImgBtn.onclick = () => openModelPicker(pickImgBtn, 'cfgImageModel', 'image');
    pickTxtBtn.onclick = () => openModelPicker(pickTxtBtn, 'cfgTextModel', 'text');

    // 拉取模型列表
    const fetchBtn = $('btnFetchModels');
    fetchBtn.onclick = async () => {
      const baseUrl = $('cfgBaseUrl').value.trim();
      const apiKey = $('cfgApiKey').value.trim();
      fetchBtn.disabled = true;
      const origHTML = fetchBtn.innerHTML;
      fetchBtn.textContent = '拉取中…';
      try {
        const models = await C.fetchModels(baseUrl, apiKey);
        fetchedModels = Array.isArray(models) ? models : [];
        if (fetchedModels.length) {
          C.toast(`已拉取 ${fetchedModels.length} 个模型`);
          openModelPicker(fetchBtn, 'cfgImageModel', 'image');
        } else {
          C.toast('接口返回了空模型列表', 'error');
        }
      } catch (err) {
        C.toast(`拉取模型失败：${err.message || err}`, 'error');
      } finally {
        if (fetchBtn.isConnected) {
          fetchBtn.disabled = false;
          fetchBtn.innerHTML = origHTML;
        }
      }
    };

    // 保存配置
    const saveBtn = $('btnSaveSettings');
    saveBtn.onclick = async () => {
      const payload = {
        base_url: $('cfgBaseUrl').value.trim(),
        api_key: $('cfgApiKey').value.trim(), // 空串由内核自动保留原 Key
        image_model: $('cfgImageModel').value.trim() || 'gpt-image-1',
        text_model: $('cfgTextModel').value.trim() || 'gpt-4o-mini',
        default_moderation: selectedMod,
        asset_repo_dir: $('cfgAssetRepoDir').value.trim() || 'sample_assets',
      };
      saveBtn.disabled = true;
      const prevText = saveBtn.textContent;
      saveBtn.textContent = '保存中…';
      try {
        await C.saveConfig(payload);
        if (typeof C.setParam === 'function' && payload.default_moderation) {
          C.setParam('moderation', payload.default_moderation);
        }
        ST.closeSettings();
      } catch (err) {
        C.toast(`保存设置失败：${err.message || err}`, 'error');
      } finally {
        if (saveBtn.isConnected) {
          saveBtn.disabled = false;
          saveBtn.textContent = prevText;
        }
      }
    };
  }

  C.on('settings-open', render);
  C.on('config', refreshStatusBar);
})();
