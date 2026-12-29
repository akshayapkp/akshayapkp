/* Drive Templates: editable Google Docs / Word templates kept in the
   centre Google Drive folder "Resume Templates". Selecting one copies
   it in Drive, fills {{placeholders}} with the current CV data, opens
   the editable Google Doc and downloads the PDF. Flat PDF templates
   are listed but cannot be auto-filled. */
(function () {
  'use strict';

  const toast = (msg) => {
    if (typeof window.showToast === 'function') window.showToast(msg);
  };

  const val = (sel) => {
    const el = document.querySelector(sel);
    return el ? el.value.trim() : '';
  };
  const rows = (sel, map) =>
    Array.from(document.querySelectorAll(sel)).map(map).filter(Boolean);

  // Same payload shape as collectResumeData() in the main script.
  function collectData() {
    return {
      personal: {
        name: val('input[data-preview="prev-name"]'),
        title: val('input[data-preview="prev-title"]'),
        email: val('input[data-preview="prev-email"]'),
        address: val('input[data-preview="prev-address"]'),
        gender: document.getElementById('genderSelect')?.value || '',
        marital: val('input[data-preview="prev-marital"]'),
        nationality: val('input[data-preview="prev-nationality"]'),
        dob: document.getElementById('dobInput')?.value || '',
        linkedin: val('#linkedinInput'),
      },
      gulf: {
        passport: val('#passportInput'),
        passportExpiry: document.getElementById('passportExpiryInput')?.value || '',
        visaStatus: document.getElementById('visaStatusInput')?.value || '',
        drivingLicence: val('#licenceInput'),
      },
      contacts: rows('#contactList .dynamic-item', (item) => {
        const digits = item.querySelector('.contact-num')?.value.trim() || '';
        const code = item.querySelector('.contact-country')?.value || '+91';
        return digits ? { number: code + ' ' + digits } : null;
      }),
      summary: { text: document.getElementById('summaryInput')?.value.trim() || '' },
      skills: { items: val('#skills').split(',').map((s) => s.trim()).filter(Boolean) },
      hobbies: { items: val('#hobbies').split(',').map((s) => s.trim()).filter(Boolean) },
      strengths: { items: val('#strengths').split(',').map((s) => s.trim()).filter(Boolean) },
      languages: {
        items: rows('#languagesList .dynamic-item', (item) => {
          const name = item.querySelector('.lang-name')?.value.trim() || '';
          return name ? { name } : null;
        }),
      },
      education: {
        items: rows('#educationList .dynamic-item', (item) => ({
          degree: item.querySelector('.edu-degree')?.value.trim() || '',
          school: item.querySelector('.edu-school')?.value.trim() || '',
          date: item.querySelector('.edu-date')?.value.trim() || '',
          grade: item.querySelector('.edu-grade')?.value.trim() || '',
        })).filter((i) => i.degree || i.school),
      },
      experience: {
        items: rows('#experienceList .dynamic-item', (item) => ({
          title: item.querySelector('.exp-title')?.value.trim() || '',
          company: item.querySelector('.exp-company')?.value.trim() || '',
          date: item.querySelector('.exp-date')?.value.trim() || '',
          start: item.querySelector('.exp-start')?.value || '',
          end: item.querySelector('.exp-end')?.value || '',
          current: !!item.querySelector('.exp-current')?.checked,
          desc: item.querySelector('.exp-desc')?.value.trim() || '',
        })).filter((i) => i.title || i.company),
      },
      projects: {
        items: rows('#projectsList .dynamic-item', (item) => ({
          name: item.querySelector('.proj-name')?.value.trim() || '',
          tech: item.querySelector('.proj-tech')?.value.trim() || '',
          desc: item.querySelector('.proj-desc')?.value.trim() || '',
        })).filter((i) => i.name),
      },
      certifications: {
        items: rows('#certificationsList .dynamic-item', (item) => ({
          name: item.querySelector('.cert-name')?.value.trim() || '',
          issuer: item.querySelector('.cert-issuer')?.value.trim() || '',
        })).filter((i) => i.name),
      },
      achievements: {
        items: rows('#achievementsList .dynamic-item', (item) => ({
          title: item.querySelector('.ach-title')?.value.trim() || '',
          year: item.querySelector('.ach-year')?.value.trim() || '',
          desc: item.querySelector('.ach-desc')?.value.trim() || '',
        })).filter((i) => i.title),
      },
      references: {
        items: rows('#referencesList .dynamic-item', (item) => ({
          name: item.querySelector('.ref-name')?.value.trim() || '',
          desig: item.querySelector('.ref-desig')?.value.trim() || '',
          comp: item.querySelector('.ref-comp')?.value.trim() || '',
          mob: item.querySelector('.ref-mob')?.value.trim() || '',
          email: item.querySelector('.ref-email')?.value.trim() || '',
        })).filter((i) => i.name),
      },
      declaration: {
        text: document.getElementById('declarationInput')?.value.trim() || '',
        place: val('input[data-preview="prev-place"]'),
        date: document.getElementById('dateInput')?.value || '',
      },
    };
  }

  let panel = null;
  let listEl = null;
  let statusEl = null;

  function buildPanel() {
    panel = document.createElement('aside');
    panel.id = 'rbDriveTemplatesPanel';
    panel.setAttribute('aria-label', 'Drive Templates');
    panel.style.cssText =
      'position:fixed;top:0;right:0;height:100dvh;width:min(380px,94vw);z-index:7000;' +
      'background:#fff;box-shadow:-16px 0 44px rgba(15,23,42,.28);display:none;' +
      'flex-direction:column;font-family:inherit;color:#0f172a';
    panel.innerHTML =
      '<header style="padding:16px 18px;background:linear-gradient(120deg,#1e3a8a,#2563eb 60%,#0284c7);color:#fff;display:flex;align-items:center;gap:10px">' +
      '<strong style="font-size:1rem;flex:1">Drive Templates</strong>' +
      '<button type="button" data-close aria-label="Close" style="border:0;background:rgba(255,255,255,.18);color:#fff;width:30px;height:30px;border-radius:50%;cursor:pointer;font-size:1rem">×</button></header>' +
      '<p style="margin:0;padding:12px 18px 4px;font-size:.82rem;line-height:1.5;color:#475569">' +
      'Templates from the Google Drive folder <b>Resume Templates</b>. Select one — the CV details fill in automatically, ' +
      'an editable Google Doc opens, and the PDF downloads.</p>' +
      '<div data-status style="padding:8px 18px;font-size:.82rem;color:#475569"></div>' +
      '<div data-list style="flex:1;overflow:auto;padding:6px 14px 18px;display:flex;flex-direction:column;gap:10px"></div>';
    document.body.appendChild(panel);
    listEl = panel.querySelector('[data-list]');
    statusEl = panel.querySelector('[data-status]');
    panel.querySelector('[data-close]').addEventListener('click', () => {
      panel.style.display = 'none';
    });
  }

  function kindLabel(t) {
    return t.kind === 'google-doc'
      ? 'Google Docs template'
      : t.kind === 'docx'
        ? 'Word template'
        : t.kind === 'pdf'
          ? 'PDF — cannot auto-fill'
          : 'Not a template file';
  }

  function renderTemplates(templates) {
    listEl.innerHTML = '';
    if (!templates.length) {
      statusEl.textContent =
        'No templates yet. Put Google Docs / Word (.docx) templates with {{name}}, {{phone}} placeholders in the Drive folder.';
      return;
    }
    statusEl.textContent = templates.length + ' template(s) found.';
    templates.forEach((t) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = !t.editable;
      card.style.cssText =
        'display:flex;gap:12px;align-items:center;text-align:left;width:100%;padding:10px;' +
        'border:1.5px solid ' + (t.editable ? '#bfdbfe' : '#e2e8f0') + ';border-radius:14px;' +
        'background:' + (t.editable ? '#eff6ff' : '#f8fafc') + ';cursor:' +
        (t.editable ? 'pointer' : 'not-allowed') + ';font-family:inherit;opacity:' +
        (t.editable ? '1' : '.65');
      const thumb = t.thumbnailLink
        ? '<img alt="" src="' + t.thumbnailLink.replace(/"/g, '') +
          '" style="width:52px;height:68px;object-fit:cover;border-radius:6px;border:1px solid #e2e8f0;background:#fff">'
        : '<span style="width:52px;height:68px;border-radius:6px;background:#dbeafe;display:flex;align-items:center;justify-content:center;font-size:1.3rem;color:#1d4ed8">' +
          (t.kind === 'pdf' ? 'PDF' : 'DOC') + '</span>';
      card.innerHTML =
        thumb +
        '<span style="min-width:0"><b style="display:block;font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        t.name.replace(/</g, '&lt;') + '</b>' +
        '<small style="color:#64748b">' + kindLabel(t) +
        (t.editable ? ' · click to fill with this CV' : '') + '</small></span>';
      if (t.editable) card.addEventListener('click', () => fillTemplate(t, card));
      listEl.appendChild(card);
    });
  }

  async function openPanel() {
    if (!panel) buildPanel();
    panel.style.display = 'flex';
    statusEl.textContent = 'Loading templates from Google Drive…';
    listEl.innerHTML = '';
    try {
      const res = await fetch('/api/resume-builder/drive-templates', { cache: 'no-store' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        statusEl.textContent = payload.message || 'Could not load Drive templates.';
        return;
      }
      if (!payload.folder) {
        statusEl.textContent = payload.setupMessage || 'Resume Templates folder not found in Drive.';
        return;
      }
      renderTemplates(payload.templates || []);
    } catch {
      statusEl.textContent = 'Could not load Drive templates. Check the connection and try again.';
    }
  }

  async function fillTemplate(template, card) {
    if (window.__rbValidateRequired && !window.__rbValidateRequired()) return;
    const original = card.innerHTML;
    card.disabled = true;
    statusEl.textContent = 'Filling "' + template.name + '" with this CV…';
    try {
      const res = await fetch('/api/resume-builder/drive-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: template.id, data: collectData() }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        statusEl.textContent = payload.message || 'Could not fill that template.';
        return;
      }
      // Download the exported PDF.
      const bytes = Uint8Array.from(atob(payload.pdfBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = payload.filename || 'Resume.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      statusEl.innerHTML =
        'PDF downloaded. <a href="' + payload.docUrl +
        '" target="_blank" rel="noopener" style="color:#1d4ed8;font-weight:700">Open editable Google Doc</a>';
      toast('Drive template filled — PDF downloaded: ' + (payload.filename || 'Resume.pdf'));
    } catch {
      statusEl.textContent = 'Could not fill that template. Try again.';
    } finally {
      card.disabled = false;
      card.innerHTML = original;
    }
  }

  function addButton() {
    if (document.getElementById('rbDriveTemplatesBtn')) return true;
    const wordBtn = document.getElementById('rbDocxBtn');
    if (!wordBtn) return false;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'rbDriveTemplatesBtn';
    btn.className = 'secondary-btn';
    btn.title = 'Fill a Google Drive template with this CV';
    btn.innerHTML = '<i class="fab fa-google-drive"></i> Drive Templates';
    btn.addEventListener('click', openPanel);
    wordBtn.after(btn);
    return true;
  }

  if (!addButton()) {
    const timer = setInterval(() => {
      if (addButton()) clearInterval(timer);
    }, 300);
    setTimeout(() => clearInterval(timer), 10000);
  }

  window.__rbDriveTemplates = { open: openPanel, collectData };
})();
