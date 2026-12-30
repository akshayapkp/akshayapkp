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

  /* ---------- DOCX (store-only ZIP, no dependency) ----------
     Complete, fully editable Word CV close to the preview design:
     A4 two-column table, sidebar cell shaded with the chosen
     sidebar/header colour, photo embedded as a real Word image,
     every word as editable Word text (never a page image).
     Sections go to the table cell matching their preview column
     (staff can drag sections between sidebar and main); section
     order inside each column follows the preview. */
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
      const data = content instanceof Uint8Array ? content : encoder.encode(content);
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
  const xmlEsc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const JC = { left: 'left', center: 'center', right: 'right', justify: 'both' };
  // One editable Word paragraph; runs = [{text, bold, italic, size, color}]
  const para = (runs, opts = {}) => {
    const list = (Array.isArray(runs) ? runs : [{ text: runs }]).filter(r => r && r.text);
    if (!list.length && !opts.keepEmpty) return '';
    const spacing = `<w:spacing w:before="${opts.before || 0}" w:after="${opts.after ?? 60}" w:line="${opts.line || 252}" w:lineRule="auto"/>`;
    const jc = JC[opts.align] ? `<w:jc w:val="${JC[opts.align]}"/>` : '';
    const borderParts = [];
    if (opts.borderTopColor) borderParts.push(`<w:top w:val="single" w:sz="6" w:space="6" w:color="${opts.borderTopColor}"/>`);
    if (opts.borderColor) borderParts.push(`<w:bottom w:val="single" w:sz="6" w:space="4" w:color="${opts.borderColor}"/>`);
    const border = borderParts.length ? `<w:pBdr>${borderParts.join('')}</w:pBdr>` : '';
    const runXml = list.map(r => {
      const size = r.size || opts.size || 20;
      const color = r.color || opts.color;
      // Arial, not Calibri: Calibri is missing on iOS, where viewers
      // substituted a serif. Arial exists in Word and maps to
      // Helvetica-metric sans on iOS, so no serif substitution.
      return '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' +
        (r.bold || opts.bold ? '<w:b/>' : '') + (r.italic ? '<w:i/>' : '') +
        (opts.caps ? '<w:caps/>' : '') +
        (color ? `<w:color w:val="${color}"/>` : '') +
        (r.shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${r.shading}"/>` : '') +
        `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>` +
        `<w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`;
    }).join('');
    return `<w:p><w:pPr>${border}${spacing}${jc}</w:pPr>${runXml}</w:p>`;
  };
  const designState = () => {
    try { return (window.__rbDesign && window.__rbDesign.get) ? window.__rbDesign.get() : null; }
    catch (e) { return null; }
  };
  // Per-section alignment chosen in the preview toolbar (design state),
  // falling back to the alignment attribute applied to the preview node.
  const alignFor = (key, el) => {
    const design = designState();
    const align = (design && design.sections && design.sections[key] && design.sections[key].align) ||
      (el && el.dataset ? el.dataset.rbAlign : '');
    return ['left', 'center', 'right', 'justify'].includes(align) ? align : undefined;
  };
  const KEY_BY_ID = {
    'prev-summary-container': 'summary', 'prev-education-container': 'education',
    'prev-experience-container': 'experience', 'prev-projects-container': 'projects',
    'prev-certifications-container': 'certifications', 'prev-achievements-container': 'achievements',
    'prev-references-container': 'references', 'prev-declaration-container': 'declaration',
    'prev-skills-container': 'skills', 'prev-languages-container': 'languages',
    'prev-hobbies-container': 'hobbies', 'prev-strengths-container': 'strengths',
  };
  const isVisible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const textLines = (el) => (el && el.innerText ? el.innerText : (el ? el.textContent : ''))
    .split(/\n+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const colourHex = (value) => {
    if (!value) return '';
    const hex = String(value).match(/#([0-9a-fA-F]{6})\b/);
    if (hex) return hex[1].toUpperCase();
    const rgb = String(value).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?/);
    if (rgb && (rgb[4] === undefined || parseFloat(rgb[4]) > 0)) {
      return [rgb[1], rgb[2], rgb[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    return '';
  };
  const luminance = (hex) => {
    const n = parseInt(hex, 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  };
  const sidebarColours = () => {
    const design = designState();
    const side = document.querySelector('#resumePreview .resume-sidebar');
    let bg = colourHex(design && design.sidebarColour);
    if (!bg && side) {
      const cs = getComputedStyle(side);
      bg = colourHex(cs.backgroundColor) || colourHex(cs.backgroundImage);
    }
    if (!bg) bg = '1E293B';
    let text = side ? colourHex(getComputedStyle(side).color) : '';
    // Guarantee readable sidebar text whatever the template/custom colour.
    if (!text || Math.abs(luminance(bg) - luminance(text)) < 0.35) {
      text = luminance(bg) > 0.62 ? '1E293B' : 'FFFFFF';
    }
    return { bg, text };
  };
  const headingColour = () => {
    const design = designState();
    const fromDesign = colourHex(design && design.headingColour);
    if (fromDesign) return fromDesign;
    const h4 = document.querySelector('#resumePreview .resume-main h4');
    return (h4 && colourHex(getComputedStyle(h4).color)) || '1E293B';
  };
  // Chip fill for Word: preview chips are often translucent
  // (rgba white on a dark sidebar), so blend over the column colour
  // to get the solid fill Word shading needs. Returns '' when the
  // preview chip has no fill (plain-text tag designs).
  const chipFill = (tag, container) => {
    const bg = getComputedStyle(tag).backgroundColor || '';
    const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?/);
    if (!m) return '';
    const alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (!(alpha > 0.03)) return '';
    const inSidebar = !!container.closest('.resume-sidebar');
    const baseHex = inSidebar ? sidebarColours().bg : 'FFFFFF';
    const base = [0, 2, 4].map(i => parseInt(baseHex.slice(i, i + 2), 16));
    return [Number(m[1]), Number(m[2]), Number(m[3])]
      .map((v, i) => Math.round(v * alpha + base[i] * (1 - alpha)).toString(16).padStart(2, '0'))
      .join('').toUpperCase();
  };
  const sectionHeading = (container, fallback) =>
    (container.querySelector('h4')?.textContent || fallback || '').replace(/\s+/g, ' ').trim();
  // Editable lines for one preview section: tag chips and language
  // items become bullet lines, item blocks keep their first line bold.
  const sectionParas = (container, opts) => {
    const align = opts.align;
    opts = { ...opts, borderColor: undefined, headingColor: undefined };
    const tags = container.querySelectorAll('.tag-list > span');
    if (tags.length) {
      const labels = [...tags].map(tag => tag.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const fill = chipFill(tags[0], container);
      const listEl = container.querySelector('.tag-list');
      const columnList = listEl && getComputedStyle(listEl).flexDirection === 'column';
      if (fill && !columnList) {
        // Shaded chip runs in one wrapping paragraph: looks like the
        // preview chips, stays fully editable Word text. NBSP padding
        // gives each chip its inner space; plain spaces between chips.
        const chipText = colourHex(getComputedStyle(tags[0]).color) || opts.color;
        const runs = [];
        labels.forEach((label, i) => {
          if (i) runs.push({ text: '  ' });
          runs.push({ text: '\u00A0' + label.replace(/ /g, '\u00A0') + '\u00A0', bold: true, color: chipText, shading: fill });
        });
        return para(runs, { ...opts, align, after: 60, line: 340 });
      }
      if (!fill && !columnList) {
        // Plain-text tag design (e.g. ATS Plain): one inline line.
        return para(labels.join('  ·  '), { ...opts, align, after: 40 });
      }
      return labels.map(label => para('•  ' + label,
        { ...opts, align, after: 40 })).join('');
    }
    const langs = container.querySelectorAll('.lang-item-preview');
    if (langs.length) {
      return [...langs].map(lang => para('•  ' + textLines(lang).join('  '),
        { ...opts, align, after: 40 })).join('');
    }
    const blocks = container.querySelectorAll('.item-block');
    if (blocks.length) {
      return [...blocks].map(block => { const lines = textLines(block); return lines.map((line, i) =>
        para(line, { ...opts, align, bold: i === 0, after: i === 0 ? 30 : (i === lines.length - 1 ? (opts.itemAfter ?? 60) : 60) })).join(''); }).join('');
    }
    const heading = sectionHeading(container);
    return textLines(container)
      .filter((line, i) => !(i === 0 && line.toUpperCase() === heading.toUpperCase()))
      .map(line => para(line, { ...opts, align })).join('');
  };
  const sectionXml = (container, opts) => {
    if (!isVisible(container)) return '';
    const body = sectionParas(container, opts);
    if (!body) return ''; // empty section: no heading in Word either
    const heading = sectionHeading(container, opts.fallback);
    return para(heading, {
      size: opts.headingSize || 23, bold: true, caps: true, before: opts.headingBefore ?? 240, after: 110,
      color: opts.headingColor, borderColor: opts.borderColor, align: opts.align,
    }) + body;
  };
  // Photo as a real embedded Word image (media part), or null.
  // Round photos are pre-cropped to a circle with transparent corners
  // on canvas: some viewers (iOS) ignore prstGeom ellipse and showed
  // the photo square. The white ring is drawn into the PNG too.
  const photoPart = async () => {
    const img = $('prev-photo');
    if (!img || !isVisible($('wrap-photo'))) return null;
    let src = img.getAttribute('src') || '';
    if (!src.startsWith('data:image/')) return null;
    // Selected shape wins (Rounded Box is the new-resume default;
    // saved resumes restore their saved shape into the select;
    // old 'square' = sharp corners, old 'circle' = round).
    const rawShape = document.getElementById('profilePhotoShape')?.value ||
      document.getElementById('resumePreview')?.dataset.photoShape || 'rounded';
    const shapeValue = ['rounded', 'square', 'circle'].includes(rawShape) ? rawShape : 'rounded';
    const round = shapeValue === 'circle';
    let mime = (src.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/) || [])[1] || '';
    // Re-encode through canvas: always for round (circle crop), and
    // for formats Word cannot rely on (webp/bmp).
    if (true) {
      try {
        if (!img.naturalWidth) await img.decode();
        const nw = img.naturalWidth || 300, nh = img.naturalHeight || 300;
        const c = document.createElement('canvas');
        const ctx = c.getContext('2d');
        if (round) {
          const side = Math.min(600, nw, nh) || 300;
          c.width = side; c.height = side;
          const crop = Math.min(nw, nh);
          ctx.beginPath();
          ctx.arc(side / 2, side / 2, side / 2, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, (nw - crop) / 2, (nh - crop) / 2, crop, crop, 0, 0, side, side);
          // White ring just inside the circle edge.
          ctx.beginPath();
          ctx.arc(side / 2, side / 2, side / 2 - Math.max(2, side * 0.012), 0, Math.PI * 2);
          ctx.lineWidth = Math.max(3, side * 0.02);
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
        } else {
          // Rounded Box (default): 3:4, all four corners clearly
          // curved, baked into alpha. Square/Box: 3:4 sharp corners,
          // no alpha corners. White ring drawn in for both.
          const W = 450, H = 600, R = shapeValue === 'rounded' ? 85 : 0;
          c.width = W; c.height = H;
          const cropW = Math.min(nw, nh * 0.75), cropH = cropW / 0.75;
          ctx.beginPath();
          if (R > 0) ctx.roundRect(0, 0, W, H, R); else ctx.rect(0, 0, W, H);
          ctx.clip();
          ctx.drawImage(img, (nw - cropW) / 2, (nh - cropH) / 2, cropW, cropH, 0, 0, W, H);
          ctx.beginPath();
          if (R > 0) ctx.roundRect(3, 3, W - 6, H - 6, R - 3); else ctx.rect(3, 3, W - 6, H - 6);
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
        }
        src = c.toDataURL('image/png'); mime = 'image/png';
      } catch (e) {
        // Fall back to the original bytes if canvas fails; a square
        // photo is better than no photo. Unsupported mime = no photo.
        if (!['image/png', 'image/jpeg', 'image/gif'].includes(mime)) return null;
      }
    }
    try {
      const binary = atob(src.split(',')[1] || '');
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (!bytes.length) return null;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
      const cx = round ? 1238400 : 1097280; // 1.35in round / 1.2in box
      const cy = round ? cx : 1463040; // box exactly 3:4 (1.2 x 1.6in)
      const xml = '<w:p><w:pPr><w:spacing w:before="0" w:after="180"/><w:jc w:val="center"/></w:pPr>' +
        '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
        `<wp:extent cx="${cx}" cy="${cy}"/>` +
        '<wp:docPr id="1" name="Photo"/>' +
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:nvPicPr><pic:cNvPr id="0" name="photo.' + ext + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="rIdPhoto"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
        // Plain rect geometry: roundness is in the PNG alpha itself,
        // so viewers that ignore ellipse geometry still show a circle.
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
        '' +
        '</pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
      return { bytes, ext, mime, xml };
    } catch (e) { return null; }
  };
  window.__rbBuildDocx = async () => {
    const name = candidateName();
    const title = fieldVal('input[data-preview="prev-title"]');
    const side = sidebarColours();
    const headColour = headingColour();
    const photo = await photoPart();

    /* ---- sidebar cell ---- */
    let sidebar = photo ? photo.xml : '';
    const contactAlign = alignFor('contact', document.querySelector('#resumePreview .contact-info'));
    const contactLines = [];
    if (isVisible($('wrap-email'))) contactLines.push($('prev-email').textContent.trim());
    textLines($('prev-contact-list')).forEach(line => contactLines.push(line));
    if (isVisible($('wrap-address'))) contactLines.push($('prev-address').textContent.trim());
    if (contactLines.filter(Boolean).length) {
      // No CONTACT heading: the preview shows contact lines directly
      // under the photo, so Word matches instead of inventing one.
      sidebar += contactLines.filter(Boolean).map((line, i) =>
        para(line, { size: 19, color: side.text, align: contactAlign, after: 50, before: i === 0 && photo ? 60 : 0 })).join('');
    }
    // Personal details exactly as shown in the preview (DOB already
    // numeric dd/mm/yyyy with no age), plus guardian / ID details.
    const detailRows = ['gender', 'marital', 'nationality', 'dob', 'linkedin',
      'passport', 'passport-expiry', 'visa', 'licence']
      .filter(key => isVisible($('wrap-' + key)) && $('prev-' + key).textContent.trim())
      .map(key => ({
        label: ($('wrap-' + key).querySelector('strong')?.textContent || '').replace(/\s+/g, ' ').trim(),
        value: $('prev-' + key).textContent.replace(/\s+/g, ' ').trim(),
      }));
    // Guardian rows parsed per item so "Father:" and the name stay in
    // one paragraph like the preview (textLines split the flex row
    // into a label line and a value line).
    const guardianRows = [...document.querySelectorAll('#prev-guardian-list .guardian-preview-item')]
      .map(item => ({
        label: (item.querySelector('strong')?.textContent || '').replace(/\s+/g, ' ').trim(),
        value: (item.querySelector('span')?.textContent || '').replace(/\s+/g, ' ').trim(),
      })).filter(row => row.label || row.value);
    const idVisible = isVisible($('prev-idcards-container'));
    const idLines = idVisible ? textLines($('prev-idcards-list')) : [];
    if (detailRows.length || guardianRows.length) {
      // No PERSONAL DETAILS heading in the preview either: it is a
      // ruled-off block under the contact lines, matched here with a
      // top border on the first row. NBSP after each label keeps
      // label and value together when the line wraps.
      const rows = [...detailRows, ...guardianRows];
      sidebar += rows.map((row, i) => para([
        { text: row.label + '\u00A0', bold: true }, { text: row.value },
      ], { size: 19, color: side.text, align: contactAlign, after: 50,
           before: i === 0 ? 200 : 0, borderTopColor: i === 0 ? side.text : undefined })).join('');
    }
    if (idLines.length) {
      const idH4 = $('prev-idcards-container')?.querySelector('h4');
      if (idH4 && isVisible(idH4)) {
        sidebar += para(sectionHeading($('prev-idcards-container'), 'ID DETAILS'),
          { size: 23, bold: true, caps: true, before: 240, after: 110, color: side.text, borderColor: side.text, align: alignFor('id', $('prev-idcards-container')) });
      }
      sidebar += idLines.map(line =>
        para(line, { size: 19, color: side.text, align: alignFor('id', $('prev-idcards-container')), after: 50 })).join('');
    }
    document.querySelectorAll('#resumePreview .resume-sidebar .sidebar-section').forEach(container => {
      sidebar += sectionXml(container, {
        size: 19, color: side.text, headingColor: side.text, borderColor: side.text,
        align: alignFor(KEY_BY_ID[container.id], container),
      });
    });
    if (!sidebar) sidebar = para('', { keepEmpty: true });

    /* ---- main cell ---- */
    const nameAlign = alignFor('name', document.querySelector('#resumePreview .header-section'));
    let main = para(name, { size: 58, bold: true, color: '111827', align: nameAlign, after: 60 }) +
      para(title, { size: 28, bold: true, color: headColour, align: nameAlign, after: 160 });
    document.querySelectorAll('#resumePreview .resume-main .content-section').forEach(container => {
      const key = KEY_BY_ID[container.id];
      const align = alignFor(key, container);
      if (key === 'declaration') {
        if (!isVisible(container)) return;
        const text = $('prev-declaration-text')?.textContent.replace(/\s+/g, ' ').trim() || '';
        if (!text) return;
        main += para(sectionHeading(container, 'DECLARATION'), {
          size: 25, bold: true, caps: true, before: 380, after: 130,
          color: headColour, borderColor: headColour, align,
        });
        main += para(text, { size: 22, color: '1F2937', align, after: 200, line: 288 });
        if (isVisible($('wrap-place')) && $('prev-place').textContent.trim()) {
          main += para([{ text: 'Place: ', bold: true }, { text: $('prev-place').textContent.trim() }],
            { size: 22, color: '1F2937', after: 60 });
        }
        if (isVisible($('wrap-date')) && $('prev-date').textContent.trim()) {
          main += para([{ text: 'Date: ', bold: true }, { text: $('prev-date').textContent.trim() }],
            { size: 22, color: '1F2937', after: 60 });
        }
        const decName = isVisible($('resume-name-box'))
          ? $('resume-name-box-text').textContent.trim() : '';
        if (decName) {
          main += para(decName, { size: 23, bold: true, color: '111827', align: 'right', before: 220, after: 0 });
        }
        return;
      }
      main += sectionXml(container, {
        size: 22, color: '1F2937', headingColor: headColour, borderColor: headColour, align,
        headingSize: 25, headingBefore: 380, line: 288, itemAfter: 150,
      });
    });

    const cell = (width, fill, margins, content) =>
      `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
      `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` +
      `<w:tcMar>${margins}</w:tcMar><w:vAlign w:val="top"/></w:tcPr>${content}</w:tc>`;
    const mar = (top, left, bottom, right) =>
      `<w:top w:w="${top}" w:type="dxa"/><w:left w:w="${left}" w:type="dxa"/>` +
      `<w:bottom w:w="${bottom}" w:type="dxa"/><w:right w:w="${right}" w:type="dxa"/>`;
    const table = '<w:tbl><w:tblPr><w:tblW w:w="11906" w:type="dxa"/>' +
      '<w:tblInd w:w="0" w:type="dxa"/><w:tblCellSpacing w:w="0" w:type="dxa"/>' +
      '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
        .map(edge => `<w:${edge} w:val="nil" w:sz="0" w:space="0" w:color="auto"/>`).join('') +
      '</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>' +
      '<w:tblGrid><w:gridCol w:w="3700"/><w:gridCol w:w="8206"/></w:tblGrid>' +
      // Exact row height (not atLeast): some viewers sized the row to
      // content and left white below the sidebar. 16780 twips leaves
      // room for the 1pt final paragraph inside the A4 page height.
      '<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="16780" w:hRule="exact"/></w:trPr>' +
      cell(3700, side.bg, mar(420, 300, 420, 300), sidebar) +
      cell(8206, 'FFFFFF', mar(480, 460, 420, 460), main) +
      '</w:tr></w:tbl>';
    const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' +
      table +
      // Word requires a paragraph after a table; keep it 1pt so the
      // full-height row + this paragraph still fit exactly one A4 page
      // (otherwise Word appends its own and shows a blank white page).
      '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>' +
      '<w:r><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:r></w:p>' +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      (photo ? `<Default Extension="${photo.ext}" ContentType="${photo.mime}"/>` : '') +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
    // Document defaults + Normal style in Arial, so no viewer falls
    // back to a serif default (iOS substituted Calibri with serif).
    const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults><w:rPrDefault><w:rPr>' +
      '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' +
      '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/>' +
      '<w:qFormat/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' +
      '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style></w:styles>';
    const files = [
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', content: documentXml },
      { name: 'word/styles.xml', content: stylesXml },
      {
        name: 'word/_rels/document.xml.rels',
        content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          (photo ? `<Relationship Id="rIdPhoto" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo.${photo.ext}"/>` : '') +
          '</Relationships>',
      },
    ];
    if (photo) {
      files.push({ name: 'word/media/photo.' + photo.ext, content: photo.bytes });
    }
    return zipStore(files);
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
          filter: (el) => !(el.id === 'rbSectionToolbar' || el.id === 'rbSectionLabel' ||
            (el.classList && el.classList.contains('rb-drag-handle'))),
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
    mkBtn('rbDocxBtn', 'fa-file-word', 'Word').addEventListener('click', async () => {
      try {
        const blob = await window.__rbBuildDocx();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = fileBase() + '.docx';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast('Word file downloaded: ' + fileBase() + '.docx');
      } catch (e) {
        console.error('Word export failed', e);
        toast('Word file could not be created. Please try Download PDF instead.');
      }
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
