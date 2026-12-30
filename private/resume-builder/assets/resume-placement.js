/* Resume Builder: drag sections between the sidebar and the main
   column (and reorder inside each column) so staff can balance the
   page when the sidebar is full and the white main column ends early.

   Placement state {sidebar:[ids], main:[ids]} is authoritative here.
   It is saved with the resume (collectResumeData -> sectionPlacement)
   and restored on load; old saves without it fall back to the default
   columns with their saved sectionOrder inside each column.
   Top-header templates (3/4/14/17) have no sidebar: every section
   renders in the main flow, drag only reorders, and the remembered
   placement returns when a sidebar template is chosen again.
   Declaration always stays last in the main column and is not
   draggable; photo/contact/personal details/name/title are fixed.
   Print/PDF and Copy Image follow the DOM; the Word export reads the
   same DOM columns, so moved sections land in the matching table cell.

   Loaded BEFORE resume_script_0gtt.js so draft restore can use it.
   The main script's template-layout handler runs first on a template
   change; this module then re-applies the remembered placement. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SIDEBAR_DEFAULT = [
    'prev-skills-container', 'prev-languages-container',
    'prev-hobbies-container', 'prev-strengths-container',
  ];
  const MAIN_DEFAULT = [
    'prev-summary-container', 'prev-education-container',
    'prev-experience-container', 'prev-projects-container',
    'prev-certifications-container', 'prev-achievements-container',
    'prev-references-container',
  ];
  const DECLARATION = 'prev-declaration-container';
  const MOVABLE = [...SIDEBAR_DEFAULT, ...MAIN_DEFAULT];
  const TOP_TEMPLATES = ['template-3', 'template-4', 'template-14', 'template-17', 'template-21', 'template-28'];

  let state = { sidebar: [...SIDEBAR_DEFAULT], main: [...MAIN_DEFAULT, DECLARATION] };

  const preview = () => $('resumePreview');
  const sidebarEl = () => document.querySelector('#resumePreview .resume-sidebar');
  const mainEl = () => document.querySelector('#resumePreview .resume-main');
  const isTopTemplate = () =>
    TOP_TEMPLATES.includes($('templateSelector')?.value || 'template-1');
  const columnOf = (id) =>
    state.sidebar.includes(id) ? 'sidebar' : state.main.includes(id) ? 'main' : '';

  function normalize(input) {
    const next = { sidebar: [], main: [] };
    const seen = new Set();
    if (input && typeof input === 'object') {
      ['sidebar', 'main'].forEach((col) => {
        (Array.isArray(input[col]) ? input[col] : []).forEach((id) => {
          if (MOVABLE.includes(id) && !seen.has(id)) { seen.add(id); next[col].push(id); }
        });
      });
    }
    MOVABLE.forEach((id) => {
      if (!seen.has(id)) next[SIDEBAR_DEFAULT.includes(id) ? 'sidebar' : 'main'].push(id);
    });
    next.main.push(DECLARATION); // always last in main
    return next;
  }

  /* Old saves: no sectionPlacement. Default columns, but keep the
     saved within-column order from sectionOrder when present. */
  function fromLegacyOrder(sectionOrder) {
    if (!Array.isArray(sectionOrder)) return normalize(null);
    const rank = (id) => {
      const i = sectionOrder.indexOf(id);
      return i === -1 ? sectionOrder.length + MOVABLE.indexOf(id) : i;
    };
    return normalize({
      sidebar: [...SIDEBAR_DEFAULT].sort((a, b) => rank(a) - rank(b)),
      main: [...MAIN_DEFAULT].sort((a, b) => rank(a) - rank(b)),
    });
  }

  function dressSection(el, parent) {
    const inSidebar = parent === sidebarEl();
    el.classList.toggle('sidebar-section', inSidebar);
    el.classList.toggle('content-section', !inSidebar);
    el.dataset.rbColumn = columnOf(el.id) || (inSidebar ? 'sidebar' : 'main');
    // Sidebar tag spacing is re-applied by the auto-fit code; a section
    // in the main column must not keep its old sidebar top margin.
    el.style.marginTop = '0px';
  }

  /* Render the remembered placement into the DOM. */
  function apply() {
    const side = sidebarEl(), main = mainEl();
    if (!side || !main) return;
    if (isTopTemplate()) {
      // One flow: main order, with sidebar-assigned sections after
      // Education (the long-standing top-template position).
      const merged = state.main.filter((id) => id !== DECLARATION);
      const anchor = merged.indexOf('prev-education-container') !== -1
        ? 'prev-education-container' : 'prev-summary-container';
      const at = merged.indexOf(anchor);
      merged.splice(at === -1 ? merged.length : at + 1, 0, ...state.sidebar);
      merged.push(DECLARATION);
      merged.forEach((id) => { const el = $(id); if (el) { main.appendChild(el); dressSection(el, main); } });
      // ID details (moved into main by the template handler) sit after
      // Education, as before; never above the summary.
      const idCards = $('prev-idcards-container');
      const edu = $('prev-education-container');
      if (idCards && idCards.parentElement === main && edu) edu.after(idCards);
    } else {
      state.sidebar.forEach((id) => { const el = $(id); if (el) { side.appendChild(el); dressSection(el, side); } });
      state.main.forEach((id) => { const el = $(id); if (el) { main.appendChild(el); dressSection(el, main); } });
    }
    ensureHandles();
  }

  function afterChange() {
    if (window.__rbFit && window.__rbFit.fit) window.__rbFit.fit();
    if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
    document.dispatchEvent(new CustomEvent('rb-placement-changed'));
  }

  /* Read placement back from the DOM after a drag / arrow move.
     In a top-header template the column assignment is kept and only
     the within-column order follows the merged flow. */
  function syncFromDom() {
    const side = sidebarEl(), main = mainEl();
    if (!side || !main) return;
    if (isTopTemplate()) {
      const flow = [...main.querySelectorAll(':scope > .content-section, :scope > .sidebar-section')]
        .map((el) => el.id).filter((id) => MOVABLE.includes(id));
      const keep = (col) => flow.filter((id) => columnOf(id) === col);
      const missing = (col, list) => state[col].filter((id) => !list.includes(id));
      const sidebar = keep('sidebar'), mainList = keep('main');
      state = normalize({
        sidebar: [...sidebar, ...missing('sidebar', sidebar)],
        main: [...mainList, ...missing('main', mainList)],
      });
    } else {
      const read = (parent) => [...parent.querySelectorAll(':scope > .content-section, :scope > .sidebar-section')]
        .map((el) => el.id).filter((id) => MOVABLE.includes(id));
      state = normalize({ sidebar: read(side), main: read(main) });
    }
    // Refresh column classes/attrs without disturbing DOM order.
    MOVABLE.concat(DECLARATION).forEach((id) => {
      const el = $(id);
      if (el && el.parentElement) dressSection(el, el.parentElement);
    });
    afterChange();
  }

  /* Toolbar button: move a section to the other column. Into main it
     lands below Summary (above Experience in the usual order); into
     the sidebar it goes after the existing sidebar sections. */
  function toggleColumn(id) {
    if (!MOVABLE.includes(id) || isTopTemplate()) return false;
    const el = $(id), side = sidebarEl(), main = mainEl();
    if (!el || !side || !main) return false;
    if (columnOf(id) === 'sidebar') {
      const summary = $('prev-summary-container');
      const experience = $('prev-experience-container');
      const declaration = $(DECLARATION);
      if (summary && summary.parentElement === main && summary !== el) summary.after(el);
      else if (experience && experience.parentElement === main) main.insertBefore(el, experience);
      else if (declaration) main.insertBefore(el, declaration);
      else main.appendChild(el);
    } else {
      side.appendChild(el);
    }
    syncFromDom();
    return true;
  }

  function restore(data) {
    state = data && data.sectionPlacement
      ? normalize(data.sectionPlacement)
      : fromLegacyOrder(data && data.sectionOrder);
    apply();
    document.dispatchEvent(new CustomEvent('rb-placement-changed'));
  }

  /* ---- Drag handles + HTML5 drag between/within columns ---- */
  const style = document.createElement('style');
  style.textContent = `
    #resumePreview .content-section,#resumePreview .sidebar-section{position:relative}
    .rb-drag-handle{position:absolute;top:2px;right:2px;width:22px;height:26px;z-index:5;
      border-radius:6px;cursor:grab;opacity:0;transition:opacity .15s;
      background:radial-gradient(circle at 7px 6px,currentColor 1.6px,transparent 1.7px),
        radial-gradient(circle at 15px 6px,currentColor 1.6px,transparent 1.7px),
        radial-gradient(circle at 7px 13px,currentColor 1.6px,transparent 1.7px),
        radial-gradient(circle at 15px 13px,currentColor 1.6px,transparent 1.7px),
        radial-gradient(circle at 7px 20px,currentColor 1.6px,transparent 1.7px),
        radial-gradient(circle at 15px 20px,currentColor 1.6px,transparent 1.7px);
      color:#2563eb}
    #resumePreview .resume-sidebar .rb-drag-handle{color:inherit}
    #resumePreview .content-section:hover>.rb-drag-handle,
    #resumePreview .sidebar-section:hover>.rb-drag-handle,
    #resumePreview [data-rb-design-selected]>.rb-drag-handle,
    .rb-drag-handle:focus-visible{opacity:.85}
    .rb-drag-handle:active{cursor:grabbing}
    #resumePreview .rb-dragging{opacity:.45}
    #resumePreview .rb-drop-before{box-shadow:inset 0 3px 0 #2563eb}
    #resumePreview .rb-drop-after{box-shadow:inset 0 -3px 0 #2563eb}
    @media print{.rb-drag-handle{display:none!important}
      #resumePreview .rb-dragging{opacity:1}
      #resumePreview .rb-drop-before,#resumePreview .rb-drop-after{box-shadow:none!important}}
  `;
  document.head.appendChild(style);

  function ensureHandles() {
    MOVABLE.forEach((id) => {
      const el = $(id);
      if (!el || el.querySelector(':scope > .rb-drag-handle')) return;
      const handle = document.createElement('span');
      handle.className = 'rb-drag-handle';
      handle.draggable = true;
      handle.tabIndex = 0;
      handle.setAttribute('role', 'button');
      handle.title = 'Drag to move this section (sidebar / main column)';
      handle.setAttribute('aria-label',
        'Drag to move section. Press Enter to move it to the other column.');
      el.appendChild(handle);
    });
  }

  let dragId = '';
  let dropTarget = null; // {el, before}
  let suppressClick = false;

  function clearIndicator() {
    preview()?.querySelectorAll('.rb-drop-before,.rb-drop-after')
      .forEach((n) => n.classList.remove('rb-drop-before', 'rb-drop-after'));
    dropTarget = null;
  }

  function sectionFromEvent(e) {
    const el = e.target.closest?.('#resumePreview .content-section, #resumePreview .sidebar-section');
    return el && (MOVABLE.includes(el.id) || el.id === DECLARATION) ? el : null;
  }

  function computeDrop(e) {
    const side = sidebarEl(), main = mainEl();
    const inSidebar = !isTopTemplate() && side && side.contains(e.target);
    const column = inSidebar ? side : main;
    if (!column) return null;
    let target = sectionFromEvent(e);
    if (target && target.id === dragId) return null;
    if (!target || target.parentElement !== column) {
      // Over fixed content or empty column space: drop at the end of
      // the column (before Declaration in main), or at the start when
      // hovering the fixed header/contact block.
      const sections = [...column.querySelectorAll(':scope > .content-section, :scope > .sidebar-section')]
        .filter((el) => MOVABLE.includes(el.id) || el.id === DECLARATION);
      if (!sections.length) return null;
      const first = sections[0];
      const overFixed = e.target.closest?.('.header-section,.contact-info,.profile-pic-container');
      if (overFixed) return { el: first, before: true };
      const lastMovable = [...sections].reverse().find((el) => el.id !== DECLARATION);
      if (column === main && $(DECLARATION)) return { el: $(DECLARATION), before: true };
      return lastMovable ? { el: lastMovable, before: false } : null;
    }
    const rect = target.getBoundingClientRect();
    let before = e.clientY < rect.top + rect.height / 2;
    if (target.id === DECLARATION) before = true; // declaration stays last
    return { el: target, before };
  }

  function initDrag() {
    const root = preview();
    if (!root) return;
    ensureHandles();
    root.addEventListener('dragstart', (e) => {
      const handle = e.target.closest?.('.rb-drag-handle');
      const section = handle && handle.closest('.content-section,.sidebar-section');
      if (!section || !MOVABLE.includes(section.id)) return;
      dragId = section.id;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragId); } catch (err) { /* older engines */ }
      try { e.dataTransfer.setDragImage(section, 24, 16); } catch (err) { /* optional */ }
      requestAnimationFrame(() => {
        if (dragId === section.id) section.classList.add('rb-dragging');
      });
    });
    root.addEventListener('dragover', (e) => {
      if (!dragId) return;
      const drop = computeDrop(e);
      clearIndicator();
      if (!drop) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropTarget = drop;
      drop.el.classList.add(drop.before ? 'rb-drop-before' : 'rb-drop-after');
    });
    root.addEventListener('dragleave', (e) => {
      if (dragId && !root.contains(e.relatedTarget)) clearIndicator();
    });
    root.addEventListener('drop', (e) => {
      if (!dragId) return;
      e.preventDefault();
      const dragged = $(dragId);
      const drop = dropTarget || computeDrop(e);
      clearIndicator();
      if (dragged && drop && drop.el !== dragged) {
        if (drop.before) drop.el.before(dragged);
        else drop.el.after(dragged);
        suppressClick = true;
        syncFromDom();
      }
      dragId = '';
    });
    root.addEventListener('dragend', () => {
      dragId = '';
      clearIndicator();
      root.querySelectorAll('.rb-dragging').forEach((n) => n.classList.remove('rb-dragging'));
      // If no click follows the drop, do not suppress a later real one.
      setTimeout(() => { suppressClick = false; }, 350);
    });
    // A drag must not also trigger click-to-select on release.
    root.addEventListener('click', (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);
    // Keyboard alternative on the handle itself.
    root.addEventListener('keydown', (e) => {
      const handle = e.target.closest?.('.rb-drag-handle');
      if (!handle || (e.key !== 'Enter' && e.key !== ' ')) return;
      const section = handle.closest('.content-section,.sidebar-section');
      if (section && toggleColumn(section.id)) e.preventDefault();
    });
    // Template switch: the main script's layout handler runs on the
    // select first; this bubble-phase listener then re-applies the
    // remembered placement for the new template.
    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'templateSelector') {
        apply();
        if (window.__rbFit && window.__rbFit.fit) window.__rbFit.fit();
        document.dispatchEvent(new CustomEvent('rb-placement-changed'));
      }
    });
  }

  window.__rbPlacement = {
    get: () => JSON.parse(JSON.stringify(state)),
    restore,
    apply,
    syncFromDom,
    toggleColumn,
    columnOf,
    isTopTemplate,
    movable: [...MOVABLE],
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDrag, { once: true });
  } else {
    initDrag();
  }
})();
