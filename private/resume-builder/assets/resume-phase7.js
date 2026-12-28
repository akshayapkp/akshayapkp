/* Resume Builder Phase 7: one-page A4 auto-fit + page status.
   Auto-fit scales font/spacing down (readable floor 58%) so the CV
   fits a single A4 page. If content still flows to page 2, a clear
   editor warning shows (never printed on the CV). */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const A4_H = 1122.5; // 297mm at 96dpi
  const MIN_SCALE = 0.58;
  let autoFit = true;
  let currentScale = 1;
  let applying = false;

  const style = document.createElement('style');
  style.textContent = `
    #rbFitBar{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;width:100%;box-sizing:border-box;
      margin:.5rem 0;padding:.55rem .8rem;border-radius:12px;font-size:.82rem;
      background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;transition:all .3s ease}
    #rbFitBar.warn{background:#fef2f2;border-color:#fecaca;color:#991b1b}
    #rbFitBar button{border:1px solid #6ee7b7;background:#fff;color:#065f46;border-radius:999px;
      padding:.28rem .75rem;cursor:pointer;font-weight:800;font-size:.78rem}
    #rbFitBar.warn button{border-color:#fca5a5;color:#991b1b}
    #rbFitBar button.active{background:#059669;color:#fff;border-color:#059669}
    #rbFitBar.warn button.active{background:#dc2626;border-color:#dc2626}
    #rbPageStatus{font-weight:800}
    @media print{#rbFitBar{display:none!important}}
  `;
  document.head.appendChild(style);

  function previewHeight(preview) {
    return Math.max(preview.scrollHeight || 0, preview.offsetHeight || 0);
  }

  function applyScale(preview, scale) {
    currentScale = scale;
    preview.style.setProperty('--rb-fit-scale', String(scale));
    preview.style.setProperty('--rb-fit-lh', String(1.15 + 0.3 * scale));
    preview.style.setProperty('--rb-fit-space', String(Math.pow(scale, 2)));
    // Section margins follow the design setting, scaled by fit.
    const design = (window.__rbDesign && window.__rbDesign.get) ? window.__rbDesign.get() : null;
    const baseMargin = design && typeof design.allMargin === 'number' ? design.allMargin : 16;
    const sections = (design && design.sections) || {};
    const keyById = {
      'prev-summary-container':'summary','prev-education-container':'education',
      'prev-experience-container':'experience','prev-projects-container':'projects',
      'prev-skills-container':'skills','prev-languages-container':'languages',
      'prev-hobbies-container':'hobbies','prev-strengths-container':'strengths',
      'prev-certifications-container':'certifications','prev-achievements-container':'achievements',
      'prev-references-container':'references','prev-declaration-container':'declaration'
    };
    const space = Math.pow(scale, 2);
    [['prev-skills-container',32],['prev-languages-container',24],['prev-hobbies-container',24],['prev-strengths-container',24]]
      .forEach(([id, base]) => { const n = $(id);
        if (n && n.classList.contains('sidebar-section')) n.style.marginTop = Math.round(base * space) + 'px'; });
    preview.querySelectorAll('.content-section,.sidebar-section').forEach((node) => {
      const key = keyById[node.id];
      const extra = key && sections[key] ? (sections[key].bottom || 0) : 0;
      node.style.marginBottom = Math.max(2, Math.round((baseMargin + extra) * Math.pow(scale, 2))) + 'px';
    });
  }

  function fit() {
    const preview = $('resumePreview');
    if (!preview || applying) return null;
    applying = true;
    try {
      let scale = 1;
      if (autoFit) {
        // Step down until one page or the readable floor.
        for (scale = 1; scale > MIN_SCALE; scale = Math.round((scale - 0.02) * 100) / 100) {
          applyScale(preview, scale);
          if (previewHeight(preview) <= A4_H + 4) break;
        }
        if (scale <= MIN_SCALE) { scale = MIN_SCALE; applyScale(preview, scale); }
      } else {
        applyScale(preview, 1);
        scale = 1;
      }
      const h = previewHeight(preview);
      const pages = Math.max(1, Math.ceil((h - 4) / A4_H));
      const fits = h <= A4_H + 4;
      updateBar(fits, pages, scale);
      return { fits, pages, scale, height: h };
    } finally { applying = false; }
  }

  function updateBar(fits, pages, scale) {
    const bar = $('rbFitBar');
    if (!bar) return;
    const status = $('rbPageStatus');
    const pct = Math.round(scale * 100);
    bar.classList.toggle('warn', !fits);
    if (status) {
      status.textContent = fits
        ? '✓ 1 page (A4)' + (scale < 1 ? ' — auto-fit ' + pct + '%' : '')
        : '⚠️ Content goes to page 2 (' + pages + ' pages) — reduce content or font size';
    }
    const warn = $('rbPageWarn');
    if (warn) {
      warn.textContent = fits ? '' : '⚠ Page 2';
      warn.style.display = fits ? 'none' : 'inline';
    }
  }

  function init() {
    const controls = document.querySelector('.editor-controls');
    if (controls && !$('rbFitBar')) {
      const bar = document.createElement('div');
      bar.id = 'rbFitBar';
      bar.innerHTML = '<span id="rbPageStatus" role="status" aria-live="polite">✓ 1 page (A4)</span>' +
        '<button type="button" id="rbFitToggle" class="active" title="Automatically shrink font/spacing so the CV fits one A4 page">Fit to 1 Page: ON</button>' +
        '<span style="opacity:.85">Keeps the CV on one A4 page. Extra content shows a page 2 warning.</span>';
      controls.appendChild(bar);
      $('rbFitToggle').addEventListener('click', () => {
        autoFit = !autoFit;
        const btn = $('rbFitToggle');
        btn.textContent = 'Fit to 1 Page: ' + (autoFit ? 'ON' : 'OFF');
        btn.classList.toggle('active', autoFit);
        fit();
      });
    }
    let timer = null;
    const schedule = () => { clearTimeout(timer); timer = setTimeout(fit, 250); };
    document.addEventListener('input', schedule);
    document.addEventListener('change', schedule);
    document.addEventListener('resume-builder-data-loaded', schedule);
    setInterval(fit, 2500);
    fit();
  }

  window.__rbFit = {
    fit,
    setAuto: (on) => { autoFit = !!on; return fit(); },
    state: () => ({ autoFit, scale: currentScale }),
    A4_H, MIN_SCALE
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
