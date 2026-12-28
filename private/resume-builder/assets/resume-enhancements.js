/* Resume Builder: editable suggestions for common fields.
   Load this file AFTER resume_script_0gtt.js. */
(() => {
  const storeKey = 'resume-builder-custom-suggestions-v1';

  const lists = {
    marital: ['Married', 'Unmarried', 'Divorced', 'Widowed', 'Separated'],
    country: ['India', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Oman', 'Bahrain', 'United Kingdom', 'United States', 'Canada', 'Australia', 'Germany', 'Singapore', 'Malaysia'],
    guardian: ['Father', 'Mother', 'Husband', 'Wife', 'Son', 'Daughter', 'Brother', 'Sister', 'Guardian'],
    skill: ['Communication', 'Customer Service', 'MS Office', 'Excel', 'Tally', 'Data Entry', 'Typing', 'Accounting', 'Sales', 'HTML', 'CSS', 'JavaScript', 'React', 'PHP', 'Python', 'Photoshop'],
    language: ['English', 'Malayalam', 'Hindi', 'Arabic', 'Tamil', 'Urdu', 'Kannada', 'Telugu', 'Bengali', 'French', 'German'],
    hobby: ['Reading', 'Travelling', 'Music', 'Sports', 'Cooking', 'Photography', 'Drawing', 'Gardening', 'Movies', 'Volunteering'],
    education: ['SSLC', 'Plus Two', 'VHSE', 'ITI', 'Diploma', 'Bachelor Degree', 'BCom', 'BBA', 'BSc', 'BA', 'BCA', 'BTech', 'Master Degree', 'MCom', 'MBA', 'MSc', 'MA', 'MCA', 'MTech', 'PhD'],
    job: ['Salesman', 'Sales Executive', 'Accountant', 'Cashier', 'Teacher', 'Office Assistant', 'Data Entry Operator', 'Customer Service Executive', 'Receptionist', 'Driver', 'Electrician', 'Plumber', 'Nurse', 'Chef', 'Store Keeper', 'Computer Operator']
  };

  const custom = () => {
    try { return JSON.parse(localStorage.getItem(storeKey) || '{}'); }
    catch { return {}; }
  };

  const saveCustom = (key, rawValue) => {
    const values = String(rawValue || '').split(',').map(value => value.trim()).filter(Boolean);
    if (!values.length) return;
    const saved = custom();
    const known = new Set([...(lists[key] || []), ...(saved[key] || [])].map(value => value.toLowerCase()));
    const additions = values.filter(value => !known.has(value.toLowerCase()));
    if (!additions.length) return;
    saved[key] = [...(saved[key] || []), ...additions];
    localStorage.setItem(storeKey, JSON.stringify(saved));
    refreshList(key);
  };

  const idFor = key => `resume-suggestions-${key}`;
  const refreshList = key => {
    const list = document.getElementById(idFor(key));
    if (!list) return;
    const unique = [...new Set([...(lists[key] || []), ...(custom()[key] || [])].map(value => value.trim()).filter(Boolean))];
    list.replaceChildren(...unique.map(value => {
      const option = document.createElement('option');
      option.value = value;
      return option;
    }));
  };

  const ensureList = key => {
    let list = document.getElementById(idFor(key));
    if (!list) {
      list = document.createElement('datalist');
      list.id = idFor(key);
      document.body.appendChild(list);
    }
    refreshList(key);
    return list.id;
  };

  const enhance = (input, key) => {
    if (!input) return;
    input.setAttribute('list', ensureList(key));
    if (input.dataset.resumeSuggestionReady === 'true') return;
    input.dataset.resumeSuggestionReady = 'true';
    input.addEventListener('change', () => saveCustom(key, input.value));
    input.addEventListener('blur', () => saveCustom(key, input.value));
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') saveCustom(key, input.value);
    });
  };

  const enhanceDynamicFields = () => {
    document.querySelectorAll('#guardianList .g-rel').forEach(input => enhance(input, 'guardian'));
    document.querySelectorAll('#languagesList .lang-name').forEach(input => enhance(input, 'language'));
    document.querySelectorAll('#educationList .edu-degree').forEach(input => enhance(input, 'education'));
    document.querySelectorAll('#experienceList .exp-title').forEach(input => enhance(input, 'job'));
  };

  const setup = () => {
    const marital = document.querySelector('input[data-preview="prev-marital"]');
    const nationality = document.querySelector('input[data-preview="prev-nationality"]');
    const skills = document.getElementById('skills');
    const hobbies = document.getElementById('hobbies');

    enhance(marital, 'marital');
    enhance(nationality, 'country');
    enhance(skills, 'skill');
    enhance(hobbies, 'hobby');
    enhanceDynamicFields();

    if (nationality && !nationality.value.trim()) {
      nationality.value = 'India';
      nationality.dispatchEvent(new Event('input', { bubbles: true }));
    }

    const countryLabel = nationality?.closest('.form-group')?.querySelector('label');
    if (countryLabel) countryLabel.textContent = 'Country / Nationality';
  };

  // New repeatable rows get the same editable suggestion lists.
  ['addGuardian', 'addLanguage', 'addEducation', 'addExperience'].forEach(name => {
    const original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function (...args) {
      const result = original.apply(this, args);
      requestAnimationFrame(enhanceDynamicFields);
      return result;
    };
  });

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
    { label: 'Free', value: null },
    { label: '1:1', value: 1 },
    { label: '7:9 (35×45)', value: 7 / 9 },
    { label: '3:4', value: 3 / 4 },
    { label: '4:3', value: 4 / 3 }
  ];

  function build() {
    overlay = document.createElement('div');
    overlay.id = 'resumeRectCrop';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000000;background:rgba(15,23,42,.78);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Arial,sans-serif;';
    overlay.innerHTML = `<div style="width:min(100%,1000px);max-height:96vh;display:flex;flex-direction:column;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 25px 80px #0006">
      <header style="padding:15px 20px;background:linear-gradient(110deg,#0369a1,#0891b2);color:white;display:flex;justify-content:space-between;align-items:center;gap:12px"><div><strong style="font-size:20px">Crop Photo</strong><div style="font-size:12px;margin-top:5px;opacity:.9">Drag the crop box to move it; drag its handles to resize.</div></div><button type="button" data-cancel style="font-size:24px;color:white;background:transparent;border:0;cursor:pointer">×</button></header>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) 245px;gap:12px;padding:14px;overflow:auto;min-height:0">
        <canvas style="width:100%;height:min(58vh,520px);min-height:280px;display:block;background:#e2e8f0;border-radius:12px;touch-action:none"></canvas>
        <aside style="display:flex;flex-direction:column;gap:10px;min-width:0">
          <section style="padding:12px;border-radius:12px;background:#f8fafc"><strong style="font-size:14px;color:#0f172a">Shape</strong><div data-ratios style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px"></div><p data-ratio-hint style="font-size:11px;color:#64748b;line-height:1.5;margin:8px 0 0">Free shape: corners and edges both work.</p></section>
          <section style="padding:12px;border:1px solid #e2e8f0;border-radius:12px"><strong style="font-size:14px;color:#0f172a">Fine rotation</strong><p style="font-size:11px;color:#64748b;margin:5px 0 10px">Each click rotates the photo by exactly 1°.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px"><button type="button" data-rotate-left style="${buttonStyle}">↶ Rotate Left</button><button type="button" data-rotate-right style="${buttonStyle}">↷ Rotate Right</button></div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 10px;margin-top:8px;border-radius:8px;background:#f8fafc;font-size:12px;color:#475569"><span>Current angle</span><strong data-angle style="font-size:14px;color:#0f172a">0°</strong></div>
            <button type="button" data-reset-rotation style="${buttonStyle};width:100%;margin-top:8px">Reset Rotation</button>
          </section>
          <button type="button" data-reset-box style="${buttonStyle};width:100%">Reset box</button>
          <button type="button" data-skip style="${buttonStyle};width:100%;border-style:dashed">Skip crop: use full photo</button>
          <p data-error style="display:none;color:#b91c1c;font-size:12px"></p>
        </aside>
      </div>
      <footer style="padding:13px 18px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;gap:10px"><button type="button" data-cancel style="${buttonStyle};padding:10px 18px">Cancel</button><button type="button" data-done style="padding:10px 20px;border:0;border-radius:10px;background:#0e7490;color:white;font-weight:bold;cursor:pointer">Done — Use Photo</button></footer></div>`;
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
        overlay.querySelector('[data-ratio-hint]').textContent = ratio ? 'Shape is locked. Use the corners to resize.' : 'Free shape: corners and edges both work.';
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
    if (!file.type.startsWith('image/')) { alert('Please select an image file.'); input.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        originalSource = document.createElement('canvas');
        originalSource.width = img.naturalWidth; originalSource.height = img.naturalHeight;
        originalSource.getContext('2d').drawImage(img, 0, 0);
        source = originalSource; rotation = 0; ratio = null;
        if (!overlay) build();
        fit(ratio); updateAngle(); overlay.style.display = 'flex';
        const firstRatio = overlay.querySelector('[data-ratios] button');
        firstRatio?.click();
      };
      img.onerror = () => alert('Could not open this image.');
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
      if (preview) preview.dataset.photoShape = shape.value === 'square' ? 'square' : 'circle';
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
