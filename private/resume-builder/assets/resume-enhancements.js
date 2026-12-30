/* Resume Builder: editable suggestion lists for common fields.
   Load this file AFTER resume_script_0gtt.js.

   Why a custom dropdown instead of native <datalist>: a native datalist
   filters its options by the input's CURRENT value, so a field already
   filled by category Auto Fill (e.g. qualification "SSLC", a chosen
   University/Board) offers no alternatives on click — staff had to delete
   the row and add a fresh empty one to get the list back. This dropdown
   always opens the FULL list on click/focus, filters only while typing,
   and still allows free-text custom values. Event delegation means rows
   created later (Add Education, category Auto Fill replacing innerHTML,
   saved-resume/draft load rebuilding rows) work with no re-binding. */
(() => {
  const storeKey = 'resume-builder-custom-suggestions-v1';
  const educationStoreKey = 'resume-builder-education-suggestions';

  const lists = {
    marital: ['Married', 'Unmarried', 'Divorced', 'Widowed', 'Separated'],
    country: ['India', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'United Kingdom', 'United States', 'Canada', 'Australia', 'Germany', 'Singapore', 'Malaysia'],
    skill: ['Communication', 'Customer Service', 'MS Office', 'Excel', 'Tally', 'Data Entry', 'Typing', 'Accounting', 'Sales', 'HTML', 'CSS', 'JavaScript', 'React', 'PHP', 'Python', 'Photoshop'],
    language: ['English', 'Malayalam', 'Hindi', 'Arabic', 'Tamil', 'Urdu', 'Kannada', 'Telugu', 'Bengali', 'French', 'German'],
    hobby: ['Reading', 'Travelling', 'Music', 'Sports', 'Cooking', 'Photography', 'Drawing', 'Gardening', 'Movies', 'Volunteering'],
    education: ['SSLC', 'Plus Two', 'VHSE', 'ITI', 'Diploma', 'Bachelor Degree', 'BCom', 'BBA', 'BSc', 'BA', 'BCA', 'BTech', 'Master Degree', 'MCom', 'MBA', 'MSc', 'MA', 'MCA', 'MTech', 'PhD'],
    board: [],
    semester: [],
    job: ['Salesman', 'Sales Executive', 'Accountant', 'Cashier', 'Teacher', 'Office Assistant', 'Data Entry Operator', 'Customer Service Executive', 'Receptionist', 'Driver', 'Electrician', 'Plumber', 'Nurse', 'Chef', 'Store Keeper', 'Computer Operator']
  };

  // Suggestion contents already declared as <datalist> in the page are kept
  // as source data and merged in (degree list, Kerala universities/boards,
  // semester list, the long job-title list).
  const datalistFor = {
    education: 'resumeDegreeOptions',
    board: 'resumeUniversityOptions',
    semester: 'resumeSemesterOptions',
    job: 'resumeJobTitleOptions'
  };

  const custom = () => {
    try { return JSON.parse(localStorage.getItem(storeKey) || '{}'); }
    catch { return {}; }
  };

  const savedEducation = () => {
    try { return JSON.parse(localStorage.getItem(educationStoreKey) || '{"degrees":[],"schools":[]}'); }
    catch { return { degrees: [], schools: [] }; }
  };

  const optionsFor = key => {
    const fromDatalist = datalistFor[key]
      ? Array.from(document.getElementById(datalistFor[key])?.querySelectorAll('option') || []).map(option => option.value)
      : [];
    const saved = savedEducation();
    const fromSavedEducation = key === 'education' ? (saved.degrees || [])
      : key === 'board' ? (saved.schools || []) : [];
    const seen = new Set();
    return [...(lists[key] || []), ...fromDatalist, ...fromSavedEducation, ...(custom()[key] || [])]
      .map(value => String(value || '').trim())
      .filter(value => {
        if (!value) return false;
        const lower = value.toLowerCase();
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });
  };

  const saveCustom = (key, rawValue, splitOnComma) => {
    const values = (splitOnComma ? String(rawValue || '').split(',') : [String(rawValue || '')])
      .map(value => value.trim()).filter(Boolean);
    if (!values.length) return;
    const known = new Set(optionsFor(key).map(value => value.toLowerCase()));
    const additions = values.filter(value => !known.has(value.toLowerCase()));
    if (!additions.length) return;
    const saved = custom();
    saved[key] = [...(saved[key] || []), ...additions];
    try { localStorage.setItem(storeKey, JSON.stringify(saved)); } catch { /* storage full/blocked: suggestions still work */ }
  };

  // Field -> suggestion list. `multi` fields are comma-separated: picking
  // replaces only the segment being typed, never the whole field.
  // Guardian relation (.g-rel) is a hidden input with its own menu — skipped.
  const fieldConfig = input => {
    if (!input || input.tagName !== 'INPUT' || input.type === 'hidden') return null;
    if (input.matches('#educationList .edu-degree')) return { key: 'education', multi: false };
    if (input.matches('#educationList .edu-school')) return { key: 'board', multi: false };
    if (input.matches('#educationList .edu-date')) return { key: 'semester', multi: false };
    if (input.matches('input[data-preview="prev-title"], #experienceList .exp-title')) return { key: 'job', multi: false };
    if (input.matches('#languagesList .lang-name')) return { key: 'language', multi: false };
    if (input.matches('input[data-preview="prev-marital"]')) return { key: 'marital', multi: false };
    if (input.matches('input[data-preview="prev-nationality"]')) return { key: 'country', multi: false };
    if (input.id === 'skills') return { key: 'skill', multi: true };
    if (input.id === 'hobbies') return { key: 'hobby', multi: true };
    return null;
  };

  const prepare = input => {
    // Drop the native datalist so its value-filtered popup cannot compete.
    if (input.hasAttribute('list')) input.removeAttribute('list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-haspopup', 'listbox');
    if (!input.hasAttribute('aria-expanded')) input.setAttribute('aria-expanded', 'false');
  };

  const style = document.createElement('style');
  style.textContent = `
    .rb-suggest-menu{position:fixed;z-index:99999;overflow-y:auto;background:#fff;color:#0f172a;
      border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 14px 36px rgba(15,23,42,.22);
      padding:5px;box-sizing:border-box;font-family:inherit}
    .rb-suggest-menu[hidden]{display:none}
    .rb-suggest-option{display:block;width:100%;box-sizing:border-box;border:0;background:transparent;
      color:inherit;text-align:left;padding:8px 10px;border-radius:7px;font:inherit;font-size:13.5px;
      line-height:1.35;cursor:pointer;white-space:normal;overflow-wrap:anywhere}
    .rb-suggest-option.rb-active{background:#e0f2fe;color:#075985}
    .rb-suggest-option.rb-current{font-weight:700}
    .rb-suggest-empty{padding:9px 10px;color:#64748b;font-size:13px}
    @media (prefers-color-scheme:dark){
      .rb-suggest-menu{background:#1e293b;color:#f1f5f9;border-color:#475569}
      .rb-suggest-option.rb-active{background:#0c4a6e;color:#e0f2fe}
      .rb-suggest-empty{color:#94a3b8}
    }
    body.dark .rb-suggest-menu,[data-theme="dark"] .rb-suggest-menu{background:#1e293b;color:#f1f5f9;border-color:#475569}
    body.dark .rb-suggest-option.rb-active,[data-theme="dark"] .rb-suggest-option.rb-active{background:#0c4a6e;color:#e0f2fe}`;
  document.head.appendChild(style);

  const menu = document.createElement('div');
  menu.className = 'rb-suggest-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  document.body.appendChild(menu);

  let activeInput = null;
  let activeConfig = null;
  let visibleOptions = [];
  let highlightIndex = -1;
  let suppressOpen = false; // while dispatching input/change for a picked option

  const queryFor = (input, config) => {
    const raw = config.multi ? (input.value.split(',').pop() || '') : input.value;
    return raw.trim().toLowerCase();
  };

  const positionMenu = () => {
    if (!activeInput || menu.hidden) return;
    if (!activeInput.isConnected) { closeMenu(); return; }
    const rect = activeInput.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 230), window.innerWidth - 16);
    menu.style.width = width + 'px';
    menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    if (spaceBelow < 190 && spaceAbove > spaceBelow) {
      const maxHeight = Math.min(290, spaceAbove);
      menu.style.maxHeight = maxHeight + 'px';
      menu.style.top = Math.max(8, rect.top - Math.min(menu.scrollHeight, maxHeight) - 5) + 'px';
    } else {
      menu.style.maxHeight = Math.min(290, Math.max(120, spaceBelow)) + 'px';
      menu.style.top = (rect.bottom + 5) + 'px';
    }
  };

  const setHighlight = (index, scroll = true) => {
    highlightIndex = index;
    menu.querySelectorAll('.rb-suggest-option').forEach((option, i) => {
      option.classList.toggle('rb-active', i === index);
      option.setAttribute('aria-selected', i === index ? 'true' : 'false');
      if (scroll && i === index) option.scrollIntoView({ block: 'nearest' });
    });
  };

  function closeMenu() {
    menu.hidden = true;
    if (activeInput) activeInput.setAttribute('aria-expanded', 'false');
    activeInput = null;
    activeConfig = null;
    visibleOptions = [];
    highlightIndex = -1;
  }

  const selectOption = value => {
    if (!activeInput || !activeConfig) return;
    const input = activeInput;
    const config = activeConfig;
    if (config.multi) {
      const parts = input.value.split(',').map(part => part.trim());
      parts[parts.length - 1] = value;
      input.value = parts.filter(Boolean).join(', ');
    } else {
      input.value = value;
    }
    saveCustom(config.key, value, false);
    closeMenu();
    suppressOpen = true;
    try {
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      suppressOpen = false;
    }
    // No input.focus() here: focus never left the field (option mousedown is
    // prevented / Enter keeps focus), and re-focusing would reopen the menu.
  };

  const openMenu = (input, showAll) => {
    const config = fieldConfig(input);
    if (!config) return;
    prepare(input);
    activeInput = input;
    activeConfig = config;
    const query = showAll ? '' : queryFor(input, config);
    visibleOptions = optionsFor(config.key)
      .filter(value => !query || value.toLowerCase().includes(query));
    if (!visibleOptions.length) { closeMenu(); return; }
    const current = config.multi ? '' : input.value.trim().toLowerCase();
    menu.replaceChildren(...visibleOptions.map((value, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'rb-suggest-option' + (value.toLowerCase() === current ? ' rb-current' : '');
      option.dataset.value = value;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = value;
      option.addEventListener('mousedown', event => {
        event.preventDefault();
        selectOption(value);
      });
      option.addEventListener('mouseenter', () => setHighlight(index));
      return option;
    }));
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    positionMenu();
    const currentIndex = visibleOptions.findIndex(value => value.toLowerCase() === current);
    // Highlight the current value without scrolling: the list opens at the
    // top so staff see the full list from the start.
    setHighlight(currentIndex, false);
  };

  // Delegation: covers initial rows, Add-row buttons, Auto Fill innerHTML
  // replacement and saved-resume/draft row rebuilds alike.
  document.addEventListener('mousedown', event => {
    const config = fieldConfig(event.target);
    if (config) {
      prepare(event.target); // before any native popup could appear
    } else if (!menu.contains(event.target)) {
      closeMenu();
    }
  }, true);

  document.addEventListener('focusin', event => {
    if (fieldConfig(event.target)) openMenu(event.target, true);
  });

  document.addEventListener('click', event => {
    if (fieldConfig(event.target)) openMenu(event.target, true);
  });

  document.addEventListener('input', event => {
    // Only filter while staff are actually typing in the field; programmatic
    // fills (Auto Fill, AI skills) dispatch input too and must not pop open.
    if (!suppressOpen && fieldConfig(event.target) && document.activeElement === event.target) {
      openMenu(event.target, false);
    }
  });

  document.addEventListener('keydown', event => {
    const config = fieldConfig(event.target);
    if (!config) return;
    if (event.key === 'Escape') {
      if (!menu.hidden) { closeMenu(); event.preventDefault(); }
      return;
    }
    if (event.key === 'Tab') { closeMenu(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (menu.hidden || activeInput !== event.target) {
        openMenu(event.target, true);
        if (!menu.hidden && highlightIndex < 0) setHighlight(0);
        return;
      }
      const next = event.key === 'ArrowDown'
        ? Math.min(visibleOptions.length - 1, highlightIndex + 1)
        : Math.max(0, highlightIndex - 1);
      setHighlight(next);
      return;
    }
    if (event.key === 'Enter') {
      if (!menu.hidden && activeInput === event.target && highlightIndex >= 0) {
        event.preventDefault();
        selectOption(visibleOptions[highlightIndex]);
      } else {
        saveCustom(config.key, event.target.value, config.multi);
      }
    }
  });

  document.addEventListener('change', event => {
    const config = fieldConfig(event.target);
    if (config) saveCustom(config.key, event.target.value, config.multi);
  });
  document.addEventListener('blur', event => {
    const config = fieldConfig(event.target);
    if (config) saveCustom(config.key, event.target.value, config.multi);
  }, true);

  window.addEventListener('resize', positionMenu);
  window.addEventListener('scroll', positionMenu, true);

  const setup = () => {
    document.querySelectorAll(
      '#educationList .edu-degree, #educationList .edu-school, #educationList .edu-date, ' +
      '#experienceList .exp-title, #languagesList .lang-name, ' +
      'input[data-preview="prev-title"], input[data-preview="prev-marital"], ' +
      'input[data-preview="prev-nationality"], #skills, #hobbies'
    ).forEach(prepare);

    const nationality = document.querySelector('input[data-preview="prev-nationality"]');
    if (nationality && !nationality.value.trim()) {
      nationality.value = 'India';
      nationality.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const countryLabel = nationality?.closest('.form-group')?.querySelector('label');
    if (countryLabel) countryLabel.textContent = 'Country / Nationality';
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();


// Resume Builder profile photo: keep the same crop controls as Passport Photo Creator.
(() => {
  const input = document.getElementById('photoInput');
  if (!input || input.dataset.rectCropReady) return;
  input.dataset.rectCropReady = 'true';

  let overlay = null, source = null, originalSource = null, canvas = null, ctx = null;
  let rect = null, ratio = null, rotation = 0, view = null, drag = null;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const fit = (r = ratio) => {
    if (!source) return;
    const w = Math.min(source.width * .9, r ? source.height * .9 * r : source.width * .9);
    const h = r ? w / r : source.height * .9;
    rect = { x: (source.width - w) / 2, y: (source.height - h) / 2, w, h };
    draw();
  };

  const buttonStyle = 'padding:9px 10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#334155;font-size:12px;font-weight:700;cursor:pointer';
  const ratios = [
    { label: 'Free Size', value: null },
    { label: '1:1', value: 1 },
    { label: '7:9 (35×45)', value: 7 / 9 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:3', value: 4 / 3 }
  ];

  function build() {
    overlay = document.createElement('div');
    overlay.id = 'resumeRectCrop';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000000;background:rgba(15,23,42,.78);display:flex;align-items:center;justify-content:center;padding:10px;font-family:Arial,sans-serif;box-sizing:border-box;';
    // Fit-first: dialog fills the screen height, canvas flexes,
    // controls compact/wrap — no scrollbar at 1366/1536/1920/phone.
    overlay.innerHTML = `<style>
      #resumeRectCrop .rc-dialog{width:min(100%,1000px);height:calc(100dvh - 20px);max-height:calc(100dvh - 20px);display:flex;flex-direction:column;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 25px 80px #0006;box-sizing:border-box}
      #resumeRectCrop .rc-body{display:grid;grid-template-columns:minmax(0,1fr) 245px;grid-template-rows:minmax(0,1fr);gap:12px;padding:14px;overflow:hidden;min-height:0;flex:1}
      #resumeRectCrop .rc-canvas{width:100%;height:100%;min-height:0;display:block;background:#e2e8f0;border-radius:12px;touch-action:none}
      #resumeRectCrop .rc-rot{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:8px}
      #resumeRectCrop .rc-rot [data-reset-rotation]{grid-column:1/-1}
      #resumeRectCrop .rc-aside{display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;overflow:hidden}
      @media (max-width:720px){
        #resumeRectCrop .rc-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:8px;padding:10px}
        #resumeRectCrop .rc-aside{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        #resumeRectCrop .rc-wide{grid-column:1/-1}
        #resumeRectCrop .rc-hint{display:none}
        #resumeRectCrop .rc-head-sub{display:none}
        #resumeRectCrop .rc-rot{grid-template-columns:1fr 1fr 1fr}
        #resumeRectCrop .rc-rot [data-reset-rotation]{grid-column:auto}
      }
    </style><div class="rc-dialog">
      <header style="padding:12px 16px;background:linear-gradient(110deg,#0369a1,#0891b2);color:white;display:flex;justify-content:space-between;align-items:center;gap:12px;flex:none"><div><strong style="font-size:19px">Crop Photo</strong><div class="rc-head-sub" style="font-size:12px;margin-top:3px;opacity:.9">Drag the crop box to move it; drag its handles to resize.</div></div><button type="button" data-cancel style="font-size:24px;color:white;background:transparent;border:0;cursor:pointer">×</button></header>
      <div class="rc-body">
        <canvas class="rc-canvas"></canvas>
        <aside class="rc-aside">
          <section class="rc-wide" style="padding:10px 12px;border-radius:12px;background:#f8fafc"><strong style="font-size:14px;color:#0f172a">Shape</strong><div data-ratios style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div><p data-ratio-hint class="rc-hint" style="font-size:11px;color:#64748b;line-height:1.5;margin:8px 0 0">Free Size: drag any rectangle — corners and edges both work.</p></section>
          <section class="rc-wide" style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:12px"><div style="display:flex;justify-content:space-between;align-items:center"><strong style="font-size:14px;color:#0f172a">Fine rotation</strong><strong data-angle style="font-size:14px;color:#0f172a">0°</strong></div><p class="rc-hint" style="font-size:11px;color:#64748b;margin:4px 0 8px">Each click rotates the photo by exactly 1°.</p>
            <div class="rc-rot"><button type="button" data-rotate-left style="${buttonStyle}">↶ Rotate Left</button><button type="button" data-rotate-right style="${buttonStyle}">↷ Rotate Right</button><button type="button" data-reset-rotation style="${buttonStyle}">Reset Rotation</button></div>
          </section>
          <button type="button" data-reset-box style="${buttonStyle};width:100%">Reset box</button>
          <button type="button" data-skip style="${buttonStyle};width:100%;border-style:dashed">Skip crop: use full photo</button>
          <p data-error class="rc-wide" style="display:none;color:#b91c1c;font-size:12px;margin:0"></p>
        </aside>
      </div>
      <footer style="padding:12px 16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;gap:10px;flex:none"><button type="button" data-cancel style="${buttonStyle};padding:10px 18px">Cancel</button><button type="button" data-done style="padding:10px 20px;border:0;border-radius:10px;background:#0e7490;color:white;font-weight:bold;cursor:pointer;flex:1;max-width:340px">Done — Use Photo</button></footer></div>`;
    document.body.appendChild(overlay);
    canvas = overlay.querySelector('canvas');
    ctx = canvas.getContext('2d');

    overlay.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', cancel));
    overlay.querySelector('[data-reset-box]').addEventListener('click', () => fit(ratio));
    overlay.querySelector('[data-reset-rotation]').addEventListener('click', resetRotation);
    overlay.querySelector('[data-rotate-left]').addEventListener('click', () => rotateBy(-1));
    overlay.querySelector('[data-rotate-right]').addEventListener('click', () => rotateBy(1));
    overlay.querySelector('[data-skip]').addEventListener('click', applyFull);
    overlay.querySelector('[data-done]').addEventListener('click', apply);

    const ratioContainer = overlay.querySelector('[data-ratios]');
    ratios.forEach(item => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = item.label; b.dataset.ratioValue = item.value === null ? 'free' : String(item.value);
      b.style.cssText = buttonStyle;
      b.addEventListener('click', () => {
        ratio = item.value;
        ratioContainer.querySelectorAll('button').forEach(x => {
          const active = x === b;
          x.style.borderColor = active ? '#0891b2' : '#cbd5e1';
          x.style.background = active ? '#ecfeff' : '#fff';
          x.style.color = active ? '#155e75' : '#334155';
        });
        overlay.querySelector('[data-ratio-hint]').textContent = ratio ? 'Shape is locked. Use the corners to resize, or tap Free Size for any shape.' : 'Free Size: drag any rectangle — corners and edges both work.';
        fit(ratio);
      });
      ratioContainer.appendChild(b);
    });

    canvas.addEventListener('pointerdown', e => {
      if (!rect || !source) return;
      const p = point(e), reach = 22 * (window.devicePixelRatio || 1) / view.scale;
      const handles = [
        { x: rect.x, y: rect.y, id: 'tl' }, { x: rect.x + rect.w, y: rect.y, id: 'tr' },
        { x: rect.x + rect.w, y: rect.y + rect.h, id: 'br' }, { x: rect.x, y: rect.y + rect.h, id: 'bl' },
        { x: rect.x + rect.w / 2, y: rect.y, id: 't' }, { x: rect.x + rect.w, y: rect.y + rect.h / 2, id: 'r' },
        { x: rect.x + rect.w / 2, y: rect.y + rect.h, id: 'b' }, { x: rect.x, y: rect.y + rect.h / 2, id: 'l' }
      ];
      const hit = handles.find(h => Math.hypot(p.x - h.x, p.y - h.y) < reach && (['tl','tr','br','bl'].includes(h.id) || !ratio));
      if (hit) drag = { type: hit.id, start: p, rect: { ...rect } };
      else if (p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h) drag = { type: 'move', start: p, rect: { ...rect } };
      if (drag) { canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag || !source) return;
      const p = point(e), r = drag.rect;
      if (drag.type === 'move') {
        rect = { ...r, x: clamp(r.x + p.x - drag.start.x, 0, source.width - r.w), y: clamp(r.y + p.y - drag.start.y, 0, source.height - r.h) };
      } else {
        const right = drag.type.includes('r'), bottom = drag.type.includes('b');
        if (drag.type.length === 2) {
          const ax = right ? r.x : r.x + r.w, ay = bottom ? r.y : r.y + r.h;
          const maxW = right ? source.width - ax : ax, maxH = bottom ? source.height - ay : ay;
          let w = Math.max(24, (right ? 1 : -1) * (p.x - ax)), h = Math.max(24, (bottom ? 1 : -1) * (p.y - ay));
          if (ratio) { w = Math.min(Math.max(w, h * ratio), maxW, maxH * ratio); h = w / ratio; }
          else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
          rect = { x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h };
        } else if (!ratio) {
          const next = { ...r };
          if (drag.type === 'l') { const x = clamp(p.x, 0, r.x + r.w - 24); next.w = r.x + r.w - x; next.x = x; }
          if (drag.type === 'r') next.w = clamp(p.x, r.x + 24, source.width) - r.x;
          if (drag.type === 't') { const y = clamp(p.y, 0, r.y + r.h - 24); next.h = r.y + r.h - y; next.y = y; }
          if (drag.type === 'b') next.h = clamp(p.y, r.y + 24, source.height) - r.y;
          rect = next;
        }
      }
      draw();
    });
    ['pointerup','pointercancel'].forEach(t => canvas.addEventListener(t, () => { drag = null; }));
  }

  function point(e) {
    const b = canvas.getBoundingClientRect(), f = canvas.width / Math.max(1, b.width);
    return { x: ((e.clientX - b.left) * f - view.x) / view.scale, y: ((e.clientY - b.top) * f - view.y) / view.scale };
  }

  function draw() {
    if (!source || !canvas || !ctx) return;
    const b = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(b.width * dpr)), h = Math.max(1, Math.round(b.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const scale = Math.min(w / source.width, h / source.height), dw = source.width * scale, dh = source.height * scale;
    const x = (w - dw) / 2, y = (h - dh) / 2;
    view = { x, y, scale };
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, w, h); ctx.drawImage(source, x, y, dw, dh);
    if (!rect) return;
    const rx = x + rect.x * scale, ry = y + rect.y * scale, rw = rect.w * scale, rh = rect.h * scale;
    ctx.fillStyle = 'rgba(15,23,42,.55)';
    ctx.fillRect(x, y, dw, ry - y); ctx.fillRect(x, ry + rh, dw, y + dh - ry - rh);
    ctx.fillRect(x, ry, rx - x, rh); ctx.fillRect(rx + rw, ry, x + dw - rx - rw, rh);
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = dpr; ctx.beginPath();
    for (let i = 1; i < 3; i++) { ctx.moveTo(rx + rw * i / 3, ry); ctx.lineTo(rx + rw * i / 3, ry + rh); ctx.moveTo(rx, ry + rh * i / 3); ctx.lineTo(rx + rw, ry + rh * i / 3); }
    ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr; ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0e7490'; ctx.lineWidth = 2.5 * dpr;
    const handles = [{x:rx,y:ry},{x:rx+rw,y:ry},{x:rx+rw,y:ry+rh},{x:rx,y:ry+rh}];
    if (!ratio) handles.push({x:rx+rw/2,y:ry},{x:rx+rw,y:ry+rh/2},{x:rx+rw/2,y:ry+rh},{x:rx,y:ry+rh/2});
    handles.forEach(p => { ctx.beginPath(); ctx.arc(p.x,p.y,7*dpr,0,Math.PI*2); ctx.fill(); ctx.stroke(); });
  }

  function updateAngle() {
    const angle = overlay?.querySelector('[data-angle]');
    if (angle) angle.textContent = rotation + '°';
    const reset = overlay?.querySelector('[data-reset-rotation]');
    if (reset) { reset.disabled = rotation === 0; reset.style.opacity = rotation === 0 ? '.45' : '1'; }
  }

  function rotateBy(degrees) {
    if (!originalSource) return;
    const next = ((rotation + degrees) % 360 + 360) % 360, radians = next * Math.PI / 180;
    const c = Math.abs(Math.cos(radians)), sn = Math.abs(Math.sin(radians));
    const outW = Math.max(1, Math.ceil(originalSource.width * c + originalSource.height * sn));
    const outH = Math.max(1, Math.ceil(originalSource.width * sn + originalSource.height * c));
    let rotated = originalSource;
    if (next !== 0) {
      rotated = document.createElement('canvas'); rotated.width = outW; rotated.height = outH;
      const rc = rotated.getContext('2d');
      if (!rc) return;
      rc.translate(outW / 2, outH / 2); rc.rotate(radians);
      rc.drawImage(originalSource, -originalSource.width / 2, -originalSource.height / 2);
    }
    source = rotated; rotation = next; fit(ratio); updateAngle();
  }

  function resetRotation() {
    if (!originalSource) return;
    source = originalSource; rotation = 0; fit(ratio); updateAngle();
  }

  function outputData(full) {
    if (!source) return null;
    const x = full ? 0 : rect.x, y = full ? 0 : rect.y;
    const w = full ? source.width : rect.w, h = full ? source.height : rect.h;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(w)); out.height = Math.max(1, Math.round(h));
    const outCtx = out.getContext('2d');
    if (!outCtx) throw new Error('Could not prepare this photo.');
    outCtx.fillStyle = '#ffffff'; outCtx.fillRect(0, 0, out.width, out.height);
    outCtx.drawImage(source, x, y, w, h, 0, 0, out.width, out.height);
    return out.toDataURL('image/jpeg', .96);
  }

  function finish(full) {
    try {
      const data = outputData(full);
      const photo = document.getElementById('prev-photo'), wrap = document.getElementById('wrap-photo');
      if (data && photo && wrap) { photo.src = data; wrap.style.display = 'block'; photo.dataset.position = '50% 50%'; }
      overlay?.remove(); overlay = null; source = null; originalSource = null; rect = null; input.value = '';
    } catch (err) {
      const el = overlay?.querySelector('[data-error]');
      if (el) { el.textContent = err.message || 'Could not crop this photo.'; el.style.display = 'block'; }
    }
  }
  function apply() { finish(false); }
  function applyFull() { finish(true); }
  function cancel() { overlay?.remove(); overlay = null; source = null; originalSource = null; rect = null; input.value = ''; }

  input.addEventListener('change', e => {
    const file = input.files && input.files[0];
    if (!file) return;
    e.stopImmediatePropagation();
    if (!file.type.startsWith('image/')) { window.__rbToast && window.__rbToast('Please select an image file.', 'error'); input.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        originalSource = document.createElement('canvas');
        originalSource.width = img.naturalWidth; originalSource.height = img.naturalHeight;
        originalSource.getContext('2d').drawImage(img, 0, 0);
        source = originalSource; rotation = 0;
        // Free Size default (Irfan, 2026-12-30): any rectangle; the
        // chosen photo shape (circle 1:1 / 3:4) is one tap away and
        // the resume output still fits the photo into that shape.
        ratio = null;
        if (!overlay) build();
        fit(ratio); updateAngle(); overlay.style.display = 'flex';
        const wanted = overlay.querySelector('[data-ratios] button[data-ratio-value="free"]');
        wanted?.click();
      };
      img.onerror = () => window.__rbToast && window.__rbToast('Could not open this image.', 'error');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }, true);

  window.addEventListener('resize', () => { if (overlay && source) draw(); });
})();
// Profile photo shape and position controls for Resume Builder preview.
(() => {
  const setupProfilePhotoControls = () => {
    const shape = document.getElementById('profilePhotoShape');
    const photo = document.getElementById('prev-photo');
    const wrap = document.getElementById('wrap-photo');
    if (!shape || !photo || !wrap || shape.dataset.ready) return;
    shape.dataset.ready = 'true';
    let dragging = false, startX = 0, startY = 0, startPosX = 50, startPosY = 50;
    const clamp = (v) => Math.max(0, Math.min(100, v));
    const preview = document.getElementById('resumePreview');
    const removeBtn = document.getElementById('removePhotoBtn');
    const applyShape = () => {
      // Shape/size/placement are CSS-driven per template layout
      // (resume-templates.css); JS only records the chosen shape.
      if (preview) preview.dataset.photoShape = ['rounded','square','circle'].includes(shape.value) ? shape.value : 'rounded';
      photo.style.width = ''; photo.style.height = ''; photo.style.aspectRatio = '';
      photo.style.borderRadius = ''; photo.style.marginLeft = ''; photo.style.marginRight = '';
      photo.style.objectFit = 'cover';
      photo.style.objectPosition = photo.dataset.position || '50% 50%';
      const hasPhoto = !!photo.getAttribute('src');
      photo.style.cursor = hasPhoto ? 'move' : 'default';
      photo.title = hasPhoto ? 'Drag to reposition photo' : '';
      wrap.style.display = hasPhoto ? 'flex' : 'none';
      wrap.style.flexDirection = ''; wrap.style.alignItems = '';
      wrap.style.justifyContent = ''; wrap.style.width = ''; wrap.style.boxSizing = '';
      if (removeBtn) removeBtn.style.display = hasPhoto ? 'inline-block' : 'none';
    };
    if (removeBtn) removeBtn.addEventListener('click', () => {
      photo.removeAttribute('src'); photo.dataset.position = '50% 50%';
      const input = document.getElementById('photoInput'); if (input) input.value = '';
      applyShape();
    });
    const readPosition = () => {
      const parts = (photo.dataset.position || '50% 50%').split(/\s+/);
      return [parseFloat(parts[0]) || 50, parseFloat(parts[1]) || 50];
    };
    shape.addEventListener('change', applyShape);
    photo.addEventListener('pointerdown', e => {
      if (!photo.getAttribute('src')) return;
      dragging = true; startX = e.clientX; startY = e.clientY;
      [startPosX, startPosY] = readPosition();
      photo.setPointerCapture?.(e.pointerId); e.preventDefault();
    });
    photo.addEventListener('pointermove', e => {
      if (!dragging) return;
      const rect = photo.getBoundingClientRect();
      const x = clamp(startPosX - ((e.clientX - startX) / Math.max(1, rect.width)) * 100);
      const y = clamp(startPosY - ((e.clientY - startY) / Math.max(1, rect.height)) * 100);
      photo.dataset.position = x + '% ' + y + '%';
      photo.style.objectPosition = photo.dataset.position;
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => photo.addEventListener(name, () => { dragging = false; }));
    new MutationObserver(applyShape).observe(photo, { attributes: true, attributeFilter: ['src'] });
    applyShape();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupProfilePhotoControls);
  else setupProfilePhotoControls();
})();
