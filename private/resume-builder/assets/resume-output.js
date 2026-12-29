/* Resume Builder Phase 6 outputs: WhatsApp Web chat + Copy Image,
   Word (.docx) export, cover letter (template + AI), AI experience
   polish, ATS keyword check, passport/ID expiry reminders.
   Loaded after resume-extras.js.
   Note: the centre uses WhatsApp Web in the browser (no installed
   app), so the chat button opens web.whatsapp.com directly — never
   wa.me / whatsapp://, which try to hand off to an installed app.
   WhatsApp cannot receive a file attachment from a web link: staff
   Copy Image and paste (Ctrl+V) for checking, or Download PDF and
   attach it in the same chat. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => (window.escapeResumeHtml ? window.escapeResumeHtml(v) : String(v ?? ''));
  const fieldVal = (sel) => document.querySelector(sel)?.value.trim() || '';
  const candidateName = () => fieldVal('input[data-preview="prev-name"]') || 'Candidate';
  const fileBase = () => (candidateName().replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'Candidate') + '_Resume';
  const toast = (msg) => {
    const el = $('toastMsg'), box = $('toast');
    if (el && box) { el.textContent = msg; box.className = 'toast success show';
      setTimeout(() => box.classList.remove('show'), 5000); }
    else alert(msg);
  };

  /* ---------- English only CV ----------
     Malayalam headings were removed at the owner's request: the CV is
     always English. Old resumes saved with Malayalam headings load and
     display in English. */
  window.__rbSetLanguage = () => {
    document.documentElement.dataset.rbLang = 'en';
    document.querySelectorAll('#resumePreview h4, #resumePreview .personal-details-info strong, #prev-declaration-container strong').forEach(el => {
      if (el.dataset.enText) el.textContent = el.dataset.enText;
    });
    const btn = $('rbLangBtn');
    if (btn) btn.remove();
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
    const jc = { left: 'left', center: 'center', right: 'right', justify: 'both' }[opts.align];
    const align = jc ? `<w:jc w:val="${jc}"/>` : '';
    return `<w:p><w:pPr>${spacing}${align}</w:pPr><w:r><w:rPr>${bold}${caps}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r></w:p>`;
  };
  // Per-section alignment chosen in the preview toolbar (design state).
  const alignFor = (key) => {
    try {
      const design = window.__rbDesign && window.__rbDesign.get ? window.__rbDesign.get() : null;
      const align = design && design.sections && design.sections[key] && design.sections[key].align;
      return ['left', 'center', 'right', 'justify'].includes(align) ? align : undefined;
    } catch (e) { return undefined; }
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
    let body = para(name, { size: 36, bold: true, align: alignFor('name') }) +
      para(title, { size: 26, align: alignFor('name') }) +
      para(contact, { size: 20, align: alignFor('contact') });
    const sections = [
      ['SUMMARY', 'prev-summary-container', 'summary'], ['SKILLS', 'prev-skills-container', 'skills'],
      ['STRENGTHS', 'prev-strengths-container', 'strengths'], ['LANGUAGES', 'prev-languages-container', 'languages'],
      ['EDUCATION', 'prev-education-container', 'education'], ['PROFESSIONAL EXPERIENCE', 'prev-experience-container', 'experience'],
      ['CERTIFICATIONS & TRAINING', 'prev-certifications-container', 'certifications'],
      ['ACHIEVEMENTS & AWARDS', 'prev-achievements-container', 'achievements'], ['PROJECTS', 'prev-projects-container', 'projects'],
      ['HOBBIES', 'prev-hobbies-container', 'hobbies'], ['REFERENCES', 'prev-references-container', 'references'],
      ['DECLARATION', 'prev-declaration-container', 'declaration'],
    ];
    sections.forEach(([heading, id, key]) => {
      let text = sectionText(id);
      if (!text) return;
      const align = alignFor(key);
      // Prefer the (possibly renamed) heading shown in the preview.
      const shown = $(id)?.querySelector('h4')?.textContent.trim();
      text = text.replace(new RegExp('^' + heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '');
      if (shown && shown.toUpperCase() !== heading) {
        text = text.replace(new RegExp('^' + shown.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '');
      }
      body += para(shown || heading, { size: 24, bold: true, caps: true, before: 240, align });
      text.split(/\n+/).map(line => line.trim()).filter(Boolean).forEach(line => { body += para(line, { align }); });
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

    /* WhatsApp Web chat with the candidate number from the CV.
       Created after Copy Image so the row reads:
       Download PDF | Copy Image | WhatsApp Chat | Word | ...
       Workflow: Copy Image -> WhatsApp Chat -> Ctrl+V -> send for
       checking; later Download PDF -> attach in the same chat. */
    // National (subscriber) number lengths per calling code in the
    // contact country select, used to tell a national number apart
    // from one already typed with its country code.
    const NATIONAL_LENGTHS = {
      '91': [10, 10], '971': [9, 9], '966': [9, 9], '974': [8, 8],
      '968': [8, 8], '965': [8, 8], '973': [8, 8], '1': [10, 10],
      '44': [10, 10], '61': [9, 9], '64': [8, 10], '65': [8, 8],
      '60': [9, 10], '94': [9, 9], '977': [10, 10], '880': [10, 10],
      '92': [10, 10], '63': [10, 10], '27': [9, 9], '49': [10, 11],
      '33': [9, 9], '39': [9, 10], '34': [9, 9], '353': [9, 9],
      '81': [10, 10],
    };
    const inRange = (len, range) => !!range && len >= range[0] && len <= range[1];
    // Full international digits (no +) for WhatsApp, or '' if the
    // number is missing/implausible. Handles spaces, a leading trunk
    // 0, a 00 international prefix, and a number already typed with
    // its country code (selected or another known code, e.g. Gulf).
    const candidateWhatsAppNumber = () => {
      const rows = Array.from(document.querySelectorAll('#contactList .dynamic-item'));
      const row = rows.find(r => (r.querySelector('.contact-num')?.value || '').replace(/\D/g, '')) || rows[0];
      const code = (row?.querySelector('.contact-country')?.value || '+91').replace(/\D/g, '');
      let num = (row?.querySelector('.contact-num')?.value || '').replace(/\D/g, '');
      if (!num) return '';
      let full = '';
      if (num.startsWith('00')) {
        full = num.slice(2); // 0091... / 00971... is already international
      } else {
        if (num.startsWith('0')) num = num.slice(1); // trunk 0: 098765... / 050...
        if (inRange(num.length, NATIONAL_LENGTHS[code])) {
          full = code + num;
        } else if (num.startsWith(code) && inRange(num.length - code.length, NATIONAL_LENGTHS[code])) {
          full = num; // already includes the selected country code
        } else {
          const known = Object.keys(NATIONAL_LENGTHS)
            .filter(c => num.startsWith(c) && inRange(num.length - c.length, NATIONAL_LENGTHS[c]))
            .sort((a, b) => b.length - a.length)[0];
          full = known ? num : code + num;
        }
      }
      return full.length >= 8 && full.length <= 15 ? full : '';
    };
    const addWhatsAppChatBtn = () => {
      mkBtn('rbWhatsAppBtn', 'fa-brands fa-whatsapp', 'WhatsApp Chat',
        'Open WhatsApp Web chat with the candidate number — paste the copied image (Ctrl+V) or attach the PDF')
        .addEventListener('click', () => {
          const full = candidateWhatsAppNumber();
          if (!full) { toast('Add the candidate mobile/WhatsApp number first.'); return; }
          toast('Opening WhatsApp Web chat — paste the copied image (Ctrl+V) or attach the PDF.');
          window.open('https://web.whatsapp.com/send?phone=' + full, '_blank', 'noopener');
        });
    };

    /* Copy preview image for WhatsApp checking: captures ONLY the A4
       resume page (no editor/toolbar/highlight/page guide) as a PNG
       and puts it on the clipboard so staff paste it into WhatsApp
       for the customer to check before the final PDF. */
    let captureLibPromise = null;
    const loadCaptureLib = () => {
      if (window.htmlToImage && window.htmlToImage.toPng) return Promise.resolve(window.htmlToImage);
      if (!captureLibPromise) {
        captureLibPromise = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'assets/html-to-image.min.js';
          script.onload = () => resolve(window.htmlToImage);
          script.onerror = () => reject(new Error('Image capture library failed to load'));
          document.head.appendChild(script);
        });
      }
      return captureLibPromise;
    };
    const capturePreviewPng = async () => {
      const node = $('resumePreview');
      if (!node) throw new Error('Preview not found');
      const lib = await loadCaptureLib();
      // Selection outline must not appear in the customer's image.
      const selected = node.querySelectorAll('[data-rb-design-selected]');
      selected.forEach(el => el.removeAttribute('data-rb-design-selected'));
      try {
        await document.fonts?.ready;
        const dataUrl = await lib.toPng(node, {
          pixelRatio: 1.6, // ~1270px wide from the 794px A4 preview
          backgroundColor: '#ffffff',
          cacheBust: true,
          width: node.scrollWidth,
          height: node.scrollHeight,
          style: { boxShadow: 'none', backgroundImage: 'none', margin: '0' },
          filter: (el) => !(el.id === 'rbSectionToolbar' || el.id === 'rbSectionLabel'),
        });
        return await fetch(dataUrl).then(res => res.blob());
      } finally {
        selected.forEach(el => el.setAttribute('data-rb-design-selected', ''));
      }
    };
    window.__rbCapturePreviewPng = capturePreviewPng;
    const copyBtn = mkBtn('rbCopyImageBtn', 'fa-brands fa-whatsapp', 'Copy Image',
      'Copy preview image — paste in WhatsApp for customer checking');
    copyBtn.addEventListener('click', async () => {
      if (copyBtn.disabled) return;
      const original = copyBtn.innerHTML;
      copyBtn.disabled = true;
      copyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Copying...';
      const blobPromise = capturePreviewPng();
      try {
        if (!navigator.clipboard?.write || !window.ClipboardItem) {
          throw new Error('Image clipboard is not supported in this browser');
        }
        // Passing the capture promise keeps the click's user
        // activation alive while the image renders.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
        copyBtn.innerHTML = '<i class="fas fa-check"></i> Copied ✓';
        copyBtn.style.setProperty('background', '#16a34a', 'important');
        copyBtn.style.setProperty('color', '#fff', 'important');
        copyBtn.style.setProperty('border-color', '#16a34a', 'important');
        toast('Preview image copied — paste in WhatsApp (Ctrl+V)');
        setTimeout(() => {
          copyBtn.innerHTML = original;
          copyBtn.style.removeProperty('background'); copyBtn.style.removeProperty('color'); copyBtn.style.removeProperty('border-color');
          copyBtn.disabled = false;
        }, 2500);
      } catch (clipError) {
        try {
          const blob = await blobPromise;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = fileBase() + '.png';
          window.__rbLastCopyFallback = a.download;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          toast('Copy not possible here — preview image downloaded as ' + a.download + '. Attach it in WhatsApp.');
        } catch (captureError) {
          console.error('Preview image copy failed', captureError);
          toast('Could not copy the preview image. Please try Download PDF instead.');
        }
        copyBtn.innerHTML = original;
        copyBtn.disabled = false;
      }
    });

    addWhatsAppChatBtn();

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
