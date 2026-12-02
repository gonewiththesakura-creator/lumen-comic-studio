/* ==========================================================================
   Lumen Studio · 提示词工具 features/prompt-tools.js
   挂载点：#promptEditBody + 覆盖 STUDIO.actions (copyPrompt/applyPrompt/editPrompt/reverse)
   ========================================================================== */
(() => {
  'use strict';
  const C = window.CORE;
  const ST = window.STUDIO;
  if (!C || !ST) return;

  const $ = (id) => document.getElementById(id);
  const esc = C.esc;

  // 模块加载时即声明接管编辑词弹窗，阻止外壳渲染过渡版
  const editRootInit = $('promptEditBody');
  if (editRootInit) editRootInit.dataset.owner = 'feature';

  function findItem(filename) {
    if (!filename) return null;
    const hit = C.galleryByName(filename);
    if (hit) return hit;
    if (typeof ST.sortedGallery === 'function') {
      return ST.sortedGallery().find((g) => g.filename === filename) || null;
    }
    return null;
  }

  function loadMiniThumb(img, url) {
    if (!img || !url) return;
    if (typeof ST.setThumbImg === 'function' && ST.setThumbImg(img, url)) return;
    if (typeof ST.thumb === 'function') {
      ST.thumb(url, 2).then((u) => {
        if (!img.isConnected) return;
        img.onload = () => img.classList.add('on');
        img.src = u;
      }).catch(() => {});
    }
  }

  function applyTextToStage(text) {
    const clean = String(text || '').trim();
    if (!clean) {
      C.toast('该图暂无提示词，可先使用「反推词」生成并保存', 'error');
      return false;
    }
    ST.setPrompt(clean);
    ST.go('stage');
    ST.focusComposer();

    let synced = false;
    C.emit('mixer-sync', {
      prompt: clean,
      onResult(matchedCount) {
        if (synced) return;
        synced = true;
        if (matchedCount > 0) {
          C.toast(`已套用提示词，并在混搭器同步勾选了 ${matchedCount} 个选项`);
        } else {
          C.toast('已套用提示词到创作台输入框');
        }
      },
    });
    if (!synced) {
      // 如果 mixer 尚未完成同步响应（或异步加载中），兜底给出提示
      setTimeout(() => {
        if (!synced) {
          synced = true;
          C.toast('已套用提示词到创作台输入框');
        }
      }, 120);
    }
    return true;
  }

  /* ---------------- 编辑提示词弹窗（#promptEditBody） ---------------- */
  function renderPromptEdit({ filename, item } = {}) {
    const root = $('promptEditBody');
    if (!root) return;
    root.dataset.owner = 'feature';

    const target = item || findItem(filename);
    if (!target) return;
    const fn = target.filename || filename;

    const metaParts = [];
    if (target.size) metaParts.push(target.size);
    if (target.file_size) metaParts.push(C.fmtBytes(Number(target.file_size)));
    if (target.created_at) metaParts.push(String(target.created_at).slice(0, 16));

    root.innerHTML = `
      <div class="modal__body">
        <div class="fx-pe-meta">
          <img class="fx-pe-thumb" id="fxPeThumb" alt="" />
          <div class="fx-pe-info">
            <div class="fx-pe-file" title="${esc(fn)}">${esc(fn)}</div>
            <div class="fx-pe-sub mono">${metaParts.map((p) => `<span>${esc(p)}</span>`).join('')}</div>
          </div>
        </div>
        <div class="field">
          <label for="promptEditText">提示词内容（支持编辑保存、就地反推、填入生图框或直接入队）</label>
          <textarea class="textarea fx-pe-ta" id="promptEditText" spellcheck="false"
            placeholder="此处可输入或编辑该图片对应的完整提示词…">${esc(target.prompt || '')}</textarea>
        </div>
      </div>
      <div class="modal__foot fx-pe-foot">
        <div class="fx-pe-foot-grp">
          <button class="btn btn--sm" type="button" id="btnPromptEditCopy">${ST.ic('copy')}复制</button>
          <button class="btn btn--sm" type="button" id="btnPromptEditReverse">${ST.ic('reverse')}反推</button>
          <button class="btn btn--sm" type="button" id="btnPromptEditToInput">${ST.ic('apply')}填入生图框</button>
          <button class="btn btn--sm" type="button" id="btnPromptEditRun">${ST.ic('spark')}直接入队</button>
        </div>
        <div class="fx-pe-foot-grp">
          <button class="btn btn--ghost" type="button" id="btnPromptEditCancel" data-close>取消</button>
          <button class="btn btn--primary" type="button" id="btnPromptEditSave">保存</button>
        </div>
      </div>
    `;

    loadMiniThumb($('fxPeThumb'), target.url);

    const ta = $('promptEditText');
    setTimeout(() => { if (ta && ta.isConnected) ta.focus(); }, 30);

    $('btnPromptEditCopy').onclick = () => {
      const txt = ta.value.trim();
      if (!txt) { C.toast('提示词为空', 'error'); return; }
      C.copy(txt);
    };

    const revBtn = $('btnPromptEditReverse');
    revBtn.onclick = async () => {
      if (C.LIVE && !C.isConnected()) {
        C.toast('请先配置网关与 API Key', 'error');
        ST.openSettings();
        return;
      }
      revBtn.disabled = true;
      const origHTML = revBtn.innerHTML;
      revBtn.textContent = '反推中…';
      try {
        const reversed = await C.reversePrompt(fn);
        if (!ta.isConnected) return;
        ta.value = reversed || '';
        ta.focus();
        C.toast('已反推并写入编辑框，可微调后保存');
      } catch (err) {
        C.toast(`反推失败：${err.message || err}`, 'error');
      } finally {
        if (revBtn.isConnected) {
          revBtn.disabled = false;
          revBtn.innerHTML = origHTML;
        }
      }
    };

    $('btnPromptEditToInput').onclick = () => {
      const txt = ta.value.trim();
      if (!txt) { C.toast('提示词为空', 'error'); return; }
      ST.closePromptEdit();
      applyTextToStage(txt);
    };

    $('btnPromptEditRun').onclick = () => {
      const txt = ta.value.trim();
      if (!txt) { C.toast('提示词为空', 'error'); return; }
      const job = C.enqueue(txt);
      if (job) {
        ST.closePromptEdit();
        C.toast('已直接加入生成队列');
      }
    };

    const saveBtn = $('btnPromptEditSave');
    saveBtn.onclick = async () => {
      const newPrompt = ta.value.trim();
      saveBtn.disabled = true;
      const prevText = saveBtn.textContent;
      saveBtn.textContent = '保存中…';
      try {
        await C.updatePrompt(fn, newPrompt);
        ST.closePromptEdit();
        C.toast('已保存提示词修改');
      } catch (err) {
        C.toast(`保存失败：${err.message || err}`, 'error');
      } finally {
        if (saveBtn.isConnected) {
          saveBtn.disabled = false;
          saveBtn.textContent = prevText;
        }
      }
    };
  }

  C.on('prompt-edit-open', renderPromptEdit);

  /* ---------------- 独立反推词弹窗 ---------------- */
  async function runReverseModal(fn) {
    const item = findItem(fn);
    if (!item) { C.toast('未找到对应图片', 'error'); return; }
    if (C.LIVE && !C.isConnected()) {
      C.toast('请先配置网关与 API Key', 'error');
      ST.openSettings();
      return;
    }

    const modal = ST.openModal(`
      <div class="modal__head">
        <h2>反推提示词</h2>
        <span class="grow"></span>
        <button class="icon-btn" type="button" data-close title="关闭 Esc">${ST.ic('x')}</button>
      </div>
      <div class="modal__body" id="fxRvBody">
        <div class="fx-pe-meta">
          <img class="fx-pe-thumb" id="fxRvThumb" alt="" />
          <div class="fx-pe-info">
            <div class="fx-pe-file" title="${esc(item.filename)}">${esc(item.filename)}</div>
            <div class="fx-pe-sub mono">
              ${item.size ? `<span>${esc(item.size)}</span>` : ''}
              ${item.file_size ? `<span>${esc(C.fmtBytes(Number(item.file_size)))}</span>` : ''}
            </div>
          </div>
        </div>
        <div id="fxRvStage">
          <div class="empty">
            ${ST.ic('reverse')}
            <b>正在看图反推…</b>
            <small>由文本模型读图生成，通常需要 10–30 秒</small>
          </div>
        </div>
      </div>
    `, { wide: true });

    loadMiniThumb($('fxRvThumb'), item.url);

    const execReverse = async () => {
      const stage = modal.querySelector('#fxRvStage');
      const oldFoot = modal.querySelector('.modal__foot');
      if (oldFoot) oldFoot.remove();
      if (stage) {
        stage.innerHTML = `<div class="empty">${ST.ic('reverse')}<b>正在看图反推…</b><small>由文本模型读图生成，通常需要 10–30 秒</small></div>`;
      }
      try {
        const text = await C.reversePrompt(fn);
        if (!modal.isConnected) return;
        stage.innerHTML = `
          <div class="field">
            <label for="fxRvText">反推结果（可编辑后再保存或套用）</label>
            <textarea class="textarea" id="fxRvText" style="min-height:240px" spellcheck="false">${esc(text || '')}</textarea>
          </div>`;
        modal.insertAdjacentHTML('beforeend', `
          <div class="modal__foot">
            <button class="btn btn--ghost" type="button" data-close>关闭</button>
            <button class="btn" type="button" id="fxRvCopy">${ST.ic('copy')}复制</button>
            <button class="btn" type="button" id="fxRvSave">保存为此图提示词</button>
            <button class="btn btn--primary" type="button" id="fxRvApply">${ST.ic('apply')}套用到输入框</button>
          </div>`);

        const rvTa = $('fxRvText');
        $('fxRvCopy').onclick = () => {
          const val = rvTa.value.trim();
          if (!val) { C.toast('提示词为空', 'error'); return; }
          C.copy(val);
        };
        $('fxRvApply').onclick = () => {
          const val = rvTa.value.trim();
          if (!val) { C.toast('提示词为空', 'error'); return; }
          ST.closeModal();
          applyTextToStage(val);
        };
        const rvSave = $('fxRvSave');
        rvSave.onclick = async () => {
          const val = rvTa.value.trim();
          rvSave.disabled = true;
          rvSave.textContent = '保存中…';
          try {
            await C.updatePrompt(fn, val);
            ST.closeModal();
            C.toast('已保存为此图提示词');
          } catch (err) {
            C.toast(`保存失败：${err.message || err}`, 'error');
            if (rvSave.isConnected) {
              rvSave.disabled = false;
              rvSave.textContent = '保存为此图提示词';
            }
          }
        };
      } catch (err) {
        if (!modal.isConnected) return;
        stage.innerHTML = `<div class="empty">
          ${ST.ic('x')}
          <b>反推失败</b>
          <small>${esc(err.message || String(err))}</small>
          <button class="btn btn--sm" type="button" id="fxRvRetry" style="margin-top:8px">${ST.ic('retry')}重试</button>
        </div>`;
        const retryBtn = $('fxRvRetry');
        if (retryBtn) retryBtn.onclick = execReverse;
      }
    };

    execReverse();
  }

  /* ---------------- 覆盖 STUDIO.actions（保留 continueFrom / download） ---------------- */
  if (ST.actions) {
    ST.actions.copyPrompt = (fn) => {
      const it = findItem(fn);
      const txt = it && String(it.prompt || '').trim();
      if (!txt) {
        C.toast('该图暂无提示词，可先使用「反推词」生成', 'error');
        return;
      }
      C.copy(txt);
    };

    ST.actions.applyPrompt = (fn) => {
      const it = findItem(fn);
      if (!it) return;
      applyTextToStage(it.prompt || '');
    };

    ST.actions.editPrompt = (fn) => {
      ST.openPromptEdit(fn);
    };

    ST.actions.reverse = (fn) => {
      runReverseModal(fn);
    };
  }
})();
