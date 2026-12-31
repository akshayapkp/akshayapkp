/* Resume Builder Phase 3 extras: Trust Blue editor, template thumbnails,
   preview zoom/fit, one-page warning, completeness meter, section
   reorder/rename, undo row-delete, History duplicate/date-filter/undo.
   Loaded after resume_script_0gtt.js and resume-enhancements.js. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => (window.escapeResumeHtml ? window.escapeResumeHtml(v) : String(v ?? ''));

  const style = document.createElement('style');
  style.textContent = `
    :root{--accent:#2563eb;--accent2:#1d4ed8}
    .header{background:linear-gradient(120deg,#1e3a8a,#2563eb 55%,#0ea5e9)!important;color:#fff}
    /* Title must stay fully readable on the blue bar: cancel the
       gradient-clipped transparent text from the base stylesheet. */
    .header .logo-section h1{color:#fff!important;background:none!important;
      -webkit-background-clip:initial!important;background-clip:initial!important;
      -webkit-text-fill-color:#fff!important;white-space:nowrap}
    /* Badge: translucent pill with visible white text (was light
       background + white text = blank white oval). */
    .header .center-badge{color:#fff!important;background:rgba(255,255,255,.16)!important;
      border:1px solid rgba(255,255,255,.35)!important;white-space:nowrap}
    .header .center-badge:hover{background:rgba(255,255,255,.26)!important}
    .header .header-actions{color:rgba(255,255,255,.92);font-size:.8rem;min-width:0}
    .header .header-content{flex-wrap:nowrap}
    .header .logo-section{flex-wrap:nowrap;min-width:0}
    @media(max-width:1100px){.header .header-actions{display:none}}
    @media(max-width:640px){.header .center-badge{display:none}}
    .form-section{transition:box-shadow .25s ease,transform .25s ease;animation:rbFadeUp .45s ease both}
    .form-section:hover{box-shadow:0 10px 28px rgba(37,99,235,.14);transform:translateY(-1px)}
    @keyframes rbFadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    .primary-btn{background:linear-gradient(120deg,#2563eb,#0ea5e9)!important;border:none;color:#fff}
    input:focus,select:focus,textarea:focus{outline:2px solid rgba(37,99,235,.45);outline-offset:1px;border-color:#2563eb!important}
    .preview-panel{justify-content:flex-start!important;overflow:auto!important;padding:3.2rem 1rem 2rem!important;background:radial-gradient(circle at 30% 20%,#f8fafc 0%,#e2e8f0 60%,#cbd5e1 100%)!important}
    .preview-scale-wrapper{transform-origin:top left!important;margin:0 auto!important}
    #rbZoomBar{position:absolute;top:.6rem;left:50%;transform:translateX(-50%);z-index:50;display:flex;gap:.35rem;align-items:center;background:rgba(255,255,255,.95);border-radius:999px;padding:.35rem .6rem;box-shadow:0 8px 24px rgba(15,23,42,.25);font-size:.78rem;white-space:nowrap}
    #rbZoomBar button{border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;border-radius:999px;padding:.25rem .65rem;cursor:pointer;font-weight:700}
    #rbZoomBar button.active{background:#2563eb;color:#fff}
    #rbPageWarn{color:#b45309;font-weight:700;display:none}
    .preview-panel-wrap{position:relative;flex:1;display:flex;min-width:0}
    #rbCompleteness{margin:.5rem 0;width:100%;box-sizing:border-box;padding:.6rem .8rem;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;font-size:.8rem;color:#1e3a8a}
    #rbCompletenessBar{height:8px;background:#dbeafe;border-radius:999px;overflow:hidden;margin:.35rem 0}
    #rbCompletenessFill{height:100%;background:linear-gradient(90deg,#2563eb,#0ea5e9);border-radius:999px;transition:width .4s ease}
    .rb-thumb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:14px}
    .rb-thumb{border:2px solid #e2e8f0;border-radius:12px;padding:8px;background:#fff;cursor:pointer;text-align:center;transition:all .2s}
    .rb-thumb:hover{border-color:#2563eb;transform:translateY(-2px);box-shadow:0 10px 22px rgba(37,99,235,.18)}
    .rb-thumb.active{border-color:#2563eb;background:#eff6ff}
    .rb-thumb-page{height:150px;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;display:flex;background:#fff;margin-bottom:6px}
    .rb-thumb-side{width:34%;padding:8px 6px}
    .rb-thumb-main{flex:1;padding:8px 7px}
    .rb-thumb-top{height:26%;width:100%}
    .rb-line{height:5px;border-radius:3px;background:#cbd5e1;margin:5px 0}
    .rb-line.dark{background:#64748b}.rb-line.short{width:55%}
    .rb-thumb-name{font-size:.72rem;font-weight:700;color:#334155;line-height:1.25}
    .rb-move-btns{display:inline-flex;gap:2px;margin-left:8px;vertical-align:middle}
    .rb-move-btns button{border:1px solid #bfdbfe;background:linear-gradient(180deg,#fff,#eff6ff);color:#1d4ed8;border-radius:8px;width:26px;height:26px;cursor:pointer;font-size:.75rem;line-height:1;transition:all .15s}.rb-move-btns button:hover{background:#2563eb;color:#fff;transform:translateY(-1px)}
    #rbUndoBar{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:4000;background:#1e293b;color:#fff;border-radius:12px;padding:.7rem 1rem;display:none;gap:.8rem;align-items:center;box-shadow:0 14px 34px rgba(0,0,0,.3);font-size:.85rem}
    #rbUndoBar button{background:#2563eb;color:#fff;border:none;border-radius:8px;padding:.35rem .8rem;cursor:pointer;font-weight:700}
    .template-1 .sidebar-section h4,.template-7 .sidebar-section h4,.template-8 .sidebar-section h4,.template-9 .sidebar-section h4,.template-10 .sidebar-section h4,.template-12 .sidebar-section h4{color:#fff!important;border-color:rgba(255,255,255,.4)!important}
    @media print{#rbZoomBar,#rbUndoBar,#rbCompleteness{display:none!important}}
  `;
  document.head.appendChild(style);

  /* ---------- Undo bar (shared) ---------- */
  const undoBar = document.createElement('div');
  undoBar.id = 'rbUndoBar';
  undoBar.innerHTML = '<span id="rbUndoMsg"></span><button type="button" id="rbUndoBtn">Undo</button>';
  document.body.appendChild(undoBar);
  let undoTimer = null, undoAction = null;
  window.__rbShowUndo = (message, action) => {
    $('rbUndoMsg').textContent = message;
    undoAction = action;
    undoBar.style.display = 'flex';
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undoBar.style.display = 'none'; undoAction = null; }, 7000);
  };
  $('rbUndoBtn').addEventListener('click', () => {
    if (undoAction) undoAction();
    undoBar.style.display = 'none'; undoAction = null;
  });

  /* ---------- Undo row delete ---------- */
  const listPreviewType = { contactList:'contact', guardianList:'guardian', idCardsList:'idcard',
    educationList:'edu', experienceList:'exp', projectsList:'proj', languagesList:'lang', referencesList:'ref',
    certificationsList:'cert', achievementsList:'ach' };
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('.remove-btn');
    if (!btn || btn.closest('#historyListContainer')) return;
    const row = btn.closest('.dynamic-item');
    if (!row || !row.parentElement) return;
    const parent = row.parentElement, next = row.nextElementSibling, clone = row.cloneNode(true);
    const listId = parent.id;
    setTimeout(() => {
      if (row.isConnected) return;
      window.__rbShowUndo('Row deleted.', () => {
        if (next && next.parentElement === parent) parent.insertBefore(clone, next);
        else parent.appendChild(clone);
        const type = listPreviewType[listId];
        if (type && window.updateDynamicPreview) window.updateDynamicPreview(type);
        if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
      });
    }, 0);
  }, true);

  function init() {
    /* ---------- Preview zoom / fit + one-page warning ---------- */
    const panel = document.querySelector('.preview-panel');
    const wrapper = document.querySelector('.preview-scale-wrapper');
    const preview = $('resumePreview');
    if (panel && wrapper && preview && !$('rbZoomBar')) {
      const wrap = document.createElement('div');
      wrap.className = 'preview-panel-wrap';
      panel.parentElement.insertBefore(wrap, panel);
      wrap.appendChild(panel);
      panel.style.flex = '1';
      const bar = document.createElement('div');
      bar.id = 'rbZoomBar';
      bar.innerHTML = '<strong>Preview</strong>' +
        '<button type="button" data-zoom="fit">Fit</button>' +
        '<button type="button" data-zoom="0.6">60%</button>' +
        '<button type="button" data-zoom="0.75">75%</button>' +
        '<button type="button" data-zoom="1">100%</button>' +
        '<span id="rbPageWarn"></span>';
      wrap.appendChild(bar);
      const A4_W = 793.7, A4_H = 1122.5;
      const applyZoom = (scale) => {
        wrapper.style.transform = 'scale(' + scale + ')';
        wrapper.style.width = (A4_W * scale) + 'px';
        const h = preview.offsetHeight || A4_H;
        wrapper.style.height = (h * scale) + 'px';
        bar.querySelectorAll('button').forEach(b =>
          b.classList.toggle('active', b.dataset.zoom === String(scale) || (b.dataset.zoom === 'fit' && scale === 'fit')));
      };
      let currentZoom = 'fit';
      const doZoom = (value) => {
        currentZoom = value;
        if (value === 'fit') {
          const avail = Math.max(320, panel.clientWidth - 40);
          // Screen-fit: Fit shows the whole A4 CV (width AND
          // height) at 1366x768; 60/75/100% still zoom larger.
          const availH = Math.max(320, panel.clientHeight - 84);
          const pageH = preview.offsetHeight || A4_H;
          applyZoom(Math.min(1, avail / A4_W, availH / pageH));
          bar.querySelector('[data-zoom="fit"]').classList.add('active');
        } else applyZoom(parseFloat(value));
      };
      bar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-zoom]');
        if (btn) doZoom(btn.dataset.zoom);
      });
      window.addEventListener('resize', () => { if (currentZoom === 'fit') doZoom('fit'); });
      doZoom('fit');
      setInterval(() => {
        // Page-count warning is owned by resume-phase7.js (auto-fit).
        if (currentZoom === 'fit') doZoom('fit');
      }, 1500);
    }

    /* ---------- Completeness meter ---------- */
    const controls = document.querySelector('.editor-controls');
    if (controls && !$('rbCompleteness')) {
      const box = document.createElement('div');
      box.id = 'rbCompleteness';
      box.innerHTML = '<strong id="rbCompletenessText">Resume completeness</strong>' +
        '<div id="rbCompletenessBar"><div id="rbCompletenessFill" style="width:0%"></div></div>' +
        '<span id="rbCompletenessMissing"></span>';
      controls.appendChild(box);
      const val = (sel) => document.querySelector(sel)?.value.trim() || '';
      const update = () => {
        const checks = [
          ['Name', !!val('input[data-preview="prev-name"]')],
          ['Job title', !!val('input[data-preview="prev-title"]')],
          ['Mobile', Array.from(document.querySelectorAll('.contact-num')).some(i => i.value.trim())],
          ['Email', !!val('input[data-preview="prev-email"]')],
          ['Summary', val('#summaryInput').length >= 40],
          ['Skills', !!val('#skills')],
          ['Education', Array.from(document.querySelectorAll('.edu-degree')).some(i => i.value.trim())],
          ['Experience', Array.from(document.querySelectorAll('.exp-title')).some(i => i.value.trim())],
          ['Languages', Array.from(document.querySelectorAll('.lang-name')).some(i => i.value.trim())],
          ['Photo', !!($('prev-photo')?.getAttribute('src'))],
        ];
        const done = checks.filter(c => c[1]).length;
        const pct = Math.round(done / checks.length * 100);
        $('rbCompletenessFill').style.width = pct + '%';
        $('rbCompletenessText').textContent = 'Resume completeness: ' + pct + '%';
        const missing = checks.filter(c => !c[1]).map(c => c[0]);
        $('rbCompletenessMissing').textContent = missing.length ? 'Missing: ' + missing.join(', ') : 'All key details added ✓';
      };
      document.addEventListener('input', update);
      document.addEventListener('change', update);
      setInterval(update, 2000);
      update();
    }

    /* ---------- Template thumbnails ---------- */
    const templateSelect = $('templateSelector');
    if (templateSelect && !$('rbTemplatesBtn')) {
      const colours = {
        'template-1':'#1e293b','template-2':'#e5e7eb','template-3':'#ffffff','template-4':'#93c5fd',
        'template-11':'#0d9488','template-13':'#5b1220','template-14':'#4f46e5','template-15':'#166534',
        'template-16':'#122a5e','template-17':'#111827','template-19':'#e7dcc0','template-21':'#ffffff',
        'template-22':'#111827','template-24':'#123a52','template-25':'#e9e2ee','template-27':'#e5e7eb',
        'template-28':'#dbe4ee','template-30':'#b79aa4','template-31':'#ffffff','template-32':'#0f5f5a',
        'template-33':'#f7f2e7','template-34':'#111827','template-35':'#bfdbfe','template-36':'#1d4ed8'
      };
      const btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'rbTemplatesBtn'; btn.className = 'secondary-btn';
      btn.innerHTML = '<i class="fas fa-th-large"></i> Templates';
      templateSelect.closest('label')?.after(btn);
      const modal = document.createElement('div');
      modal.className = 'modal'; modal.id = 'rbTemplateModal';
      modal.innerHTML = '<div class="modal-content" style="width:820px;max-width:95%;max-height:90vh;overflow:auto">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem">' +
        '<h3 style="margin:0">Choose a template</h3>' +
        '<button type="button" id="rbTemplateClose" style="background:none;border:none;font-size:1.2rem;cursor:pointer">×</button></div>' +
        '<input type="search" id="rbTemplateSearch" placeholder="Search templates (e.g. ATS, serif, card)..." aria-label="Search templates" style="width:100%;box-sizing:border-box;margin-bottom:.6rem">' +
        '<div id="rbTemplateFilters" style="display:flex;gap:.4rem;flex-wrap:wrap;margin-bottom:.8rem">' +
        ['all','new','ats','sidebar','top','light','dark'].map(f =>
          '<button type="button" class="secondary-btn" data-tfilter="' + f + '" style="padding:4px 12px;font-size:.78rem;text-transform:capitalize">' + (f === 'ats' ? 'ATS' : f) + '</button>').join('') +
        '<span id="rbTemplateCount" style="align-self:center;font-size:.78rem;color:#64748b"></span></div>' +
        '<div class="rb-thumb-grid" id="rbThumbGrid"></div></div>';
      document.body.appendChild(modal);
      const lines = (dark) => '<div class="rb-line dark short"></div><div class="rb-line"></div><div class="rb-line"></div><div class="rb-line short"></div><div class="rb-line"></div><div class="rb-line"></div>';
      let thumbFilter = 'all';
      const renderThumbs = () => {
        const query = ($('rbTemplateSearch')?.value || '').trim().toLowerCase();
        const shown = Array.from(templateSelect.options).filter(opt => {
          const tags = (opt.dataset.tags || '') + ' ' + opt.textContent.toLowerCase();
          return (thumbFilter === 'all' || tags.split(' ').includes(thumbFilter)) &&
            (!query || tags.includes(query));
        });
        const count = $('rbTemplateCount');
        if (count) count.textContent = shown.length + ' of ' + templateSelect.options.length + ' templates';
        $('rbThumbGrid').innerHTML = (shown.length ? shown : []).map(opt => {
          const colour = colours[opt.value] || '#334155';
          const topLayout = ['template-3','template-4','template-14','template-17','template-21','template-28','template-31','template-33'].includes(opt.value);
          const page = topLayout
            ? '<div style="display:flex;flex-direction:column;width:100%"><div class="rb-thumb-top" style="background:' + colour + '"></div><div class="rb-thumb-main">' + lines() + '</div></div>'
            : '<div class="rb-thumb-side" style="background:' + colour + '">' + lines() + '</div><div class="rb-thumb-main">' + lines() + '</div>';
          return '<button type="button" class="rb-thumb' + (opt.value === templateSelect.value ? ' active' : '') +
            '" data-template="' + esc(opt.value) + '"><div class="rb-thumb-page">' + page + '</div>' +
            '<div class="rb-thumb-name">' + esc(opt.textContent.trim()) +
            ((opt.dataset.tags || '').includes('new') ? ' <span style="color:#059669">● NEW</span>' : '') +
            ((opt.dataset.tags || '').includes('ats') ? ' <span style="color:#2563eb">● ATS</span>' : '') +
            '</div></button>';
        }).join('') || '<p style="grid-column:1/-1;color:#64748b">No template matches. Clear the search or pick All.</p>';
      };
      modal.addEventListener('input', (e) => { if (e.target.id === 'rbTemplateSearch') renderThumbs(); });
      modal.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-tfilter]');
        if (chip) { thumbFilter = chip.dataset.tfilter; renderThumbs(); }
      });
      btn.addEventListener('click', () => { renderThumbs(); modal.style.display = 'flex'; });
      $('rbTemplateClose').addEventListener('click', () => { modal.style.display = 'none'; });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.style.display = 'none';
        const card = e.target.closest('.rb-thumb');
        if (card) {
          templateSelect.value = card.dataset.template;
          templateSelect.dispatchEvent(new Event('change', { bubbles: true }));
          modal.style.display = 'none';
          if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
        }
      });
    }

    /* ---------- Section reorder + rename ---------- */
    const sectionMap = [
      ['Professional Summary','prev-summary-container'], ['Skills','prev-skills-container'],
      ['Languages','prev-languages-container'], ['Hobbies','prev-hobbies-container'],
      ['Strengths','prev-strengths-container'], ['Education','prev-education-container'],
      ['Professional Experience','prev-experience-container'], ['Projects','prev-projects-container'],
      ['References','prev-references-container'], ['Declaration','prev-declaration-container'],
      ['Certifications','prev-certifications-container'], ['Achievements','prev-achievements-container'],
    ];
    document.querySelectorAll('#bioDataForm .form-section').forEach(section => {
      const heading = section.querySelector('h3');
      if (!heading || section.querySelector('.rb-move-btns')) return;
      const match = sectionMap.find(([label]) => heading.textContent.includes(label));
      if (!match) return;
      const containerId = match[1];
      const btns = document.createElement('span');
      btns.className = 'rb-move-btns';
      btns.innerHTML = '<button type="button" title="Move section up" aria-label="Move section up" data-move="-1">↑</button>' +
        '<button type="button" title="Move section down" aria-label="Move section down" data-move="1">↓</button>' +
        '<button type="button" title="Rename heading in resume" aria-label="Rename heading in resume" data-rename="1">✎</button>';
      heading.appendChild(btns);
      btns.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const previewSection = $(containerId);
        if (e.target.dataset.rename) {
          const h4 = previewSection?.querySelector('h4');
          if (!h4) return;
          window.__rbPrompt({ title: 'Rename heading', label: 'Heading text in the resume:', value: h4.textContent.trim(), icon: '✎' }).then((name) => {
          if (name && name.trim()) {
            h4.textContent = name.trim().toUpperCase();
            if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
          }
          });
          return;
        }
        const dir = parseInt(e.target.dataset.move || '0', 10);
        if (!dir) return;
        const sibling = dir < 0 ? section.previousElementSibling : section.nextElementSibling;
        if (sibling && sibling.classList.contains('form-section')) {
          if (dir < 0) section.parentElement.insertBefore(section, sibling);
          else section.parentElement.insertBefore(sibling, section);
        }
        if (previewSection && previewSection.parentElement &&
            previewSection.id !== 'prev-declaration-container') {
          const sib = dir < 0 ? previewSection.previousElementSibling : previewSection.nextElementSibling;
          if (sib && sib.id !== 'prev-declaration-container' &&
              (sib.classList.contains('content-section') || sib.classList.contains('sidebar-section'))) {
            if (dir < 0) previewSection.parentElement.insertBefore(previewSection, sib);
            else previewSection.parentElement.insertBefore(sib, previewSection);
            // Keep saved sidebar/main placement in step with the DOM.
            if (window.__rbPlacement) window.__rbPlacement.syncFromDom();
          }
        }
        if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
      });
    });

    /* ---------- History: duplicate, date filter, undo delete ---------- */
    const historyList = $('historyListContainer');
    const historySearch = $('historySearchInput');
    if (historyList && historySearch && !$('rbHistoryDateFilter')) {
      const filter = document.createElement('select');
      filter.id = 'rbHistoryDateFilter';
      filter.style.cssText = 'margin-top:.5rem;width:100%';
      filter.innerHTML = '<option value="0">All dates</option><option value="1">Today</option>' +
        '<option value="7">Last 7 days</option><option value="30">Last 30 days</option>';
      historySearch.after(filter);
      const applyFilter = () => {
        const days = parseInt(filter.value, 10);
        historyList.querySelectorAll('tbody tr').forEach(row => {
          if (!days) { row.style.display = ''; return; }
          const text = row.children[3]?.textContent.trim() || '';
          const when = Date.parse(text.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'));
          row.style.display = (!isNaN(when) && (Date.now() - when) <= days * 864e5) ? '' : 'none';
        });
      };
      filter.addEventListener('change', applyFilter);
      const enhanceRows = () => {
        historyList.querySelectorAll('tbody tr').forEach(row => {
          if (row.dataset.rbEnhanced) return;
          row.dataset.rbEnhanced = '1';
          const openBtn = row.querySelector('button[onclick*="loadResumeById"]');
          const idMatch = openBtn?.getAttribute('onclick')?.match(/'([^']+)'/);
          if (!idMatch) return;
          const id = idMatch[1];
          const cell = row.children[row.children.length - 1];
          const dup = document.createElement('button');
          dup.type = 'button'; dup.className = 'secondary-btn';
          dup.style.cssText = 'padding:4px 10px;font-size:0.78rem;margin-right:4px';
          dup.innerHTML = '<i class="fas fa-copy"></i> Duplicate';
          dup.addEventListener('click', async () => {
            dup.disabled = true;
            try {
              const got = await (await fetch('/api/resume-builder?action=get&id=' + encodeURIComponent(id), { credentials: 'same-origin' })).json();
              if (!got.success) throw new Error(got.message || 'Load failed');
              const saved = await (await fetch('/api/resume-builder', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ id: null, data: got.data })
              })).json();
              if (!saved.success) throw new Error(saved.message || 'Duplicate failed');
              dup.textContent = 'Duplicated ✓';
              $('historyBtn')?.click();
            } catch (err) { window.__rbToast && window.__rbToast('Could not duplicate: ' + err.message, 'error'); dup.disabled = false; }
          });
          const printBtn = document.createElement('button');
          printBtn.type = 'button'; printBtn.className = 'secondary-btn';
          printBtn.style.cssText = 'padding:4px 10px;font-size:0.78rem;margin-right:4px';
          printBtn.innerHTML = '<i class="fas fa-print"></i> Reprint';
          printBtn.addEventListener('click', async () => {
            if (window.loadResumeById) await window.loadResumeById(id);
            setTimeout(() => $('downloadPdfBtn')?.click(), 350);
          });
          cell.prepend(printBtn); cell.prepend(dup);
        });
        applyFilter();
      };
      new MutationObserver(enhanceRows).observe(historyList, { childList: true, subtree: true });
    }
    // Undo delete: wrap deleteResumeById to back up data first.
    if (window.deleteResumeById && !window.__rbDeleteWrapped) {
      window.__rbDeleteWrapped = true;
      const originalDelete = window.deleteResumeById;
      window.deleteResumeById = async function (id) {
        let backup = null;
        try {
          const got = await (await fetch('/api/resume-builder?action=get&id=' + encodeURIComponent(id), { credentials: 'same-origin' })).json();
          if (got.success) backup = got.data;
        } catch (e) {}
        await originalDelete(id);
        if (backup) {
          window.__rbShowUndo('Resume deleted.', async () => {
            try {
              await fetch('/api/resume-builder', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ id: null, data: backup })
              });
              $('historyBtn')?.click();
            } catch (e) { window.__rbToast && window.__rbToast('Could not restore the resume.', 'error'); }
          });
        }
      };
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
