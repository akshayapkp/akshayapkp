/* Resume Builder Phase 6 outputs: WhatsApp share, Word (.docx) export,
   cover letter (template + AI), Malayalam headings, AI experience polish,
   ATS keyword check, passport/ID expiry reminders.
   Loaded after resume-extras.js.
   Note: WhatsApp cannot receive a PDF attachment from a web link — the
   flow downloads/prints the PDF first, then opens WhatsApp chat so staff
   attach the file. This limitation is shown to staff in the UI. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => (window.escapeResumeHtml ? window.escapeResumeHtml(v) : String(v ?? ''));
  const fieldVal = (sel) => document.querySelector(sel)?.value.trim() || '';
  const candidateName = () => fieldVal('input[data-preview="prev-name"]') || 'Candidate';
  const fileBase = () => candidateName().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '_Resume';
  const toast = (msg) => {
    const el = $('toastMsg'), box = $('toast');
    if (el && box) { el.textContent = msg; box.className = 'toast success show';
      setTimeout(() => box.classList.remove('show'), 5000); }
    else alert(msg);
  };

  /* ---------- Malayalam headings ---------- */
  const HEADINGS = {
    'SUMMARY': 'സംഗ്രഹം', 'SKILLS': 'കഴിവുകൾ', 'LANGUAGES': 'ഭാഷകൾ', 'HOBBIES': 'ഹോബികൾ',
    'STRENGTHS': 'ശക്തികൾ', 'EDUCATION': 'വിദ്യാഭ്യാസം',
    'PROFESSIONAL EXPERIENCE': 'തൊഴിൽ പരിചയം', 'PROJECTS': 'പ്രോജക്ടുകൾ',
    'CERTIFICATIONS & TRAINING': 'സർട്ടിഫിക്കേഷനുകൾ', 'ACHIEVEMENTS & AWARDS': 'നേട്ടങ്ങൾ',
    'REFERENCES': 'റഫറൻസുകൾ', 'DECLARATION': 'പ്രഖ്യാപനം', 'ID DETAILS': 'ഐഡി വിവരങ്ങൾ'
  };
  const LABELS = {
    'Gender:': 'ലിംഗം:', 'Marital Status:': 'വൈവാഹിക നില:', 'Nationality:': 'ദേശീയത:',
    'Date of Birth:': 'ജനനത്തീയതി:', 'Passport:': 'പാസ്പോർട്ട്:', 'Passport Expiry:': 'പാസ്പോർട്ട് കാലാവധി:',
    'Visa Status:': 'വിസ നില:', 'Driving Licence:': 'ഡ്രൈവിംഗ് ലൈസൻസ്:', 'Place:': 'സ്ഥലം:', 'Date:': 'തീയതി:'
  };
  window.__rbSetLanguage = (lang) => {
    document.documentElement.dataset.rbLang = lang;
    document.querySelectorAll('#resumePreview h4').forEach(h4 => {
      if (!h4.dataset.enText) h4.dataset.enText = h4.textContent.trim();
      const en = h4.dataset.enText;
      h4.textContent = lang === 'ml' ? (HEADINGS[en] || en) : en;
    });
    document.querySelectorAll('#resumePreview .personal-details-info strong, #prev-declaration-container strong').forEach(strong => {
      if (!strong.dataset.enText) strong.dataset.enText = strong.textContent.trim();
      const en = strong.dataset.enText;
      strong.textContent = lang === 'ml' ? (LABELS[en] || en) : en;
    });
    const btn = $('rbLangBtn');
    if (btn) btn.innerHTML = lang === 'ml'
      ? '<i class="fas fa-language"></i> English Headings'
      : '<i class="fas fa-language"></i> Malayalam Headings';
  };

  /* ---------- DOCX (store-only ZIP, no dependency) ---------- */
  const CRC_TABLE = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    return table;
  })();
  const crc32 = (bytes) => {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
    return (crc ^ -1) >>> 0;
  };
  const zipStore = (files) => {
    const encoder = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const u16 = (v) => [v & 255, (v >> 8) & 255];
    const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255];
    files.forEach(({ name, content }) => {
      const nameBytes = encoder.encode(name);
      const data = encoder.encode(content);
      const crc = crc32(data);
      const local = new Uint8Array([].concat(
        u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0)));
      chunks.push(local, nameBytes, data);
      const centralHeader = new Uint8Array([].concat(
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
        u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length),
        u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset)));
      central.push(centralHeader, nameBytes);
      offset += local.length + nameBytes.length + data.length;
    });
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new Uint8Array([].concat(
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(centralSize), u32(offset), u16(0)));
    return new Blob([...chunks, ...central, end],
      { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  };
  const xmlEsc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const para = (text, opts = {}) => {
    if (!text) return '';
    const size = opts.size || 22;
    const bold = opts.bold ? '<w:b/>' : '';
    const caps = opts.caps ? '<w:caps/>' : '';
    const spacing = opts.before ? `<w:spacing w:before="${opts.before}"/>` : '';
    return `<w:p><w:pPr>${spacing}</w:pPr><w:r><w:rPr>${bold}${caps}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:p>`;
  };
  const sectionText = (containerId) => {
    const el = $(containerId);
    if (!el || el.style.display === 'none') return '';
    return el.innerText ? el.innerText.trim() : el.textContent.trim();
  };
  window.__rbBuildDocx = () => {
    const name = candidateName();
    const title = fieldVal('input[data-preview="prev-title"]');
    const contact = [$('prev-contact-list')?.textContent.trim(), fieldVal('input[data-preview="prev-email"]'),
      fieldVal('input[data-preview="prev-address"]')].filter(Boolean).join(' | ');
    let body = para(name, { size: 36, bold: true }) + para(title, { size: 26 }) + para(contact, { size: 20 });
    const sections = [
      ['SUMMARY', 'prev-summary-container'], ['SKILLS', 'prev-skills-container'],
      ['STRENGTHS', 'prev-strengths-container'], ['LANGUAGES', 'prev-languages-container'],
      ['EDUCATION', 'prev-education-container'], ['PROFESSIONAL EXPERIENCE', 'prev-experience-container'],
      ['CERTIFICATIONS & TRAINING', 'prev-certifications-container'],
      ['ACHIEVEMENTS & AWARDS', 'prev-achievements-container'], ['PROJECTS', 'prev-projects-container'],
      ['HOBBIES', 'prev-hobbies-container'], ['REFERENCES', 'prev-references-container'],
      ['DECLARATION', 'prev-declaration-container'],
    ];
    sections.forEach(([heading, id]) => {
      let text = sectionText(id);
      if (!text) return;
      text = text.replace(new RegExp('^' + heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '');
      body += para(heading, { size: 24, bold: true, caps: true, before: 240 });
      text.split(/\n+/).map(line => line.trim()).filter(Boolean).forEach(line => { body += para(line); });
    });
    const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr></w:body></w:document>';
    return zipStore([
      { name: '[Content_Types].xml', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { name: '_rels/.rels', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', content: documentXml },
    ]);
  };

  /* ---------- ATS keyword check (client-side) ---------- */
  window.__rbAtsCheck = (jobText) => {
    const stop = new Set(('the and for with you your are will this that from have has our all can who job work team years year experience required skills ability able including etc per day role candidate should must good strong knowledge using use used day-to-day responsibilities qualifications').split(' '));
    const words = (jobText.toLowerCase().match(/[a-z][a-z0-9+#-]{2,}/g) || [])
      .filter(w => !stop.has(w));
    const freq = {};
    words.forEach(w => { freq[w] = (freq[w] || 0) + 1; });
    const keywords = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([w]) => w);
    const resumeText = ($('resumePreview')?.textContent || '').toLowerCase();
    const present = keywords.filter(k => resumeText.includes(k));
    const missing = keywords.filter(k => !resumeText.includes(k));
    return { score: keywords.length ? Math.round(present.length / keywords.length * 100) : 0, present, missing };
  };

  function init() {
    const group = document.querySelector('.editor-btn-group');
    if (!group || $('rbWhatsAppBtn')) return;
    const mkBtn = (id, icon, label, title) => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.id = id; btn.className = 'secondary-btn'; btn.title = title || label;
      btn.innerHTML = '<i class="fas ' + icon + '"></i> ' + label;
      group.appendChild(btn);
      return btn;
    };

    /* WhatsApp */
    mkBtn('rbWhatsAppBtn', 'fa-brands fa-whatsapp', 'WhatsApp',
      'Download the PDF first, then attach it in the WhatsApp chat (WhatsApp links cannot attach files automatically)')
      .addEventListener('click', () => {
        const row = document.querySelector('#contactList .dynamic-item');
        const code = row?.querySelector('.contact-country')?.value || '+91';
        const num = row?.querySelector('.contact-num')?.value.replace(/\D/g, '') || '';
        if (!num) { toast('Add the candidate mobile number first.'); return; }
        const full = (code + num).replace(/\D/g, '');
        const message = 'Hello ' + candidateName() + ', your resume from AKSHAYA POOKIPARAMB is ready. Please find the PDF attached.';
        toast('Opening WhatsApp — attach the downloaded PDF (' + fileBase() + '.pdf) in the chat.');
        window.open('https://wa.me/' + full + '?text=' + encodeURIComponent(message), '_blank');
      });

    /* Word export */
    mkBtn('rbDocxBtn', 'fa-file-word', 'Word').addEventListener('click', () => {
      const blob = window.__rbBuildDocx();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileBase() + '.docx';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('Word file downloaded: ' + fileBase() + '.docx');
    });

    /* Malayalam headings */
    mkBtn('rbLangBtn', 'fa-language', 'Malayalam Headings').addEventListener('click', () => {
      const next = document.documentElement.dataset.rbLang === 'ml' ? 'en' : 'ml';
      window.__rbSetLanguage(next);
      if (window.__rbMarkUnsaved) window.__rbMarkUnsaved();
    });

    /* Cover letter + AI polish + ATS modal */
    const modal = document.createElement('div');
    modal.className = 'modal'; modal.id = 'rbToolsModal';
    modal.innerHTML = '<div class="modal-content" style="width:760px;max-width:95%;max-height:92vh;overflow:auto">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem">' +
      '<h3 style="margin:0">Cover Letter / AI Polish / ATS Check</h3>' +
      '<button type="button" id="rbToolsClose" style="background:none;border:none;font-size:1.2rem;cursor:pointer">×</button></div>' +
      '<div class="form-grid">' +
      '<div class="form-group"><label>Job applying for</label><input type="text" id="rbCoverJob" placeholder="e.g. Sales Executive"></div>' +
      '<div class="form-group"><label>Company</label><input type="text" id="rbCoverCompany" placeholder="Company name"></div></div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0">' +
      '<button type="button" class="secondary-btn" id="rbCoverTemplate">Cover Letter (Template)</button>' +
      '<button type="button" class="secondary-btn" id="rbCoverAi">Cover Letter (AI)</button>' +
      '<button type="button" class="secondary-btn" id="rbPolishAi">AI Polish Experience</button>' +
      '<button type="button" class="secondary-btn" id="rbCoverDownload">Download Letter</button></div>' +
      '<label>Cover letter / polished text (editable)</label>' +
      '<textarea id="rbToolsResult" rows="12" style="width:100%"></textarea>' +
      '<label style="margin-top:1rem;display:block">ATS check — paste the job description</label>' +
      '<textarea id="rbAtsInput" rows="5" style="width:100%" placeholder="Paste job description here..."></textarea>' +
      '<button type="button" class="secondary-btn" id="rbAtsRun" style="margin-top:.5rem">Check ATS Keywords</button>' +
      '<p id="rbAtsResult" style="font-size:.85rem"></p></div>';
    document.body.appendChild(modal);
    mkBtn('rbToolsBtn', 'fa-wand-magic-sparkles', 'Cover Letter / AI')
      .addEventListener('click', () => { modal.style.display = 'flex'; });
    $('rbToolsClose').addEventListener('click', () => { modal.style.display = 'none'; });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });

    const experienceText = () => Array.from(document.querySelectorAll('#experienceList .dynamic-item'))
      .map(item => [item.querySelector('.exp-title')?.value, item.querySelector('.exp-company')?.value,
        item.querySelector('.exp-desc')?.value].filter(Boolean).join(' — ')).filter(Boolean).join('\n');
    const aiCall = async (mode) => {
      const resultEl = $('rbToolsResult');
      resultEl.value = 'Generating with AI...';
      try {
        const res = await fetch('/api/resume-builder/ai-tools', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ mode, name: candidateName(),
            title: fieldVal('input[data-preview="prev-title"]'),
            summary: fieldVal('#summaryInput'), skills: fieldVal('#skills'),
            experience: experienceText(),
            jobTitle: $('rbCoverJob').value.trim(), company: $('rbCoverCompany').value.trim() })
        });
        const json = await res.json();
        resultEl.value = json.success ? json.text : ('AI error: ' + (json.message || 'failed'));
      } catch (e) { resultEl.value = 'AI error: network problem. Please try again.'; }
    };
    $('rbCoverAi').addEventListener('click', () => aiCall('cover-letter'));
    $('rbPolishAi').addEventListener('click', () => aiCall('polish-experience'));
    $('rbCoverTemplate').addEventListener('click', () => {
      const job = $('rbCoverJob').value.trim() || fieldVal('input[data-preview="prev-title"]') || 'the advertised position';
      const company = $('rbCoverCompany').value.trim();
      $('rbToolsResult').value =
        'Dear Sir/Madam,\n\n' +
        'I am writing to apply for the position of ' + job + (company ? ' at ' + company : '') + '. ' +
        (fieldVal('#summaryInput') || 'I am a hardworking and dedicated professional seeking an opportunity to contribute to your organisation.') + '\n\n' +
        (fieldVal('#skills') ? 'My key skills include ' + fieldVal('#skills') + '.\n\n' : '') +
        'I would welcome the opportunity to discuss how my background can benefit your team. Thank you for your time and consideration.\n\n' +
        'Yours faithfully,\n' + candidateName() +
        (document.querySelector('.contact-num')?.value ? '\n' + document.querySelector('.contact-num').value : '');
    });
    $('rbCoverDownload').addEventListener('click', () => {
      const text = $('rbToolsResult').value.trim();
      if (!text) { toast('Generate the cover letter first.'); return; }
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileBase().replace('_Resume', '_Cover_Letter') + '.txt';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
    $('rbAtsRun').addEventListener('click', () => {
      const jobText = $('rbAtsInput').value.trim();
      if (!jobText) { $('rbAtsResult').textContent = 'Paste a job description first.'; return; }
      const { score, present, missing } = window.__rbAtsCheck(jobText);
      $('rbAtsResult').innerHTML = '<strong>ATS keyword match: ' + score + '%</strong><br>' +
        'Present: ' + esc(present.join(', ') || 'none') + '<br>' +
        'Missing (add only if true): ' + esc(missing.join(', ') || 'none');
    });

    /* Expiry reminders in History modal */
    const historySearch = $('historySearchInput');
    if (historySearch && !$('rbExpiryBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'rbExpiryBtn'; btn.className = 'secondary-btn';
      btn.style.cssText = 'margin-top:.5rem';
      btn.innerHTML = '<i class="fas fa-bell"></i> Passport / ID Expiry Reminders';
      const out = document.createElement('div');
      out.id = 'rbExpiryList'; out.style.cssText = 'margin-top:.5rem;font-size:.85rem';
      historySearch.after(out); historySearch.after(btn);
      btn.addEventListener('click', async () => {
        out.textContent = 'Checking saved resumes...';
        try {
          const json = await (await fetch('/api/resume-builder?action=expiry', { credentials: 'same-origin' })).json();
          if (!json.success) { out.textContent = json.message || 'Could not check expiry.'; return; }
          if (!json.data.length) { out.textContent = 'No passport/ID/certification expiring in the next 90 days. ✓'; return; }
          out.innerHTML = '<strong>Expiring soon / expired:</strong>' + json.data.map(item =>
            '<div style="padding:.35rem 0;border-bottom:1px solid #e2e8f0">' +
            esc(item.name) + ' — ' + esc(item.type) + ' expires ' + esc(item.expiry) +
            ' (' + (item.daysLeft < 0 ? Math.abs(item.daysLeft) + ' days ago' : item.daysLeft + ' days left') + ')' +
            (item.mobile ? ' · ' + esc(item.mobile) : '') + '</div>').join('');
        } catch (e) { out.textContent = 'Could not check expiry (network/server).'; }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
