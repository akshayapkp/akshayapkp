// Expose dynamic generator functions globally before DOM parsing completes
window.addContact = function() {
    const container = document.getElementById('contactList');
    if (!container) return;
    const html = `
        <div class="dynamic-item rb-contact-row">
            <button class="remove-btn" type="button" aria-label="Remove contact" onclick="this.parentElement.remove(); updateDynamicPreview('contact')"><i class="fas fa-trash"></i></button>
            <select class="contact-type" aria-label="Contact type" onchange="updateDynamicPreview('contact')">
                <option value="fas fa-phone" selected>Mobile</option>
                <option value="fab fa-whatsapp">WhatsApp</option>
            </select>
            <div class="phone-input-group">
                <select class="contact-country" aria-label="Country calling code" onchange="updateDynamicPreview('contact')"><option value="+91" selected>IN +91</option><option value="+971">AE +971</option><option value="+966">SA +966</option><option value="+974">QA +974</option><option value="+968">OM +968</option><option value="+965">KW +965</option><option value="+973">BH +973</option><option value="+1">US/CA +1</option><option value="+44">UK +44</option><option value="+61">AU +61</option><option value="+64">NZ +64</option><option value="+65">SG +65</option><option value="+60">MY +60</option><option value="+94">LK +94</option><option value="+977">NP +977</option><option value="+880">BD +880</option><option value="+92">PK +92</option><option value="+63">PH +63</option><option value="+27">ZA +27</option><option value="+49">DE +49</option><option value="+33">FR +33</option><option value="+39">IT +39</option><option value="+34">ES +34</option><option value="+353">IE +353</option><option value="+81">JP +81</option></select>
                <input type="tel" class="contact-num" maxlength="15" inputmode="tel" placeholder="Mobile number" oninput="validateInternationalMobile(this); updateDynamicPreview('contact')">
            </div>
            <span class="field-error contact-error" style="display:none;width:100%;"></span>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('contact');
};

// Guardian relationship dropdown handlers.
window.toggleGuardianRelations = function(trigger) {
    const picker = trigger?.closest('.rb-relation-picker');
    const menu = picker?.querySelector('.rb-relation-menu');
    if (!picker || !menu) return;
    const willOpen = menu.hidden;
    document.querySelectorAll('.rb-relation-menu').forEach(item => { item.hidden = true; });
    document.querySelectorAll('.rb-relation-trigger').forEach(item => item.setAttribute('aria-expanded', 'false'));
    menu.hidden = !willOpen;
    trigger.setAttribute('aria-expanded', String(willOpen));
};
window.selectGuardianRelation = function(option, value) {
    const picker = option?.closest('.rb-relation-picker');
    if (!picker) return;
    const hidden = picker.querySelector('.g-rel');
    const label = picker.querySelector('.rb-relation-value');
    const menu = picker.querySelector('.rb-relation-menu');
    const trigger = picker.querySelector('.rb-relation-trigger');
    if (hidden) hidden.value = value;
    if (label) label.textContent = value;
    if (menu) menu.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    updateDynamicPreview('guardian');
};
document.addEventListener('click', event => {
    if (event.target.closest('.rb-relation-picker')) return;
    document.querySelectorAll('.rb-relation-menu').forEach(item => { item.hidden = true; });
    document.querySelectorAll('.rb-relation-trigger').forEach(item => item.setAttribute('aria-expanded', 'false'));
});

window.addGuardian = function() {
    const container = document.getElementById('guardianList');
    if (!container) return;
    const html = `
        <div class="dynamic-item rb-guardian-row">
            <button class="remove-btn" type="button" aria-label="Remove guardian" onclick="this.parentElement.remove(); updateDynamicPreview('guardian')"><i class="fas fa-trash"></i></button>
            <div class="rb-relation-picker">
                <input type="hidden" class="g-rel" value="">
                <button type="button" class="rb-relation-trigger" aria-label="Choose relationship" aria-expanded="false" onclick="toggleGuardianRelations(this)"><span class="rb-relation-value">Select</span><i class="fas fa-chevron-down"></i></button>
                <div class="rb-relation-menu" hidden><button type="button" onclick="selectGuardianRelation(this,'Father')">Father</button><button type="button" onclick="selectGuardianRelation(this,'Mother')">Mother</button><button type="button" onclick="selectGuardianRelation(this,'Husband')">Husband</button><button type="button" onclick="selectGuardianRelation(this,'Wife')">Wife</button><button type="button" onclick="selectGuardianRelation(this,'Son')">Son</button><button type="button" onclick="selectGuardianRelation(this,'Daughter')">Daughter</button><button type="button" onclick="selectGuardianRelation(this,'Brother')">Brother</button><button type="button" onclick="selectGuardianRelation(this,'Sister')">Sister</button><button type="button" onclick="selectGuardianRelation(this,'Guardian')">Guardian</button><button type="button" onclick="selectGuardianRelation(this,'Grandfather')">Grandfather</button><button type="button" onclick="selectGuardianRelation(this,'Grandmother')">Grandmother</button><button type="button" onclick="selectGuardianRelation(this,'Uncle')">Uncle</button><button type="button" onclick="selectGuardianRelation(this,'Aunt')">Aunt</button><button type="button" onclick="selectGuardianRelation(this,'Other')">Other</button></div>
            </div>
            <input type="text" class="g-name" placeholder="Name" oninput="updateDynamicPreview('guardian')">
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('guardian');
};

window.addIDCard = function() {
    const container = document.getElementById('idCardsList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('idcard')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="id-type" placeholder="ID Name (e.g. Passport)" oninput="updateDynamicPreview('idcard')">
                <input type="text" class="id-number" placeholder="ID Number" oninput="updateDynamicPreview('idcard')">
                <input type="text" class="id-expiry" placeholder="Expiry Date (e.g. 12/2030)" style="grid-column: span 2;" oninput="updateDynamicPreview('idcard')">
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('idcard');
};

window.addEducation = function() {
    const container = document.getElementById('educationList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('edu')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="edu-degree" list="resumeDegreeOptions" placeholder="Degree / Qualification" oninput="updateDynamicPreview('edu')">
                <input type="text" class="edu-school" list="resumeUniversityOptions" placeholder="University / Board" oninput="updateDynamicPreview('edu')">
                <input type="text" class="edu-date" list="resumeSemesterOptions" placeholder="Year / Semester (e.g. 2016 - 2020)" oninput="updateDynamicPreview('edu')">
                <input type="text" class="edu-grade" placeholder="Percentage / CGPA / Grade" oninput="updateDynamicPreview('edu')">
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('edu');
};

window.addExperience = function() {
    const container = document.getElementById('experienceList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('exp')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="exp-title" list="resumeJobTitleOptions" placeholder="Job Title" oninput="updateDynamicPreview('exp')">
                <input type="text" class="exp-company" placeholder="Company Name" oninput="updateDynamicPreview('exp')">
                <input type="text" class="exp-date" placeholder="e.g. 2020 - Present" style="grid-column: span 2;" oninput="updateDynamicPreview('exp')">
                <label style="font-size:.78rem">From <input type="month" class="exp-start" oninput="updateDynamicPreview('exp')"></label>
                <label style="font-size:.78rem">To <input type="month" class="exp-end" oninput="updateDynamicPreview('exp')"></label>
                <label style="font-size:.82rem;grid-column:span 2"><input type="checkbox" class="exp-current" onchange="updateDynamicPreview('exp')"> Currently working here</label>
                <textarea class="exp-desc" placeholder="Responsibilities & Achievements..." rows="3" style="grid-column: span 2;" oninput="updateDynamicPreview('exp')"></textarea>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('exp');
};

window.addProject = function() {
    const container = document.getElementById('projectsList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('proj')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="proj-name" placeholder="Project Name" oninput="updateDynamicPreview('proj')">
                <input type="text" class="proj-tech" placeholder="Tech Used (e.g. React)" oninput="updateDynamicPreview('proj')">
                <textarea class="proj-desc" placeholder="Project Description..." rows="2" style="grid-column: span 2;" oninput="updateDynamicPreview('proj')"></textarea>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('proj');
};

window.addLanguage = function() {
    const container = document.getElementById('languagesList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('lang')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="lang-name" placeholder="Language (e.g. English)" oninput="updateDynamicPreview('lang')">
                <select class="lang-prof" onchange="updateDynamicPreview('lang')">
                    <option value="5">Native (5 Stars)</option>
                    <option value="4">Fluent (4 Stars)</option>
                    <option value="3">Intermediate (3 Stars)</option>
                    <option value="2">Basic (2 Stars)</option>
                    <option value="1">Beginner (1 Star)</option>
                </select>
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('lang');
};

window.addReference = function() {
    const container = document.getElementById('referencesList');
    if (!container) return;
    const html = `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('ref')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="ref-name" placeholder="Reference Name" oninput="updateDynamicPreview('ref')">
                <input type="text" class="ref-desig" placeholder="Designation" oninput="updateDynamicPreview('ref')">
                <input type="text" class="ref-comp" placeholder="Company Name" style="grid-column: span 2;" oninput="updateDynamicPreview('ref')">
                <input type="text" class="ref-mob" placeholder="Mobile No" oninput="updateDynamicPreview('ref')">
                <input type="email" class="ref-email" placeholder="Email ID" oninput="updateDynamicPreview('ref')">
            </div>
        </div>`;
    container.insertAdjacentHTML('beforeend', html);
    updateDynamicPreview('ref');
};

window.formatResumeMonth = function(value) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(value || '').trim());
    if (!match) return String(value || '');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return months[parseInt(match[2], 10) - 1] + ' ' + match[1];
};
window.experienceDateText = function(start, end, current, fallback) {
    if (!start && !end && !current) return fallback || '';
    const startText = start ? window.formatResumeMonth(start) : '';
    const endText = current ? 'Present' : (end ? window.formatResumeMonth(end) : '');
    let text = [startText, endText].filter(Boolean).join(' - ');
    const parse = (v) => { const m = /^(\d{4})-(\d{2})$/.exec(v || ''); return m ? (+m[1]) * 12 + (+m[2]) : null; };
    const s = parse(start);
    const e = current ? (new Date().getFullYear() * 12 + new Date().getMonth() + 1) : parse(end);
    if (s && e && e >= s) {
        const total = e - s + 1;
        const years = Math.floor(total / 12), months = total % 12;
        const parts = [];
        if (years) parts.push(years + (years === 1 ? ' yr' : ' yrs'));
        if (months) parts.push(months + (months === 1 ? ' mo' : ' mos'));
        if (parts.length) text += ' (' + parts.join(' ') + ')';
    }
    return text;
};

window.escapeResumeHtml = function(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
};

window.addCertification = function() {
    const container = document.getElementById('certificationsList');
    if (!container) return;
    container.insertAdjacentHTML('beforeend', `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('cert')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="cert-name" placeholder="Certification / Training" oninput="updateDynamicPreview('cert')">
                <input type="text" class="cert-issuer" placeholder="Issued by" oninput="updateDynamicPreview('cert')">
                <input type="month" class="cert-expiry" aria-label="Expiry month" oninput="updateDynamicPreview('cert')">
            </div>
        </div>`);
    updateDynamicPreview('cert');
};

window.addAchievement = function() {
    const container = document.getElementById('achievementsList');
    if (!container) return;
    container.insertAdjacentHTML('beforeend', `
        <div class="dynamic-item">
            <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('ach')"><i class="fas fa-trash"></i></button>
            <div class="form-grid">
                <input type="text" class="ach-title" placeholder="Achievement / Award" oninput="updateDynamicPreview('ach')">
                <input type="text" class="ach-year" placeholder="Year" oninput="updateDynamicPreview('ach')">
                <textarea class="ach-desc" placeholder="Details..." rows="2" style="grid-column: span 2;" oninput="updateDynamicPreview('ach')"></textarea>
            </div>
        </div>`);
    updateDynamicPreview('ach');
};

window.validateEmailField = function(input) {
    if (!input) return true;
    const val = input.value.trim();
    const errorEl = document.getElementById('err-email');
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!val) {
        input.classList.remove('invalid');
        if (errorEl) errorEl.style.display = 'none';
        return true;
    }
    if (!emailPattern.test(val)) {
        input.classList.add('invalid');
        if (errorEl) { errorEl.textContent = 'Enter a valid email address'; errorEl.style.display = 'block'; }
        return false;
    }
    input.classList.remove('invalid');
    if (errorEl) errorEl.style.display = 'none';
    return true;
};

// Expected national-number lengths for common destination countries.
// Countries not listed accept 7-15 digits (ITU E.164 national part range).
window.RESUME_MOBILE_LENGTHS = {
    '+91': [10], '+971': [9], '+966': [9], '+974': [8], '+968': [8],
    '+965': [8], '+973': [8], '+94': [9], '+977': [10], '+880': [10],
    '+92': [10], '+63': [10], '+65': [8], '+60': [9, 10], '+61': [9],
    '+64': [8, 9, 10], '+44': [10], '+1': [10]
};

window.validateInternationalMobile = function(input) {
    if (!input) return true;
    const row = input.closest('.dynamic-item');
    const countryCode = row?.querySelector('.contact-country')?.value || '+91';
    const digits = input.value.replace(/\D/g, '').slice(0, 15);
    if (input.value !== digits) input.value = digits;
    const errorEl = row ? row.querySelector('.contact-error') : null;
    const showError = (message) => {
        input.classList.add('invalid');
        if (errorEl) { errorEl.textContent = message; errorEl.style.display = 'block'; }
        return false;
    };
    if (!digits) {
        input.classList.remove('invalid');
        if (errorEl) errorEl.style.display = 'none';
        return true;
    }
    const lengths = window.RESUME_MOBILE_LENGTHS[countryCode];
    if (lengths && !lengths.includes(digits.length)) {
        return showError('Enter a ' + lengths.join(' or ') + '-digit mobile number for ' + countryCode);
    }
    if (!lengths && (digits.length < 7 || digits.length > 15)) {
        return showError('Enter a valid mobile number for ' + countryCode + ' (7-15 digits)');
    }
    if (countryCode === '+91' && !/^[6-9]/.test(digits)) {
        return showError('Indian mobile number must start with 6-9');
    }
    input.classList.remove('invalid');
    if (errorEl) errorEl.style.display = 'none';
    return true;
};

// Backward-compatible alias (older markup/handlers may still reference it).
window.validateIndianMobile = function(input) {
    return window.validateInternationalMobile(input);
};

window.updateDynamicPreview = function(type) {
    let html = '', targetId;

    if (type === 'contact') {
        const items = document.querySelectorAll('#contactList .dynamic-item');
        targetId = 'prev-contact-list';
        items.forEach(item => {
            const rawIcon = item.querySelector('.contact-type')?.value || 'fas fa-phone';
            const icon = ['fas fa-phone', 'fab fa-whatsapp'].includes(rawIcon) ? rawIcon : 'fas fa-phone';
            const countryCode = item.querySelector('.contact-country')?.value || '+91';
            const num = item.querySelector('.contact-num')?.value.trim() || '';
            if (num) {
                html += `<p style="margin-bottom: 0.5rem; display: flex; align-items: center; gap: 8px;"><i class="${icon}"></i> <span>${window.escapeResumeHtml(countryCode)} ${window.escapeResumeHtml(num)}</span></p>`;
            }
        });
    }
    else if (type === 'guardian') {
        const items = document.querySelectorAll('#guardianList .dynamic-item');
        targetId = 'prev-guardian-list';
        items.forEach(item => {
            const rel = item.querySelector('.g-rel')?.value.trim() || '';
            const name = item.querySelector('.g-name')?.value.trim() || '';
            if (rel || name) {
                html += `<p class="guardian-preview-item" style="margin-bottom:0;"><strong>${rel ? window.escapeResumeHtml(rel) + ':' : 'Guardian:'}</strong> <span>${window.escapeResumeHtml(name)}</span></p>`;
            }
        });
        const detailsContainer = document.getElementById('personal-details-block');
        if (detailsContainer) {
            detailsContainer.style.display = (html || detailsContainer.textContent.trim().length > 0) ? '' : 'none';
        }
    }
    else if (type === 'idcard') {
        const items = document.querySelectorAll('#idCardsList .dynamic-item');
        targetId = 'prev-idcards-list';
        items.forEach(item => {
            const idType = item.querySelector('.id-type')?.value.trim() || '';
            const num = item.querySelector('.id-number')?.value.trim() || '';
            const exp = item.querySelector('.id-expiry')?.value.trim() || '';

            if (idType || num || exp) {
                html += `
                    <div class="item-block" style="background: rgba(100,100,100,0.1); padding: 8px; border-radius: 4px; font-size: 0.85rem;">
                        ${idType ? `<strong>${window.escapeResumeHtml(idType)}</strong><br>` : ''}
                        ${num ? `No: ${window.escapeResumeHtml(num)}<br>` : ''}
                        ${exp ? `Exp: ${window.escapeResumeHtml(exp)}` : ''}
                    </div>`;
            }
        });
        const detailsContainer = document.getElementById('personal-details-block');
        if (detailsContainer) {
            detailsContainer.style.display = (html || detailsContainer.textContent.trim().length > 0) ? '' : 'none';
        }
    }
    else if (type === 'edu') {
        const items = document.querySelectorAll('#educationList .dynamic-item');
        targetId = 'prev-education-list';
        items.forEach(item => {
            const deg = item.querySelector('.edu-degree')?.value.trim() || '';
            const school = item.querySelector('.edu-school')?.value.trim() || '';
            const date = item.querySelector('.edu-date')?.value.trim() || '';
            const grade = item.querySelector('.edu-grade')?.value.trim() || '';
            if (deg || school || date || grade) {
                html += `
                    <div class="item-block">
                        <div class="item-header"><span>${window.escapeResumeHtml(deg)}</span><span>${window.escapeResumeHtml(date)}</span></div>
                        <div class="item-sub">${window.escapeResumeHtml(school)}${grade ? (school ? ' · ' : '') + window.escapeResumeHtml(grade) : ''}</div>
                    </div>`;
            }
        });
    }
    else if (type === 'exp') {
        const items = document.querySelectorAll('#experienceList .dynamic-item');
        targetId = 'prev-experience-list';
        items.forEach(item => {
            const title = item.querySelector('.exp-title')?.value.trim() || '';
            const comp = item.querySelector('.exp-company')?.value.trim() || '';
            const date = window.experienceDateText(
                item.querySelector('.exp-start')?.value || '',
                item.querySelector('.exp-end')?.value || '',
                !!item.querySelector('.exp-current')?.checked,
                item.querySelector('.exp-date')?.value.trim() || '');
            const desc = item.querySelector('.exp-desc')?.value.trim() || '';
            if (title || comp || date || desc) {
                html += `
                    <div class="item-block">
                        <div class="item-header"><span>${window.escapeResumeHtml(title)}</span><span>${window.escapeResumeHtml(date)}</span></div>
                        <div class="item-sub">${window.escapeResumeHtml(comp)}</div>
                        <p>${window.escapeResumeHtml(desc)}</p>
                    </div>`;
            }
        });
    }
    else if (type === 'proj') {
        const items = document.querySelectorAll('#projectsList .dynamic-item');
        targetId = 'prev-projects-list';
        items.forEach(item => {
            const name = item.querySelector('.proj-name')?.value.trim() || '';
            const tech = item.querySelector('.proj-tech')?.value.trim() || '';
            const desc = item.querySelector('.proj-desc')?.value.trim() || '';
            if (name || tech || desc) {
                html += `
                    <div class="item-block">
                        <div class="item-header"><span>${window.escapeResumeHtml(name)}</span><span style="font-weight: normal; font-size: 0.85rem">${window.escapeResumeHtml(tech)}</span></div>
                        <p>${window.escapeResumeHtml(desc)}</p>
                    </div>`;
            }
        });
    }
    else if (type === 'lang') {
        const items = document.querySelectorAll('#languagesList .dynamic-item');
        targetId = 'prev-languages-list';
        items.forEach(item => {
            const name = item.querySelector('.lang-name')?.value.trim() || '';
            const score = parseInt(item.querySelector('.lang-prof')?.value || '5', 10);
            if (name) {
                let starsHtml = '';
                for (let i = 1; i <= 5; i++) {
                    starsHtml += (i <= score) ? '<i class="fas fa-star"></i>' : '<i class="far fa-star"></i>';
                }
                html += `<div class="lang-item-preview"><span>${window.escapeResumeHtml(name)}</span><div class="stars">${starsHtml}</div></div>`;
            }
        });
    }
    else if (type === 'ref') {
        const items = document.querySelectorAll('#referencesList .dynamic-item');
        targetId = 'prev-references-list';
        items.forEach(item => {
            const name = item.querySelector('.ref-name')?.value.trim() || '';
            const desig = item.querySelector('.ref-desig')?.value.trim() || '';
            const comp = item.querySelector('.ref-comp')?.value.trim() || '';
            const mob = item.querySelector('.ref-mob')?.value.trim() || '';
            const email = item.querySelector('.ref-email')?.value.trim() || '';
            if (name || desig || comp || mob || email) {
                html += `
                    <div class="item-block">
                        <div class="item-header"><span>${window.escapeResumeHtml(name)}</span></div>
                        ${desig || comp ? `<div class="item-sub">${window.escapeResumeHtml(desig)}${desig && comp ? ' at ' : ''}${window.escapeResumeHtml(comp)}</div>` : ''}
                        <p style="font-size: 0.85rem; margin-top: 4px;">
                            ${mob ? `<i class="fas fa-phone"></i> ${window.escapeResumeHtml(mob)} &nbsp;&nbsp;` : ''}
                            ${email ? `<i class="fas fa-envelope"></i> ${window.escapeResumeHtml(email)}` : ''}
                        </p>
                    </div>`;
            }
        });
    }
    else if (type === 'cert') {
        targetId = 'prev-certifications-list';
        document.querySelectorAll('#certificationsList .dynamic-item').forEach(item => {
            const name = item.querySelector('.cert-name')?.value.trim() || '';
            const issuer = item.querySelector('.cert-issuer')?.value.trim() || '';
            const expiry = item.querySelector('.cert-expiry')?.value.trim() || '';
            if (name || issuer || expiry) {
                const expText = expiry ? 'Valid till ' + window.formatResumeMonth(expiry) : '';
                html += `<div class="item-block"><div class="item-header"><span>${window.escapeResumeHtml(name)}</span><span>${window.escapeResumeHtml(expText)}</span></div><div class="item-sub">${window.escapeResumeHtml(issuer)}</div></div>`;
            }
        });
    }
    else if (type === 'ach') {
        targetId = 'prev-achievements-list';
        document.querySelectorAll('#achievementsList .dynamic-item').forEach(item => {
            const title = item.querySelector('.ach-title')?.value.trim() || '';
            const year = item.querySelector('.ach-year')?.value.trim() || '';
            const desc = item.querySelector('.ach-desc')?.value.trim() || '';
            if (title || year || desc) {
                html += `<div class="item-block"><div class="item-header"><span>${window.escapeResumeHtml(title)}</span><span>${window.escapeResumeHtml(year)}</span></div><p>${window.escapeResumeHtml(desc)}</p></div>`;
            }
        });
    }
    const targetElem = document.getElementById(targetId);
    if (targetElem) targetElem.innerHTML = html;
    // Empty sections must not print an empty heading.
    const containerByType = { edu:'prev-education-container', exp:'prev-experience-container',
        proj:'prev-projects-container', ref:'prev-references-container',
        lang:'prev-languages-container', idcard:'prev-idcards-container',
        cert:'prev-certifications-container', ach:'prev-achievements-container' };
    const containerId = containerByType[type];
    if (containerId) {
        const container = document.getElementById(containerId);
        const toggle = document.querySelector(`input[data-toggle="${containerId}"]`);
        if (container) container.style.display = (html && (!toggle || toggle.checked)) ? 'block' : 'none';
    }
};

/* Phase 7: additional categories (generic Auto Fill content only) */
const EXTRA_CATEGORIES = {
    "nursing": {
        "title": "Staff Nurse",
        "summary": "Compassionate and qualified staff nurse dedicated to safe, quality patient care, accurate documentation and teamwork with doctors and families.",
        "skills": "Patient Care, Medication Administration, IV Therapy, Wound Care, Vital Monitoring, Infection Control, Medical Records",
        "strengths": "Compassionate, Responsible, Calm under pressure, Detail-oriented",
        "hobbies": "Reading, Community Service, Music",
        "education": [
            "SSLC",
            "Plus Two (Science)",
            "GNM / BSc Nursing"
        ],
        "expTitle": "Staff Nurse",
        "expDesc": "Provided bedside nursing care, administered medication, monitored patient vitals and maintained accurate nursing records.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Arabic",
                "2"
            ]
        ]
    },
    "pharmacist": {
        "title": "Pharmacist",
        "summary": "Qualified pharmacist experienced in dispensing medicines accurately, counselling patients and managing pharmacy stock and records.",
        "skills": "Dispensing, Prescription Review, Patient Counselling, Stock Management, Billing, Drug Storage",
        "strengths": "Accurate, Responsible, Patient-focused, Organized",
        "hobbies": "Reading, Health Awareness, Music",
        "education": [
            "SSLC",
            "Plus Two (Science)",
            "D.Pharm / B.Pharm"
        ],
        "expTitle": "Pharmacist",
        "expDesc": "Dispensed medicines against prescriptions, counselled patients on dosage and maintained stock and expiry records.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "civil": {
        "title": "Civil Engineer",
        "summary": "Civil engineer skilled in site supervision, estimation, drawings and quality control, committed to completing projects safely and on schedule.",
        "skills": "Site Supervision, Estimation, AutoCAD, Quantity Surveying, Quality Control, Project Coordination",
        "strengths": "Detail-oriented, Leadership, Problem solver, Responsible",
        "hobbies": "Reading, Travelling, Sports",
        "education": [
            "SSLC",
            "Plus Two",
            "Diploma / BTech in Civil Engineering"
        ],
        "expTitle": "Civil Engineer",
        "expDesc": "Supervised site works, checked drawings and measurements, coordinated contractors and ensured quality and safety.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Tamil",
                "2"
            ]
        ]
    },
    "software": {
        "title": "Software Developer",
        "summary": "Software developer skilled in building web applications, writing clean code and solving problems, eager to contribute to a growing technology team.",
        "skills": "JavaScript, HTML, CSS, React, Node.js, SQL, Git, REST APIs",
        "strengths": "Problem solver, Quick learner, Analytical, Team player",
        "hobbies": "Coding, Technology, Music",
        "education": [
            "SSLC",
            "Plus Two",
            "Degree / Diploma in Computer Science"
        ],
        "expTitle": "Software Developer",
        "expDesc": "Developed and maintained web application features, fixed bugs and collaborated with the team using Git.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "marketing": {
        "title": "Digital Marketing Executive",
        "summary": "Creative digital marketing executive experienced in social media, content and online advertising that increases reach, leads and sales.",
        "skills": "Social Media Marketing, Content Writing, SEO, Google Ads, Meta Ads, Canva, Analytics",
        "strengths": "Creative, Target-oriented, Communication, Analytical",
        "hobbies": "Photography, Social Media, Travelling",
        "education": [
            "SSLC",
            "Plus Two",
            "Degree / Digital Marketing Course"
        ],
        "expTitle": "Digital Marketing Executive",
        "expDesc": "Planned social media content and ad campaigns, tracked results and improved engagement and enquiries.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "hr": {
        "title": "HR / Administration Executive",
        "summary": "Organized HR and administration executive experienced in recruitment support, employee records, payroll coordination and office administration.",
        "skills": "Recruitment, Employee Records, Payroll Support, MS Office, Documentation, Office Administration",
        "strengths": "Organized, Confidential, Communication, People-friendly",
        "hobbies": "Reading, Music, Community Activities",
        "education": [
            "SSLC",
            "Plus Two",
            "Degree (BBA / BCom / BA)"
        ],
        "expTitle": "HR / Admin Executive",
        "expDesc": "Supported recruitment and joining formalities, maintained employee files and coordinated daily office administration.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "receptionist": {
        "title": "Receptionist / Front Office Executive",
        "summary": "Friendly front office executive skilled in greeting visitors, handling calls and appointments and keeping the reception area professional.",
        "skills": "Customer Service, Telephone Handling, Appointments, MS Office, Billing Support, Communication",
        "strengths": "Pleasant, Punctual, Organized, Communication",
        "hobbies": "Reading, Music, Travelling",
        "education": [
            "SSLC",
            "Plus Two",
            "Degree / Diploma"
        ],
        "expTitle": "Receptionist",
        "expDesc": "Welcomed visitors and customers, handled phone calls and appointments and supported front-desk billing and records.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Arabic",
                "2"
            ]
        ]
    },
    "cashier": {
        "title": "Cashier",
        "summary": "Accurate and trustworthy cashier experienced in billing, cash and card payments, daily cash reconciliation and customer service.",
        "skills": "Billing, Cash Handling, POS Systems, UPI/Card Payments, Daily Reconciliation, Customer Service",
        "strengths": "Honest, Accurate, Fast, Customer-focused",
        "hobbies": "Music, Sports, Reading",
        "education": [
            "SSLC",
            "Plus Two"
        ],
        "expTitle": "Cashier",
        "expDesc": "Handled billing and payments accurately, reconciled daily cash and assisted customers at the counter.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "storekeeper": {
        "title": "Store Keeper / Warehouse Assistant",
        "summary": "Responsible store keeper experienced in stock receiving, inventory records, issuing materials and keeping the store organized and accurate.",
        "skills": "Inventory Management, Stock Records, Material Issue, GRN, Excel, Warehouse Safety",
        "strengths": "Organized, Accurate, Responsible, Hardworking",
        "hobbies": "Sports, Reading, Music",
        "education": [
            "SSLC",
            "Plus Two"
        ],
        "expTitle": "Store Keeper",
        "expDesc": "Received and issued materials, maintained stock registers and verified inventory against records.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Arabic",
                "2"
            ]
        ]
    },
    "welder": {
        "title": "Welder / Fitter",
        "summary": "Skilled welder and fitter experienced in arc/MIG welding, fabrication and fitting work, following safety standards and quality finishing.",
        "skills": "Arc Welding, MIG Welding, Fabrication, Cutting, Fitting, Safety Procedures",
        "strengths": "Hardworking, Safety-conscious, Precise, Reliable",
        "hobbies": "Sports, Music, Repair Work",
        "education": [
            "SSLC",
            "ITI (Welder / Fitter)"
        ],
        "expTitle": "Welder / Fitter",
        "expDesc": "Performed welding and fabrication jobs, read measurements and completed work with quality finishing and safety.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Tamil",
                "2"
            ]
        ]
    },
    "actechnician": {
        "title": "AC / CCTV Technician",
        "summary": "Skilled AC and CCTV technician experienced in installation, servicing and fault repair for homes, shops and offices.",
        "skills": "AC Installation & Service, CCTV Installation, Wiring, Fault Finding, Maintenance, Customer Service",
        "strengths": "Problem solver, Hardworking, Punctual, Detail-oriented",
        "hobbies": "Technology, Sports, Music",
        "education": [
            "SSLC",
            "ITI / AC & Refrigeration Course"
        ],
        "expTitle": "AC / CCTV Technician",
        "expDesc": "Installed and serviced air conditioners and CCTV systems, diagnosed faults and completed repairs on time.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "designer": {
        "title": "Graphic Designer",
        "summary": "Creative graphic designer skilled in branding, social media creatives and print design with strong colour and layout sense.",
        "skills": "Photoshop, Illustrator, CorelDRAW, Canva, Branding, Social Media Design, Print Design",
        "strengths": "Creative, Detail-oriented, Deadline-focused, Visual sense",
        "hobbies": "Drawing, Photography, Music",
        "education": [
            "SSLC",
            "Plus Two",
            "Diploma in Graphic Design"
        ],
        "expTitle": "Graphic Designer",
        "expDesc": "Designed posters, social media creatives and branding materials, delivering print-ready files on schedule.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "2"
            ]
        ]
    },
    "bank": {
        "title": "Bank / Finance Executive",
        "summary": "Detail-oriented banking and finance executive skilled in customer accounts, documentation, KYC and financial product support.",
        "skills": "Customer Accounts, KYC Documentation, Banking Operations, MS Excel, Customer Service, Compliance",
        "strengths": "Trustworthy, Accurate, Communication, Organized",
        "hobbies": "Reading, Finance, Music",
        "education": [
            "SSLC",
            "Plus Two",
            "Degree (BCom / BBA)"
        ],
        "expTitle": "Bank / Finance Executive",
        "expDesc": "Assisted customers with accounts and documentation, verified KYC records and supported daily branch operations.",
        "languages": [
            [
                "English",
                "4"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ]
        ]
    },
    "housekeeping": {
        "title": "Housekeeping Staff",
        "summary": "Hardworking housekeeping professional experienced in cleaning, room preparation and hygiene standards for hotels, hospitals and offices.",
        "skills": "Cleaning & Hygiene, Room Preparation, Laundry Support, Waste Management, Teamwork",
        "strengths": "Hardworking, Hygienic, Reliable, Punctual",
        "hobbies": "Music, Cooking, Sports",
        "education": [
            "SSLC"
        ],
        "expTitle": "Housekeeping Staff",
        "expDesc": "Cleaned and prepared rooms and common areas to hygiene standards and supported laundry and waste handling.",
        "languages": [
            [
                "English",
                "2"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Arabic",
                "2"
            ]
        ]
    },
    "waiter": {
        "title": "Waiter / F&B Service Staff",
        "summary": "Energetic waiter experienced in table service, order taking and guest satisfaction in restaurants and hotels.",
        "skills": "Table Service, Order Taking, Menu Knowledge, Billing Support, Guest Relations, Hygiene",
        "strengths": "Friendly, Fast, Team player, Customer-focused",
        "hobbies": "Cooking, Music, Sports",
        "education": [
            "SSLC",
            "Plus Two / Hotel Management Course"
        ],
        "expTitle": "Waiter",
        "expDesc": "Served guests at tables, took orders accurately and ensured a pleasant dining experience.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "3"
            ],
            [
                "Arabic",
                "2"
            ]
        ]
    },
    "beautician": {
        "title": "Beautician",
        "summary": "Skilled beautician experienced in facial, hair, makeup and bridal services, with a friendly approach and neat, quality finishing.",
        "skills": "Facial Treatments, Hair Cutting & Styling, Makeup, Bridal Makeup, Mehndi, Customer Consultation",
        "strengths": "Creative, Patient, Customer-focused, Detail-oriented",
        "hobbies": "Makeup Art, Drawing, Music",
        "education": [
            "SSLC",
            "Beautician Course"
        ],
        "expTitle": "Beautician",
        "expDesc": "Provided facial, hair and makeup services including bridal packages, ensuring customer satisfaction.",
        "languages": [
            [
                "English",
                "3"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "2"
            ]
        ]
    },
    "tailor": {
        "title": "Tailor",
        "summary": "Experienced tailor skilled in cutting, stitching and alteration of garments with accurate measurements and quality finishing on time.",
        "skills": "Cutting, Stitching, Measurements, Alterations, Pattern Making, Machine Handling",
        "strengths": "Precise, Patient, Creative, Reliable",
        "hobbies": "Craft Work, Drawing, Music",
        "education": [
            "SSLC",
            "Tailoring Course"
        ],
        "expTitle": "Tailor",
        "expDesc": "Took measurements, cut and stitched garments and completed alterations with neat finishing on schedule.",
        "languages": [
            [
                "English",
                "2"
            ],
            [
                "Malayalam",
                "5"
            ],
            [
                "Hindi",
                "2"
            ]
        ]
    }
};
window.__rbExtraCategories = EXTRA_CATEGORIES;

const generatedContentIndex = { summary: 0, hobbies: 0, strengths: 0, skills: 0 };
const generatedContent = {
    general: {
        summary: ['Motivated professional seeking a challenging position where I can contribute to organizational success and continue professional growth.', 'Results-oriented professional with strong communication, teamwork and problem-solving abilities.', 'Dedicated individual eager to bring reliability, adaptability and a positive attitude to a progressive organization.'],
        hobbies: ['Reading, Writing, Travelling', 'Learning new skills, Music, Community activities', 'Photography, Sports, Volunteering'],
        strengths: ['Hardworking, Positive attitude, Adaptable, Teamwork', 'Quick learner, Reliable, Organized, Problem solver', 'Leadership, Communication, Time management, Creativity'],
        skills: ['Communication, Teamwork, Problem Solving, Time Management', 'Microsoft Office, Customer Service, Organization, Adaptability', 'Planning, Documentation, Presentation, Critical Thinking']
    },
    teacher: {
        summary: ['Dedicated educator committed to fostering student development through engaging lessons and a supportive classroom environment.', 'Passionate teacher skilled in classroom management, lesson planning and student assessment.', 'Creative education professional focused on inclusive learning and measurable student progress.'],
        hobbies: ['Drawing, Painting, Reading, Story Telling', 'Public Speaking, Music, Educational activities', 'Writing, Travelling, Community service'],
        strengths: ['Patient with students, Classroom management, Honest and punctual, Adaptable', 'Creative teaching, Communication, Leadership, Motivating', 'Empathy, Planning, Organization, Continuous learning'],
        skills: ['Classroom Management, Lesson Planning, Student Assessment, Communication', 'Presentation, Leadership, Curriculum Planning, Microsoft Office', 'Child Development, Public Speaking, Educational Technology, Teamwork']
    },
    sales: {
        summary: ['Hardworking sales professional focused on achieving targets, supporting customers and contributing to business growth.', 'Customer-focused sales executive with strong communication and product knowledge.', 'Target-oriented professional experienced in building relationships and converting opportunities into results.'],
        hobbies: ['Reading, Networking, Travelling', 'Craft Work, Writing, Sports', 'Music, Public Speaking, Social activities'],
        strengths: ['Customer-focused, Persuasive communication, Target-oriented, Confident', 'Negotiation, Relationship building, Energetic, Resilient', 'Positive attitude, Listening, Product knowledge, Teamwork'],
        skills: ['Customer Service, Sales, Communication, Teamwork, Product Knowledge', 'Retail Operations, Negotiation, Lead Generation, CRM, Target Achievement', 'Visual Merchandising, Billing, Relationship Management, Presentation']
    },
    medical: {
        summary: ['Committed healthcare professional dedicated to quality patient care, accurate procedures and continuous learning.', 'Responsible medical professional with a patient-first approach and strong clinical support skills.', 'Detail-oriented healthcare worker committed to safety, compassion and reliable clinical service.'],
        hobbies: ['Reading, Community Service, Writing', 'Craft Work, Health awareness, Music', 'Volunteering, Travelling, Learning'],
        strengths: ['Patient care, Attention to detail, Calm under pressure, Responsible', 'Empathy, Discipline, Observation, Teamwork', 'Compassionate, Safety-conscious, Reliable, Quick learner'],
        skills: ['Laboratory Assistance, Sample Handling, ECG, Nebulization, IV', 'Patient Care, Vital Monitoring, Medical Records, Reception', 'First Aid, Infection Control, Healthcare Communication, Teamwork']
    },
    accountant: {
        summary: ['Detail-oriented accounting professional seeking to apply accounting knowledge, financial software skills and organizational ability.', 'Analytical finance professional committed to accurate records, timely reporting and responsible financial operations.', 'Organized accountant with strong numerical ability and a focus on compliance and business support.'],
        hobbies: ['Reading, Writing, Learning finance', 'Travelling, Music, Volunteering', 'Technology, Research, Community activities'],
        strengths: ['Numerical accuracy, Integrity, Time management, Analytical thinking', 'Attention to detail, Organization, Confidentiality, Problem solving', 'Planning, Responsibility, Communication, Decision making'],
        skills: ['Accounting, Team Leadership, Communication, Negotiation, Management', 'Tally, SAP Finance, Excel, Bookkeeping, GST, Financial Reporting', 'Accounts Payable, Accounts Receivable, Reconciliation, Auditing']
    },
    mechanical: {
        summary: ['Certified mechanical QA/QC and NDT professional committed to precision, safety and reliable inspection results.', 'Safety-focused mechanical professional experienced in inspection, testing and quality documentation.', 'Detail-oriented NDT technician dedicated to standards, accuracy and continuous technical learning.'],
        hobbies: ['Reading, Technical learning, Travelling', 'Safety awareness, Sports, Photography', 'Research, Volunteering, Fitness'],
        strengths: ['Safety-conscious, Quality-focused, Problem solving, Discipline', 'Attention to detail, Technical aptitude, Team collaboration, Reliability', 'Inspection mindset, Documentation, Patience, Continuous learning'],
        skills: ['QA/QC Mechanical, Ultrasonic Testing, Radiographic Testing', 'Magnetic Particle Testing, Welding Inspection, HSE Management', 'Visual Inspection, Documentation, Safety Standards, Quality Control']
    },
    gulf: {
        summary: ['Hardworking and adaptable professional seeking employment in the Gulf region, with strong customer service, teamwork and communication skills. Ready to relocate and join immediately.'],
        hobbies: ['Reading, Travelling, Sports'],
        strengths: ['Hardworking, Adaptable, Physically fit, Quick learner'],
        skills: ['Customer Service, Communication, Teamwork, Time Management, Basic Computer, Cash Handling']
    },
    driver: {
        summary: ['Responsible and experienced driver with a clean driving record, good route knowledge and a strong commitment to passenger and vehicle safety.'],
        hobbies: ['Travelling, Music, Sports'],
        strengths: ['Punctual, Responsible, Calm under pressure, Alert'],
        skills: ['Safe Driving, Route Knowledge, Vehicle Maintenance, Navigation Apps, Customer Service, Time Management']
    },
    technician: {
        summary: ['Skilled technician experienced in installation, maintenance and repair work, following safety standards and delivering quality workmanship on time.'],
        hobbies: ['Repair work, Reading, Sports'],
        strengths: ['Problem solver, Safety-conscious, Hardworking, Detail-oriented'],
        skills: ['Electrical Wiring, Plumbing, Maintenance, Fault Finding, Power Tools, Safety Procedures']
    },
    nurse: {
        summary: ['Compassionate nursing professional dedicated to quality patient care, accurate documentation and supporting doctors and families with empathy.'],
        hobbies: ['Reading, Community Service, Music'],
        strengths: ['Compassionate, Patient, Responsible, Calm under pressure'],
        skills: ['Patient Care, Vital Monitoring, Medication Administration, Wound Care, Medical Records, Infection Control']
    },
    it: {
        summary: ['Detail-oriented computer operator skilled in data entry, office software and accurate documentation, seeking to support efficient office operations.'],
        hobbies: ['Reading, Technology, Music'],
        strengths: ['Accuracy, Quick learner, Organized, Time management'],
        skills: ['MS Office, Excel, Data Entry, Typing, Internet & Email, Documentation']
    },
    hotel: {
        summary: ['Energetic hospitality professional experienced in food preparation, kitchen hygiene and guest service in fast-paced environments.'],
        hobbies: ['Cooking, Music, Travelling'],
        strengths: ['Hardworking, Hygienic, Team player, Adaptable'],
        skills: ['Food Preparation, Kitchen Hygiene, Customer Service, Teamwork, Stock Handling, Time Management']
    },
    security: {
        summary: ['Alert and disciplined security professional experienced in access control, patrolling and incident reporting, committed to protecting people and property.'],
        hobbies: ['Fitness, Sports, Reading'],
        strengths: ['Alert, Disciplined, Physically fit, Honest'],
        skills: ['Access Control, Patrolling, CCTV Monitoring, Incident Reporting, First Aid, Communication']
    },
    fresher: {
        summary: ['Motivated fresher eager to start a professional career, with strong learning ability, communication skills and a positive attitude towards teamwork.'],
        hobbies: ['Reading, Music, Sports'],
        strengths: ['Quick learner, Hardworking, Positive attitude, Adaptable'],
        skills: ['Communication, Computer Basics, Teamwork, Quick Learning, Time Management']
    },
    psc: {
        summary: ['Dedicated and disciplined candidate preparing for government service, with strong academic background, computer knowledge and commitment to public service.'],
        hobbies: ['Reading, Current Affairs, Writing'],
        strengths: ['Disciplined, Honest, Hardworking, Detail-oriented'],
        skills: ['Computer Knowledge, Typing, Documentation, Communication, General Knowledge']
    },
    tailoring: {
        summary: ['Creative and skilled professional experienced in tailoring/beauty services, customer consultation and delivering neat, quality finishing on time.'],
        hobbies: ['Craft Work, Drawing, Music'],
        strengths: ['Creative, Patient, Detail-oriented, Customer-focused'],
        skills: ['Stitching, Cutting, Measurements, Beauty Treatments, Customer Service, Design Sense']
    },
};
Object.entries(EXTRA_CATEGORIES).forEach(([key, c]) => {
    generatedContent[key] = { summary: [c.summary], hobbies: [c.hobbies], strengths: [c.strengths], skills: [c.skills] };
});

window.generateResumeContent = function(type) {
    const category = document.getElementById('resumeCategory')?.value || 'general';
    const options = generatedContent[category]?.[type];
    if (options?.length) {
        const index = generatedContentIndex[type] % options.length;
        generatedContentIndex[type] += 1;
        const field = document.querySelector({ summary: '#summaryInput', hobbies: '#hobbies', strengths: '#strengths', skills: '#skills' }[type]);
        if (field) {
            field.value = options[index];
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
            const toggle = document.querySelector(`[data-toggle="prev-${type === 'summary' ? 'summary' : `${type}-container`}"]`);
            if (toggle && !toggle.checked) { toggle.checked = true; toggle.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        return;
    }
    const content = {
        general: {
            summary: 'Motivated professional seeking a challenging position where I can use my skills, contribute to organizational success and continue professional growth.',
            hobbies: 'Reading, Writing, Travelling, Learning new skills',
            strengths: 'Hardworking, Positive attitude, Adaptable, Teamwork'
        },
        teacher: {
            summary: 'Dedicated and passionate educator committed to fostering student development in a nurturing and inclusive classroom environment. Skilled in communication, classroom management and lesson planning.',
            hobbies: 'Drawing, Painting, Reading, Story Telling, Public Speaking',
            strengths: 'Patient with students, Classroom management, Honest and punctual, Adaptable, Motivating'
        },
        sales: {
            summary: 'Hardworking sales professional focused on achieving targets, supporting customers and contributing to business growth through strong communication and product knowledge.',
            hobbies: 'Reading, Craft Work, Writing, Networking',
            strengths: 'Customer-focused, Persuasive communication, Target-oriented, Confident, Teamwork'
        },
        medical: {
            summary: 'Committed healthcare professional dedicated to quality patient care, accurate procedures and continuous learning in a clinical environment.',
            hobbies: 'Reading, Craft Work, Writing, Community Service',
            strengths: 'Patient care, Attention to detail, Calm under pressure, Responsible, Teamwork'
        },
        accountant: {
            summary: 'Detail-oriented accounting professional seeking to apply accounting knowledge, financial software skills and organizational ability in a growth-focused company.',
            hobbies: 'Reading, Writing, Learning finance, Travelling',
            strengths: 'Numerical accuracy, Integrity, Time management, Analytical thinking, Responsible'
        },
        mechanical: {
            summary: 'Certified mechanical QA/QC and NDT professional committed to precision, safety and reliable inspection results across industrial projects.',
            hobbies: 'Reading, Technical learning, Safety awareness, Travelling',
            strengths: 'Safety-conscious, Quality-focused, Problem solving, Discipline, Team collaboration'
        }
    }[category] || null;
    if (!content) return;
    const fieldMap = { summary: '#summaryInput', hobbies: '#hobbies', strengths: '#strengths' };
    const field = document.querySelector(fieldMap[type]);
    if (!field) return;
    field.value = content[type];
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    const toggle = document.querySelector(`[data-toggle="prev-${type === 'summary' ? 'summary' : `${type}-container`}"]`) || document.querySelector(`[data-toggle="prev-${type}-container"]`);
    if (toggle && !toggle.checked) { toggle.checked = true; toggle.dispatchEvent(new Event('change', { bubbles: true })); }
};

window.fillResumeLanguages = function() {
    const category = document.getElementById('resumeCategory')?.value || 'general';
    const languageMap = {
        general: [['English', '5'], ['Malayalam', '5']],
        teacher: [['English', '5'], ['Malayalam', '5'], ['Hindi', '3'], ['Arabic', '3']],
        sales: [['English', '5'], ['Hindi', '3'], ['Malayalam', '5']],
        medical: [['English', '5'], ['Malayalam', '5']],
        accountant: [['English', '5'], ['Malayalam', '5'], ['Arabic', '3']],
        mechanical: [['English', '5'], ['Malayalam', '5'], ['Hindi', '3'], ['Tamil', '3']],
        gulf: [["English", "4"], ["Malayalam", "5"], ["Hindi", "3"], ["Arabic", "2"]],
        driver: [["English", "3"], ["Malayalam", "5"], ["Hindi", "3"], ["Arabic", "2"]],
        technician: [["English", "3"], ["Malayalam", "5"], ["Hindi", "3"]],
        nurse: [["English", "4"], ["Malayalam", "5"], ["Hindi", "3"], ["Arabic", "2"]],
        it: [["English", "4"], ["Malayalam", "5"], ["Hindi", "3"]],
        hotel: [["English", "3"], ["Malayalam", "5"], ["Hindi", "3"], ["Arabic", "2"]],
        security: [["English", "3"], ["Malayalam", "5"], ["Hindi", "3"]],
        fresher: [["English", "4"], ["Malayalam", "5"], ["Hindi", "3"]],
        psc: [["English", "4"], ["Malayalam", "5"], ["Hindi", "3"]],
        tailoring: [["English", "3"], ["Malayalam", "5"]],
    };
    const languages = languageMap[category] || (EXTRA_CATEGORIES[category] && EXTRA_CATEGORIES[category].languages) || [];
    const list = document.getElementById('languagesList');
    if (!list || !languages.length) return;
    list.innerHTML = languages.map(([name, level]) => `<div class="dynamic-item">
        <button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('lang')"><i class="fas fa-trash"></i></button>
        <div class="form-grid">
            <input type="text" class="lang-name" value="${name}" placeholder="Language (e.g. English)" oninput="updateDynamicPreview('lang')">
            <select class="lang-prof" onchange="updateDynamicPreview('lang')">
                <option value="5" ${level === '5' ? 'selected' : ''}>Native (5 Stars)</option>
                <option value="4" ${level === '4' ? 'selected' : ''}>Fluent (4 Stars)</option>
                <option value="3" ${level === '3' ? 'selected' : ''}>Intermediate (3 Stars)</option>
                <option value="2" ${level === '2' ? 'selected' : ''}>Basic (2 Stars)</option>
                <option value="1" ${level === '1' ? 'selected' : ''}>Beginner (1 Star)</option>
            </select>
        </div>
    </div>`).join('');
    const toggle = document.querySelector('[data-toggle="prev-languages-container"]');
    if (toggle && !toggle.checked) { toggle.checked = true; toggle.dispatchEvent(new Event('change', { bubbles: true })); }
    updateDynamicPreview('lang');
};

const categoryDetailPresets = {
    general: {
        education: [{ degree: 'Higher Secondary', school: '', date: '' }],
        experience: [{ title: 'Professional', company: '', date: '', desc: '' }],
        projects: []
    },
    teacher: {
        education: [
            { degree: 'SSLC', school: '', date: '' },
            { degree: 'Higher Secondary (HSE)', school: '', date: '' },
            { degree: 'Diploma in Montessori Training (MTTC)', school: '', date: '' }
        ],
        experience: [{ title: 'Primary Teacher', company: '', date: '', desc: 'Planned lessons, supported student development and maintained a positive classroom environment.' }],
        projects: []
    },
    sales: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'PLUS TWO', school: '', date: '' }],
        experience: [{ title: 'Sales Executive', company: '', date: '', desc: 'Supported customers, maintained product displays and contributed to sales targets.' }],
        projects: []
    },
    medical: {
        education: [
            { degree: 'Diploma in Medical Laboratory Technology', school: '', date: '' },
            { degree: 'Plus Two (Higher Secondary)', school: '', date: '' },
            { degree: 'SSLC', school: '', date: '' }
        ],
        experience: [
            { title: 'Lab Assistant Trainee', company: '', date: '', desc: 'Assisted with sample collection, labelling and basic laboratory procedures.' },
            { title: 'Lab Assistant Technician', company: '', date: '', desc: 'Supported laboratory testing, patient care and accurate record keeping.' }
        ],
        projects: []
    },
    accountant: {
        education: [
            { degree: 'SSLC', school: '', date: '' },
            { degree: 'Plus Two (Higher Secondary)', school: '', date: '' },
            { degree: 'PG Diploma in Indian and Foreign Accounting', school: '', date: '' },
            { degree: 'Tally Essential Level 1', school: '', date: '' },
            { degree: 'SAP S/4HANA Finance & Controlling', school: '', date: '' }
        ],
        experience: [{ title: 'Accountant', company: '', date: '', desc: 'Managed accounting records, customer coordination and daily financial operations.' }],
        projects: []
    },
    mechanical: {
        education: [
            { degree: 'SSLC', school: '', date: '' },
            { degree: 'Plus Two (Higher Secondary)', school: '', date: '' },
            { degree: 'Diploma in Fire and Safety Engineering', school: '', date: '' }
        ],
        experience: [{ title: 'QA/QC Mechanical / NDT Professional', company: '', date: '', desc: 'Performed inspection and testing activities while following safety and quality standards.' }],
        projects: [{ name: 'Industrial Safety Training', tech: 'Fire Safety', desc: 'Gained exposure to emergency response protocols and fire safety equipment handling.' }]
    },
    gulf: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'Plus Two (Higher Secondary)', school: '', date: '' }],
        experience: [{ title: 'Sales / Service Assistant', company: '', date: '', desc: 'Assisted customers, maintained stock and displays, and supported daily operations.' }],
        projects: []
    },
    driver: {
        education: [{ degree: 'SSLC', school: '', date: '' }],
        experience: [{ title: 'Driver', company: '', date: '', desc: 'Drove passengers/goods safely, maintained vehicle cleanliness and followed schedules.' }],
        projects: []
    },
    technician: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'ITI / Technical Diploma', school: '', date: '' }],
        experience: [{ title: 'Technician', company: '', date: '', desc: 'Installed and maintained electrical/plumbing systems and resolved customer complaints.' }],
        projects: []
    },
    nurse: {
        education: [{ degree: 'Plus Two (Science)', school: '', date: '' }, { degree: 'GNM / BSc Nursing', school: '', date: '' }],
        experience: [{ title: 'Staff Nurse / Caregiver', company: '', date: '', desc: 'Provided patient care, monitored vitals and assisted in daily clinical procedures.' }],
        projects: []
    },
    it: {
        education: [{ degree: 'Plus Two (Higher Secondary)', school: '', date: '' }, { degree: 'Diploma in Computer Applications', school: '', date: '' }],
        experience: [{ title: 'Computer / Data Entry Operator', company: '', date: '', desc: 'Entered and verified data accurately and prepared office documents and reports.' }],
        projects: []
    },
    hotel: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'Hotel Management / Food Production Course', school: '', date: '' }],
        experience: [{ title: 'Cook / Hotel Staff', company: '', date: '', desc: 'Prepared food items, maintained kitchen hygiene and served guests courteously.' }],
        projects: []
    },
    security: {
        education: [{ degree: 'SSLC', school: '', date: '' }],
        experience: [{ title: 'Security Guard', company: '', date: '', desc: 'Controlled entry/exit, patrolled premises and reported incidents promptly.' }],
        projects: []
    },
    fresher: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'Plus Two (Higher Secondary)', school: '', date: '' }],
        experience: [],
        projects: []
    },
    psc: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'Plus Two (Higher Secondary)', school: '', date: '' }, { degree: 'Degree', school: '', date: '' }],
        experience: [],
        projects: []
    },
    tailoring: {
        education: [{ degree: 'SSLC', school: '', date: '' }, { degree: 'Tailoring / Beautician Course', school: '', date: '' }],
        experience: [{ title: 'Tailor / Beautician', company: '', date: '', desc: 'Served customers, took measurements/consultations and completed work with quality finishing.' }],
        projects: []
    },
};
Object.entries(EXTRA_CATEGORIES).forEach(([key, c]) => {
    categoryDetailPresets[key] = {
        education: c.education.map(degree => ({ degree, school: '', date: '' })),
        experience: [{ title: c.expTitle, company: '', date: '', desc: c.expDesc }],
        projects: []
    };
});

function sectionHasData(listId) {
    const list = document.getElementById(listId);
    if (!list) return false;
    return Array.from(list.querySelectorAll('input, textarea')).some(field => field.value.trim() !== '');
}

function applyCategoryDetailPreset(category, fillEmptyOnly = false) {
    const preset = categoryDetailPresets[category];
    if (!preset) return;
    const keep = {
        education: fillEmptyOnly && sectionHasData('educationList'),
        experience: fillEmptyOnly && sectionHasData('experienceList'),
        projects: fillEmptyOnly && sectionHasData('projectsList')
    };
    const education = document.getElementById('educationList');
    const experience = document.getElementById('experienceList');
    const projects = document.getElementById('projectsList');
    if (education && !keep.education) education.innerHTML = preset.education.map(item => `<div class="dynamic-item"><button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('edu')"><i class="fas fa-trash"></i></button><div class="form-grid"><input type="text" class="edu-degree" list="resumeDegreeOptions" value="${item.degree}" placeholder="Degree / Qualification" oninput="updateDynamicPreview('edu')"><input type="text" class="edu-school" list="resumeUniversityOptions" value="${item.school}" placeholder="University / Board" oninput="updateDynamicPreview('edu')"><input type="text" class="edu-date" list="resumeSemesterOptions" value="${item.date}" placeholder="e.g. 2016 - 2020" oninput="updateDynamicPreview('edu')"><input type="text" class="edu-grade" value="${item.grade || ''}" placeholder="Percentage / CGPA / Grade" oninput="updateDynamicPreview('edu')"></div></div>`).join('');
    if (experience && !keep.experience) experience.innerHTML = preset.experience.map(item => `<div class="dynamic-item"><button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('exp')"><i class="fas fa-trash"></i></button><div class="form-grid"><input type="text" class="exp-title" list="resumeJobTitleOptions" value="${item.title}" placeholder="Job Title" oninput="updateDynamicPreview('exp')"><input type="text" class="exp-company" value="${item.company}" placeholder="Company Name" oninput="updateDynamicPreview('exp')"><input type="text" class="exp-date" value="${item.date}" placeholder="e.g. 2020 - Present" style="grid-column: span 2;" oninput="updateDynamicPreview('exp')"><textarea class="exp-desc" placeholder="Responsibilities & Achievements..." rows="3" style="grid-column: span 2;" oninput="updateDynamicPreview('exp')">${item.desc}</textarea></div></div>`).join('');
    if (projects && !keep.projects) projects.innerHTML = (preset.projects || []).map(item => `<div class="dynamic-item"><button class="remove-btn" type="button" onclick="this.parentElement.remove(); updateDynamicPreview('proj')"><i class="fas fa-trash"></i></button><div class="form-grid"><input type="text" class="proj-name" value="${item.name}" placeholder="Project Name" oninput="updateDynamicPreview('proj')"><input type="text" class="proj-tech" value="${item.tech}" placeholder="Tech Used" oninput="updateDynamicPreview('proj')"><textarea class="proj-desc" placeholder="Project Description..." rows="2" style="grid-column: span 2;" oninput="updateDynamicPreview('proj')">${item.desc}</textarea></div></div>`).join('');
    updateDynamicPreview('edu');
    updateDynamicPreview('exp');
    updateDynamicPreview('proj');
}

window.applyResumeCategory = function() {
    const category = document.getElementById('resumeCategory')?.value || 'general';
    const presets = {
        general: {
            title: 'Professional',
            summary: 'Motivated professional seeking a challenging position where I can use my skills, contribute to organizational success and continue professional growth.',
            skills: 'Communication, Teamwork, Problem Solving, Time Management',
            hobbies: 'Reading, Writing'
        },
        teacher: {
            title: 'Teacher',
            summary: 'Dedicated and passionate educator committed to fostering student development in a nurturing and inclusive classroom environment. Skilled in communication, classroom management and lesson planning.',
            skills: 'Classroom Management, Lesson Planning, Student Assessment, Communication, Presentation, Leadership',
            hobbies: 'Drawing, Painting, Reading, Speaking, Story Telling'
        },
        sales: {
            title: 'Sales Professional',
            summary: 'Hardworking sales professional with customer service and retail experience, focused on achieving targets, supporting customers and contributing to business growth.',
            skills: 'Customer Service, Sales, Communication, Teamwork, Product Knowledge, Time Management',
            hobbies: 'Reading, Craft Work, Writing'
        },
        medical: {
            title: 'Medical Laboratory Technician',
            summary: 'Committed healthcare professional seeking a position in a forward-looking hospital where I can apply my technical knowledge, practical skills and dedication to quality patient care.',
            skills: 'Laboratory Assistance, Sample Handling, ECG, Nebulization, IV, Pulse Monitoring, Reception',
            hobbies: 'Reading, Craft Work, Writing'
        },
        accountant: {
            title: 'Accountant',
            summary: 'To obtain a challenging position in a forward-looking company where I can utilize my accounting skills and abilities while contributing to organizational success and professional growth.',
            skills: 'Accounting, Team Leadership, Communication, Negotiation, Management, Tally, SAP Finance',
            hobbies: 'Reading, Writing'
        },
        mechanical: {
            title: 'QA/QC Mechanical / NDT Professional',
            summary: 'Certified NDT professional with a strong foundation in material testing and inspection techniques, committed to precision, safety and continuous learning.',
            skills: 'QA/QC Mechanical, Ultrasonic Testing, Radiographic Testing, Magnetic Particle Testing, Welding Inspection, HSE Management',
            hobbies: 'Reading'
        },
        gulf: {
            title: 'Sales / Service Professional',
            summary: 'Hardworking and adaptable professional seeking employment in the Gulf region, with strong customer service, teamwork and communication skills. Ready to relocate and join immediately.',
            skills: 'Customer Service, Communication, Teamwork, Time Management, Basic Computer, Cash Handling',
            hobbies: 'Reading, Travelling, Sports'
        },
        driver: {
            title: 'Professional Driver',
            summary: 'Responsible and experienced driver with a clean driving record, good route knowledge and a strong commitment to passenger and vehicle safety.',
            skills: 'Safe Driving, Route Knowledge, Vehicle Maintenance, Navigation Apps, Customer Service, Time Management',
            hobbies: 'Travelling, Music, Sports'
        },
        technician: {
            title: 'Electrician / Technician',
            summary: 'Skilled technician experienced in installation, maintenance and repair work, following safety standards and delivering quality workmanship on time.',
            skills: 'Electrical Wiring, Plumbing, Maintenance, Fault Finding, Power Tools, Safety Procedures',
            hobbies: 'Repair work, Reading, Sports'
        },
        nurse: {
            title: 'Staff Nurse / Caregiver',
            summary: 'Compassionate nursing professional dedicated to quality patient care, accurate documentation and supporting doctors and families with empathy.',
            skills: 'Patient Care, Vital Monitoring, Medication Administration, Wound Care, Medical Records, Infection Control',
            hobbies: 'Reading, Community Service, Music'
        },
        it: {
            title: 'Computer Operator / Data Entry Operator',
            summary: 'Detail-oriented computer operator skilled in data entry, office software and accurate documentation, seeking to support efficient office operations.',
            skills: 'MS Office, Excel, Data Entry, Typing, Internet & Email, Documentation',
            hobbies: 'Reading, Technology, Music'
        },
        hotel: {
            title: 'Cook / Hotel Staff',
            summary: 'Energetic hospitality professional experienced in food preparation, kitchen hygiene and guest service in fast-paced environments.',
            skills: 'Food Preparation, Kitchen Hygiene, Customer Service, Teamwork, Stock Handling, Time Management',
            hobbies: 'Cooking, Music, Travelling'
        },
        security: {
            title: 'Security Guard',
            summary: 'Alert and disciplined security professional experienced in access control, patrolling and incident reporting, committed to protecting people and property.',
            skills: 'Access Control, Patrolling, CCTV Monitoring, Incident Reporting, First Aid, Communication',
            hobbies: 'Fitness, Sports, Reading'
        },
        fresher: {
            title: 'Fresher',
            summary: 'Motivated fresher eager to start a professional career, with strong learning ability, communication skills and a positive attitude towards teamwork.',
            skills: 'Communication, Computer Basics, Teamwork, Quick Learning, Time Management',
            hobbies: 'Reading, Music, Sports'
        },
        psc: {
            title: 'Government Job Aspirant',
            summary: 'Dedicated and disciplined candidate preparing for government service, with strong academic background, computer knowledge and commitment to public service.',
            skills: 'Computer Knowledge, Typing, Documentation, Communication, General Knowledge',
            hobbies: 'Reading, Current Affairs, Writing'
        },
        tailoring: {
            title: 'Tailor / Beautician',
            summary: 'Creative and skilled professional experienced in tailoring/beauty services, customer consultation and delivering neat, quality finishing on time.',
            skills: 'Stitching, Cutting, Measurements, Beauty Treatments, Customer Service, Design Sense',
            hobbies: 'Craft Work, Drawing, Music'
        },
    }[category] || (EXTRA_CATEGORIES[category] ? { title: EXTRA_CATEGORIES[category].title, summary: EXTRA_CATEGORIES[category].summary, skills: EXTRA_CATEGORIES[category].skills, hobbies: EXTRA_CATEGORIES[category].hobbies } : null);
    if (!presets) return;
    const strengthsByCategory = {
        general: 'Hardworking, Positive attitude, Adaptable, Teamwork',
        teacher: 'Patient with students, Honest and punctual, Adaptable, Motivating',
        sales: 'Customer-focused, Persuasive communication, Target-oriented, Confident',
        medical: 'Patient care, Attention to detail, Calm under pressure, Responsible',
        accountant: 'Numerical accuracy, Integrity, Time management, Analytical thinking',
        mechanical: 'Safety-conscious, Quality-focused, Problem solving, Discipline',
        gulf: 'Hardworking, Adaptable, Physically fit, Quick learner',
        driver: 'Punctual, Responsible, Calm under pressure, Alert',
        technician: 'Problem solver, Safety-conscious, Hardworking, Detail-oriented',
        nurse: 'Compassionate, Patient, Responsible, Calm under pressure',
        it: 'Accuracy, Quick learner, Organized, Time management',
        hotel: 'Hardworking, Hygienic, Team player, Adaptable',
        security: 'Alert, Disciplined, Physically fit, Honest',
        fresher: 'Quick learner, Hardworking, Positive attitude, Adaptable',
        psc: 'Disciplined, Honest, Hardworking, Detail-oriented',
        tailoring: 'Creative, Patient, Detail-oriented, Customer-focused',
    };
    const fieldValue = (selector) => document.querySelector(selector)?.value.trim() || '';
    const hasLanguages = Array.from(document.querySelectorAll('#languagesList .lang-name')).some(field => field.value.trim() !== '');
    const hasExistingData = Boolean(
        fieldValue('input[data-preview="prev-title"]') || fieldValue('#summaryInput') ||
        fieldValue('#skills') || fieldValue('#hobbies') || fieldValue('#strengths') ||
        hasLanguages || sectionHasData('educationList') ||
        sectionHasData('experienceList') || sectionHasData('projectsList')
    );
    // No confirmation popup (Irfan, 2026-12-30): Auto Fill applies
    // immediately. Typed details are kept — only empty fields/sections
    // are filled — so nothing already entered is silently replaced.
    const fillEmptyOnly = hasExistingData;
    const setValue = (selector, value) => {
        const field = document.querySelector(selector);
        if (!field) return;
        if (fillEmptyOnly && field.value.trim() !== '') return;
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setValue('input[data-preview="prev-title"], textarea[data-preview="prev-title"]', presets.title);
    setValue('#summaryInput', presets.summary);
    setValue('#skills', presets.skills);
    setValue('#hobbies', presets.hobbies);
    setValue('#strengths', strengthsByCategory[category] || (EXTRA_CATEGORIES[category] && EXTRA_CATEGORIES[category].strengths) || strengthsByCategory.general);
    if (!fillEmptyOnly || !hasLanguages) window.fillResumeLanguages();
    applyCategoryDetailPreset(category, fillEmptyOnly);
    ['prev-summary-container', 'prev-skills-container', 'prev-hobbies-container', 'prev-strengths-container', 'prev-languages-container', 'prev-education-container', 'prev-experience-container'].forEach((id) => {
        const toggle = document.querySelector(`[data-toggle="${id}"]`);
        if (toggle && !toggle.checked) { toggle.checked = true; toggle.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    if (typeof window.__rbUpdateProjectsHint === 'function') window.__rbUpdateProjectsHint();
    if (typeof window.__rbMarkUnsaved === 'function') window.__rbMarkUnsaved();
    // Smooth confirmation: filled preview sections gently highlight,
    // then a small green toast — nothing blocking.
    ['prev-summary-container','prev-skills-container','prev-languages-container','prev-hobbies-container','prev-strengths-container'].forEach((id, i) => {
        const el = document.getElementById(id);
        if (!el || el.style.display === 'none') return;
        el.style.transition = 'box-shadow .35s ease, background-color .35s ease';
        setTimeout(() => { el.style.boxShadow = 'inset 0 0 0 2px rgba(22,163,74,.55)'; }, i * 90);
        setTimeout(() => { el.style.boxShadow = ''; }, 1400 + i * 90);
    });
    if (window.__rbToast) window.__rbToast('Autofill ready ✓', 'success');
};

const EDUCATION_SUGGESTIONS_KEY = 'resume-builder-education-suggestions';
function readEducationSuggestions() {
    try { return JSON.parse(localStorage.getItem(EDUCATION_SUGGESTIONS_KEY) || '{"degrees":[],"schools":[]}'); } catch { return { degrees: [], schools: [] }; }
}
function renderEducationSuggestions() {
    const container = document.getElementById('educationSavedSuggestions');
    if (!container) return;
    const saved = readEducationSuggestions();
    const values = [...saved.degrees.map(value => `Degree: ${value}`), ...saved.schools.map(value => `Board: ${value}`)];
    container.innerHTML = values.map(label => `<span class="saved-suggestion">${window.escapeResumeHtml(label)}<button type="button" aria-label="Delete saved education suggestion" onclick="window.deleteEducationSuggestion(decodeURIComponent('${encodeURIComponent(label.replace(/^(Degree: |Board: )/, ''))}'))"><i class="fas fa-times"></i></button></span>`).join('');
}
window.deleteEducationSuggestion = function(value) {
    const saved = readEducationSuggestions();
    saved.degrees = saved.degrees.filter(item => item !== value);
    saved.schools = saved.schools.filter(item => item !== value);
    localStorage.setItem(EDUCATION_SUGGESTIONS_KEY, JSON.stringify(saved));
    renderEducationSuggestions();
};
function saveEducationSuggestions() {
    const saved = readEducationSuggestions();
    document.querySelectorAll('.edu-degree').forEach(field => { const value = field.value.trim(); if (value && !saved.degrees.includes(value)) saved.degrees.push(value); });
    document.querySelectorAll('.edu-school').forEach(field => { const value = field.value.trim(); if (value && !saved.schools.includes(value)) saved.schools.push(value); });
    localStorage.setItem(EDUCATION_SUGGESTIONS_KEY, JSON.stringify(saved));
    renderEducationSuggestions();
}

document.addEventListener('DOMContentLoaded', () => {
    renderEducationSuggestions();
    const categorySelect = document.getElementById('resumeCategory');
    const categoryButton = document.getElementById('resumeCategoryAutoFill');
    if (categorySelect) {
        categorySelect.addEventListener('change', () => {
            // Changing category alone must never overwrite entered data.
            // Data is filled only when staff explicitly click Auto Fill.
            categoryButton?.focus();
        });
    }
    document.addEventListener('blur', (event) => {
        if (event.target.matches?.('.edu-degree, .edu-school')) saveEducationSuggestions();
    }, true);

    let currentResumeId = null;

    // Skills / Hobbies / Strengths tag lists: escaped, toggle-aware,
    // hidden when empty so no empty heading prints.
    const renderTagSection = (id) => {
        const field = document.getElementById(id);
        const containerList = document.getElementById(`prev-${id}-list`);
        const containerBlock = document.getElementById(`prev-${id}-container`);
        if (!field || !containerList || !containerBlock) return;
        const items = field.value.split(',').map(i => i.trim()).filter(Boolean);
        containerList.replaceChildren(...items.map(item => {
            const span = document.createElement('span');
            span.textContent = item;
            return span;
        }));
        const toggle = document.querySelector(`input[data-toggle="prev-${id}-container"]`);
        const enabled = toggle ? toggle.checked : true;
        containerBlock.style.display = (enabled && items.length) ? 'block' : 'none';
    };
    window.__rbRenderTagSection = renderTagSection;

    const updatePreview = (e) => {
        if (!e || !e.target) return;
        const val = e.target.value.trim();
        const targetId = e.target.getAttribute('data-preview');

        if (targetId) {
            const targetEl = document.getElementById(targetId);
            if (targetEl) {
                if (targetId === 'prev-dob' && val) {
                    // Numeric dd/mm/yyyy only (Irfan, 2026-12-29): no month
                    // name and no age. Parse the ISO parts directly so the
                    // day never shifts with timezone.
                    const parts = val.split('-');
                    targetEl.textContent = parts.length === 3
                        ? parts[2].padStart(2, '0') + '/' + parts[1].padStart(2, '0') + '/' + parts[0]
                        : val;
                } else if (targetId === 'prev-passport-expiry' && val) {
                    targetEl.textContent = window.formatResumeMonth(val);
                } else {
                    targetEl.textContent = val;
                }
            }
            const wrapEl = document.getElementById('wrap-' + targetId.replace('prev-', ''));
            if (wrapEl && ['prev-dob','prev-linkedin','prev-passport','prev-passport-expiry','prev-visa','prev-licence'].includes(targetId)) {
                wrapEl.style.display = val ? 'flex' : 'none';
                const details = document.getElementById('personal-details-block');
                if (details && val) details.style.display = '';
            }

            const prevName = document.getElementById('prev-name');
            if (targetId === 'prev-name' && prevName) prevName.style.display = val ? 'block' : 'none';

            const prevTitle = document.getElementById('prev-title');
            if (targetId === 'prev-title' && prevTitle) prevTitle.style.display = val ? 'block' : 'none';

            const wrapAddress = document.getElementById('wrap-address');
            if (targetId === 'prev-address' && wrapAddress) wrapAddress.style.display = val ? 'flex' : 'none';

            const wrapEmail = document.getElementById('wrap-email');
            if (targetId === 'prev-email' && wrapEmail) {
                wrapEmail.style.display = val ? 'flex' : 'none';
                validateEmailField(e.target);
            }
        }

        if (['skills', 'hobbies', 'strengths'].includes(e.target.id)) {
            renderTagSection(e.target.id);
        }

        if (e.target.id === 'summaryInput') {
            const container = document.getElementById('prev-summary-container');
            const toggle = document.querySelector('input[data-toggle="prev-summary-container"]');
            if (container) container.style.display = (val && (!toggle || toggle.checked)) ? 'block' : 'none';
        }

        const gender = document.getElementById('genderSelect')?.value || '';
        const marital = document.querySelector('input[data-preview="prev-marital"]')?.value.trim() || '';
        const nationality = document.querySelector('input[data-preview="prev-nationality"]')?.value.trim() || '';
        const idCardsExist = document.querySelectorAll('#idCardsList .dynamic-item').length > 0;
        const guardiansExist = document.querySelectorAll('#guardianList .dynamic-item').length > 0;

        const wrapGender = document.getElementById('wrap-gender');
        if (wrapGender) wrapGender.style.display = gender ? 'flex' : 'none';

        const wrapMarital = document.getElementById('wrap-marital');
        if (wrapMarital) wrapMarital.style.display = marital ? 'flex' : 'none';

        const wrapNationality = document.getElementById('wrap-nationality');
        if (wrapNationality) wrapNationality.style.display = nationality ? 'flex' : 'none';

        const detailsContainer = document.getElementById('personal-details-block');
        if (detailsContainer) {
            const hasDob = Boolean(document.getElementById('dobInput')?.value);
            const hasExtra = ['linkedinInput','passportInput','passportExpiryInput','visaStatusInput','licenceInput']
                .some(id => document.getElementById(id)?.value?.trim());
            if (gender || marital || nationality || idCardsExist || guardiansExist || hasDob || hasExtra) {
                detailsContainer.style.display = '';
            } else {
                detailsContainer.style.display = 'none';
            }
        }
    };

    document.querySelectorAll('input, textarea, select').forEach(input => {
        input.addEventListener('input', updatePreview);
    });

    // Declaration footer: Place/Date are optional — each row shows
    // only when filled; the whole footer hides when Place, Date and
    // candidate name are all empty.
    window.__rbUpdateDecFooter = () => {
        const place = document.querySelector('input[data-preview="prev-place"]')?.value.trim() || '';
        const dateVal = document.getElementById('dateInput')?.value || '';
        const name = document.getElementById('declarationNameInput')?.value.trim() || '';
        const wrapPlace = document.getElementById('wrap-place');
        const wrapDate = document.getElementById('wrap-date');
        const footer = document.getElementById('decFooter');
        if (wrapPlace) wrapPlace.style.display = place ? 'block' : 'none';
        if (wrapDate) wrapDate.style.display = dateVal ? 'block' : 'none';
        if (footer) footer.style.display = (place || dateVal || name) ? 'flex' : 'none';
    };
    const placeInput = document.querySelector('input[data-preview="prev-place"]');
    placeInput?.addEventListener('input', window.__rbUpdateDecFooter);
    const dateInput = document.getElementById('dateInput');
    if (dateInput) {
        const renderDeclarationDate = () => {
            const val = dateInput.value;
            const prevDate = document.getElementById('prev-date');
            if (prevDate) {
                const parsed = val ? new Date(val + 'T00:00:00') : null;
                prevDate.textContent = (parsed && !isNaN(parsed))
                    ? parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '';
            }
            window.__rbUpdateDecFooter();
        };
        dateInput.addEventListener('change', renderDeclarationDate);
        dateInput.addEventListener('input', renderDeclarationDate);
    }
    window.__rbUpdateDecFooter();

    // Photo upload/crop is handled by the single perspective-crop flow in resume-enhancements.js.

    document.querySelectorAll('.toggle-switch input').forEach(toggle => {
        toggle.addEventListener('change', (e) => {
            const targetContainerId = e.target.getAttribute('data-toggle');
            const container = document.getElementById(targetContainerId);
            const textSpan = e.target.parentElement.querySelector('.toggle-text');

            const tagMatch = /^prev-(skills|hobbies|strengths)-container$/.exec(targetContainerId || '');
            if (tagMatch) {
                renderTagSection(tagMatch[1]);
            } else if (container) {
                const listEl = container.querySelector('[id$="-list"]');
                let hasContent = !listEl || listEl.children.length > 0 || listEl.textContent.trim() !== '';
                if (targetContainerId === 'prev-summary-container') {
                    hasContent = Boolean(document.getElementById('summaryInput')?.value.trim());
                }
                container.style.display = (e.target.checked && hasContent) ? 'block' : 'none';
            }
            if (textSpan) textSpan.textContent = e.target.checked ? 'Enabled' : 'Disabled';
        });
        toggle.dispatchEvent(new Event('change'));
    });

    const bioForm = document.getElementById('bioDataForm');
    if (bioForm) {
        const autoEnableSection = (e) => {
            const section = e.target.closest('.form-section');
            if (!section || e.target.closest('.toggle-switch')) return;

            const sectionToggle = section.querySelector('.toggle-switch input[data-toggle]');
            // Projects is OFF by default and only turns ON manually:
            // opening/typing in it must never switch it on by itself.
            if (sectionToggle?.dataset.toggle === 'prev-projects-container') return;
            if (sectionToggle && !sectionToggle.checked) {
                sectionToggle.checked = true;
                sectionToggle.dispatchEvent(new Event('change'));
            }
        };
        bioForm.addEventListener('input', autoEnableSection);
        bioForm.addEventListener('click', autoEnableSection);

        // Projects hint: clear while OFF (especially with typed content
        // that is therefore hidden), hidden once switched ON.
        const updateProjectsHint = () => {
            const hint = document.getElementById('rbProjectsHint');
            const toggle = document.querySelector('input[data-toggle="prev-projects-container"]');
            if (!hint || !toggle) return;
            if (toggle.checked) { hint.style.display = 'none'; return; }
            const hasContent = Array.from(document.querySelectorAll('#projectsList input, #projectsList textarea'))
                .some(field => field.value.trim() !== '');
            hint.textContent = hasContent
                ? 'Projects is OFF, so this content is hidden in the resume. Turn the Projects switch ON to show it.'
                : 'Projects is OFF by default. Turn the switch ON only if this resume needs a Projects section.';
            hint.style.display = 'block';
        };
        window.__rbUpdateProjectsHint = updateProjectsHint;
        bioForm.addEventListener('input', (e) => {
            if (e.target.closest('#projectsList')) updateProjectsHint();
        });
        document.querySelector('input[data-toggle="prev-projects-container"]')
            ?.addEventListener('change', updateProjectsHint);
        updateProjectsHint();
    }

    // Initialize 1 default empty item in each dynamic form section
    addContact(); addGuardian(); addIDCard(); addEducation(); addExperience(); addProject(); addReference(); addLanguage(); addCertification(); addAchievement();

    const templateSelector = document.getElementById('templateSelector');
    const updateTemplateLayout = () => {
        if (!templateSelector) return;
        const template = templateSelector.value;
        const resumePreview = document.getElementById('resumePreview');
        if (resumePreview) resumePreview.className = `resume-document ${template}`;

        const detailsContainer = document.getElementById('personal-details-block');
        if (detailsContainer && detailsContainer.textContent.trim().length > 0) {
            detailsContainer.style.display = '';
        }

        const skillsContainer = document.getElementById('prev-skills-container');
        const languagesContainer = document.getElementById('prev-languages-container');
        const hobbiesContainer = document.getElementById('prev-hobbies-container');
        const strengthsContainer = document.getElementById('prev-strengths-container');
        const idCardsContainer = document.getElementById('prev-idcards-container');

        let idHeader = idCardsContainer ? idCardsContainer.querySelector('h4') : null;
        if (idCardsContainer && !idHeader) {
            idHeader = document.createElement('h4');
            idHeader.textContent = 'ID DETAILS';
            idHeader.style.display = 'none';
            idCardsContainer.prepend(idHeader);
        }

        const educationContainer = document.getElementById('prev-education-container');
        const sidebar = document.querySelector('.resume-sidebar');

        if (!skillsContainer || !languagesContainer || !hobbiesContainer) return;
        const tagContainers = [skillsContainer, languagesContainer, hobbiesContainer, strengthsContainer].filter(Boolean);

        if (['template-3','template-4','template-14','template-17','template-21','template-28','template-31','template-33'].includes(template)) {
            tagContainers.forEach(el => {
                el.classList.remove('sidebar-section');
                el.classList.add('content-section');
                el.style.marginTop = '0';
            });

            if (idCardsContainer) {
                idCardsContainer.classList.add('content-section');
                idCardsContainer.style.marginTop = '0';
                if (idHeader) idHeader.style.display = 'block';
            }

            if (educationContainer && educationContainer.parentNode) {
                const parent = educationContainer.parentNode;
                const nextNode = educationContainer.nextElementSibling;

                if (idCardsContainer) parent.insertBefore(idCardsContainer, nextNode);
                tagContainers.forEach(el => parent.insertBefore(el, nextNode));
            }

        } else {
            tagContainers.forEach(el => {
                el.classList.remove('content-section');
                el.classList.add('sidebar-section');
            });

            skillsContainer.style.marginTop = '2rem';
            languagesContainer.style.marginTop = '1.5rem';
            hobbiesContainer.style.marginTop = '1.5rem';
            if (strengthsContainer) strengthsContainer.style.marginTop = '1.5rem';

            if (idCardsContainer && detailsContainer) {
                idCardsContainer.classList.remove('content-section');
                idCardsContainer.style.marginTop = '15px';
                if (idHeader) idHeader.style.display = 'none';
                detailsContainer.appendChild(idCardsContainer);
            }

            if (sidebar) {
                tagContainers.forEach(el => sidebar.appendChild(el));
            }
        }
    };

    if (templateSelector) {
        templateSelector.addEventListener('change', updateTemplateLayout);
        updateTemplateLayout();
    }

    function showToast(msg, type = 'success') {
        const toast = document.getElementById('toast');
        if (!toast) return;
        const icon = toast.querySelector('i');
        toast.className = 'toast ' + type;
        if (icon) {
            icon.className = type === 'success' ? 'fas fa-circle-check' : 'fas fa-circle-exclamation';
        }
        const msgEl = document.getElementById('toastMsg');
        if (msgEl) msgEl.textContent = msg;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 4500);
    }

    function collectResumeData() {
        const val = (sel) => {
            const el = document.querySelector(sel);
            return el ? el.value.trim() : '';
        };

        const contacts = Array.from(document.querySelectorAll('#contactList .dynamic-item')).map(item => {
            const digits = item.querySelector('.contact-num')?.value.trim() || '';
            const countryCode = item.querySelector('.contact-country')?.value || '+91';
            return {
                icon: item.querySelector('.contact-type')?.value || 'fas fa-phone',
                countryCode,
                number: digits ? `${countryCode} ${digits}` : ''
            };
        }).filter(c => c.number);

        const guardians = Array.from(document.querySelectorAll('#guardianList .dynamic-item')).map(item => ({
            rel: item.querySelector('.g-rel')?.value.trim() || '',
            name: item.querySelector('.g-name')?.value.trim() || ''
        })).filter(g => g.rel || g.name);

        const idCards = Array.from(document.querySelectorAll('#idCardsList .dynamic-item')).map(item => ({
            type: item.querySelector('.id-type')?.value.trim() || '',
            number: item.querySelector('.id-number')?.value.trim() || '',
            expiry: item.querySelector('.id-expiry')?.value.trim() || ''
        })).filter(c => c.type || c.number || c.expiry);

        const education = Array.from(document.querySelectorAll('#educationList .dynamic-item')).map(item => ({
            degree: item.querySelector('.edu-degree')?.value.trim() || '',
            school: item.querySelector('.edu-school')?.value.trim() || '',
            date: item.querySelector('.edu-date')?.value.trim() || '',
            grade: item.querySelector('.edu-grade')?.value.trim() || ''
        })).filter(i => i.degree || i.school || i.date || i.grade);

        const experience = Array.from(document.querySelectorAll('#experienceList .dynamic-item')).map(item => ({
            title: item.querySelector('.exp-title')?.value.trim() || '',
            company: item.querySelector('.exp-company')?.value.trim() || '',
            date: item.querySelector('.exp-date')?.value.trim() || '',
            start: item.querySelector('.exp-start')?.value || '',
            end: item.querySelector('.exp-end')?.value || '',
            current: !!item.querySelector('.exp-current')?.checked,
            desc: item.querySelector('.exp-desc')?.value.trim() || ''
        })).filter(i => i.title || i.company || i.date || i.start || i.desc);
        const certifications = Array.from(document.querySelectorAll('#certificationsList .dynamic-item')).map(item => ({
            name: item.querySelector('.cert-name')?.value.trim() || '',
            issuer: item.querySelector('.cert-issuer')?.value.trim() || '',
            expiry: item.querySelector('.cert-expiry')?.value || ''
        })).filter(i => i.name || i.issuer || i.expiry);
        const achievements = Array.from(document.querySelectorAll('#achievementsList .dynamic-item')).map(item => ({
            title: item.querySelector('.ach-title')?.value.trim() || '',
            year: item.querySelector('.ach-year')?.value.trim() || '',
            desc: item.querySelector('.ach-desc')?.value.trim() || ''
        })).filter(i => i.title || i.year || i.desc);

        const projects = Array.from(document.querySelectorAll('#projectsList .dynamic-item')).map(item => ({
            name: item.querySelector('.proj-name')?.value.trim() || '',
            tech: item.querySelector('.proj-tech')?.value.trim() || '',
            desc: item.querySelector('.proj-desc')?.value.trim() || ''
        })).filter(i => i.name || i.tech || i.desc);

        const references = Array.from(document.querySelectorAll('#referencesList .dynamic-item')).map(item => ({
            name: item.querySelector('.ref-name')?.value.trim() || '',
            desig: item.querySelector('.ref-desig')?.value.trim() || '',
            comp: item.querySelector('.ref-comp')?.value.trim() || '',
            mob: item.querySelector('.ref-mob')?.value.trim() || '',
            email: item.querySelector('.ref-email')?.value.trim() || ''
        })).filter(r => r.name || r.desig || r.comp || r.mob || r.email);

        const languages = Array.from(document.querySelectorAll('#languagesList .dynamic-item')).map(item => ({
            name: item.querySelector('.lang-name')?.value.trim() || '',
            score: parseInt(item.querySelector('.lang-prof')?.value || '5', 10)
        })).filter(i => i.name);

        const skills = val('#skills').split(',').map(s => s.trim()).filter(Boolean);
        const hobbies = val('#hobbies').split(',').map(s => s.trim()).filter(Boolean);
        const strengths = val('#strengths').split(',').map(s => s.trim()).filter(Boolean);

        const isEnabled = (containerId) => {
            const el = document.getElementById(containerId);
            return el ? el.style.display !== 'none' : true;
        };

        const photoImg = document.getElementById('prev-photo');
        const wrapPhoto = document.getElementById('wrap-photo');

        return {
            template: document.getElementById('templateSelector')?.value || 'template-1',
            category: document.getElementById('resumeCategory')?.value || 'general',
            language: 'en',
            design: (window.__rbDesign && window.__rbDesign.get) ? window.__rbDesign.get() : null,
            photoShape: document.getElementById('profilePhotoShape')?.value || 'rounded',
            sectionOrder: Array.from(document.querySelectorAll('#resumePreview .content-section, #resumePreview .sidebar-section')).map(el => el.id).filter(Boolean),
            // Sidebar/main column placement + order (drag sections).
            // Old saves have no sectionPlacement and load with the
            // default columns (see resume-placement.js).
            sectionPlacement: (window.__rbPlacement && window.__rbPlacement.get) ? window.__rbPlacement.get() : null,
            headings: Object.fromEntries(Array.from(document.querySelectorAll('#resumePreview .content-section, #resumePreview .sidebar-section'))
                .filter(el => el.id && el.querySelector('h4'))
                .map(el => [el.id, el.querySelector('h4').textContent.trim()])),
            photoPosition: photoImg?.dataset?.position || '50% 50%',
            personal: {
                name: val('input[data-preview="prev-name"]'),
                title: val('input[data-preview="prev-title"]'),
                email: val('input[data-preview="prev-email"]'),
                address: val('input[data-preview="prev-address"]'),
                gender: document.getElementById('genderSelect')?.value || '',
                marital: val('input[data-preview="prev-marital"]'),
                nationality: val('input[data-preview="prev-nationality"]'),
                dob: document.getElementById('dobInput')?.value || '',
                linkedin: val('#linkedinInput')
            },
            gulf: {
                passport: val('#passportInput'),
                passportExpiry: document.getElementById('passportExpiryInput')?.value || '',
                visaStatus: document.getElementById('visaStatusInput')?.value || '',
                drivingLicence: val('#licenceInput')
            },
            photo: (wrapPhoto && wrapPhoto.style.display !== 'none' && photoImg && photoImg.src && photoImg.src.startsWith('data:')) ? photoImg.src : null,
            contacts,
            guardians,
            idCards,
            idCardsEnabled: isEnabled('prev-idcards-container') || (document.querySelector('.toggle-switch input[data-toggle="prev-idcards-container"]')?.checked ?? false),
            summary: {
                enabled: document.querySelector('input[data-toggle="prev-summary-container"]')?.checked ?? true,
                text: document.getElementById('summaryInput')?.value.trim() || ''
            },
            skills: {
                enabled: document.querySelector('input[data-toggle="prev-skills-container"]')?.checked ?? false,
                items: skills
            },
            languages: {
                enabled: document.querySelector('input[data-toggle="prev-languages-container"]')?.checked ?? true,
                items: languages
            },
            hobbies: {
                enabled: document.querySelector('input[data-toggle="prev-hobbies-container"]')?.checked ?? false,
                items: hobbies
            },
            strengths: {
                enabled: document.querySelector('input[data-toggle="prev-strengths-container"]')?.checked ?? false,
                items: strengths
            },
            education: {
                enabled: document.querySelector('input[data-toggle="prev-education-container"]')?.checked ?? true,
                items: education
            },
            experience: {
                enabled: document.querySelector('input[data-toggle="prev-experience-container"]')?.checked ?? true,
                items: experience
            },
            projects: {
                enabled: document.querySelector('input[data-toggle="prev-projects-container"]')?.checked ?? false,
                items: projects
            },
            references: {
                enabled: document.querySelector('input[data-toggle="prev-references-container"]')?.checked ?? false,
                items: references
            },
            certifications: {
                enabled: document.querySelector('input[data-toggle="prev-certifications-container"]')?.checked ?? true,
                items: certifications
            },
            achievements: {
                enabled: document.querySelector('input[data-toggle="prev-achievements-container"]')?.checked ?? true,
                items: achievements
            },
            declaration: {
                enabled: document.querySelector('input[data-toggle="prev-declaration-container"]')?.checked ?? true,
                text: document.getElementById('declarationInput')?.value.trim() || '',
                place: val('input[data-preview="prev-place"]'),
                date: document.getElementById('dateInput')?.value || '',
                name: document.getElementById('declarationNameInput')?.value.trim() || ''
            }
        };
    }

    // Name + at least one mobile number are required before save/print.
    function validateRequiredFields() {
        const nameInput = document.querySelector('input[data-preview="prev-name"]');
        if (!nameInput?.value.trim()) {
            showToast('Candidate name is required before saving / downloading.', 'error');
            nameInput?.focus();
            return false;
        }
        const numbers = Array.from(document.querySelectorAll('#contactList .contact-num'))
            .filter(input => input.value.trim());
        if (!numbers.length) {
            showToast('At least one mobile number is required before saving / downloading.', 'error');
            document.querySelector('#contactList .contact-num')?.focus();
            return false;
        }
        return true;
    }
    window.__rbValidateRequired = validateRequiredFields;

    // --- SAVE TO DATABASE ---
    async function saveResume(silent = false) {
        if (!validateRequiredFields()) return false;
        const payloadData = collectResumeData();
        const saveBtn = document.getElementById('saveResumeBtn');
        if (saveBtn) saveBtn.disabled = true;

        try {
            const res = await fetch('/api/resume-builder?action=save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ id: currentResumeId, data: payloadData })
            });

            const result = await res.json();
            if (result.success) {
                currentResumeId = result.id;
                if (typeof window.__rbOnSaved === 'function') window.__rbOnSaved();
                if (!silent) showToast(result.message || 'Resume saved successfully', 'success');
                return true;
            } else {
                if (!silent) showToast(result.message || 'Failed to save resume', 'error');
                return false;
            }
        } catch (e) {
            if (!silent) showToast('Network or server error saving resume', 'error');
            return false;
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    }

    /* Removed duplicate templates (2026-12-30 audit): colour-only
       variants of a kept layout — the sidebar/header colour chooser
       already reproduces their colour. Old saves/drafts using a
       removed id load on the nearest kept design, and the removed
       design's sidebar colour is carried into the design settings
       (only when staff had not chosen a colour themselves) so the
       resume keeps its look. Unknown ids fall back to template-1
       instead of leaving the preview unstyled. */
    const LEGACY_TEMPLATES = {
        'template-5':  { to: 'template-11', sidebarColour: '#cdeeda' }, // Soft Mint -> Emerald Line
        'template-6':  { to: 'template-2',  sidebarColour: '#e3d0f0' }, // Lavender -> Classic Light
        'template-7':  { to: 'template-1',  sidebarColour: '#5b3a9e' }, // Royal Purple -> Dark Sidebar
        'template-8':  { to: 'template-1',  sidebarColour: '#0f766e' }, // Emerald Teal -> Dark Sidebar
        'template-9':  { to: 'template-1',  sidebarColour: '#ea580c' }, // Sunset Orange -> Dark Sidebar
        'template-10': { to: 'template-1',  sidebarColour: '#475569' }, // Minimal Slate -> Dark Sidebar
        'template-12': { to: 'template-16', sidebarColour: '#292524' }, // Gold Charcoal -> Navy Gold
        'template-18': { to: 'template-1',  sidebarColour: '#0369a1' }, // Ocean Gradient -> Dark Sidebar
        'template-20': { to: 'template-1',  sidebarColour: '#f43f5e' }, // Vibrant Coral -> Dark Sidebar
        'template-23': { to: 'template-2',  sidebarColour: '#eeeeee' }, // B&W Simple -> Classic Light
        'template-26': { to: 'template-2',  sidebarColour: '#c9d4e2' }, // Grey Minimalist -> Classic Light
        'template-29': { to: 'template-25', sidebarColour: '#c3d2e0' }, // Sales Rep -> Deep Purple Student
    };
    function resolveTemplateId(id) {
        const sel = document.getElementById('templateSelector');
        if (id && LEGACY_TEMPLATES[id]) return LEGACY_TEMPLATES[id].to;
        if (id && sel && Array.from(sel.options).some(o => o.value === id)) return id;
        return 'template-1';
    }
    window.__rbResolveTemplate = resolveTemplateId;
    window.__rbLegacyTemplates = LEGACY_TEMPLATES;
    // The carried-over legacy colour belongs to the old design only:
    // when staff manually pick another template, drop it so the new
    // template shows its own colour (a colour staff chose themselves
    // is untouched — the flag is set only by the legacy mapping).
    let legacyCarriedColour = '';
    document.getElementById('templateSelector')?.addEventListener('change', () => {
        if (!legacyCarriedColour || !window.__rbDesign) return;
        const design = window.__rbDesign.get();
        if (design && design.sidebarColour === legacyCarriedColour) {
            window.__rbDesign.set({ ...design, sidebarColour: '' });
        }
        legacyCarriedColour = '';
    });

    // --- POPULATE FORM FROM SAVED JSON DATA ---
    function populateResumeForm(data) {
        if (!data) return;
        window.__rbSuppressDraft = true;
        try { populateResumeFormInner(data); } finally { window.__rbSuppressDraft = false; }
    }

    function populateResumeFormInner(data) {

        ['contactList', 'guardianList', 'idCardsList', 'educationList', 'experienceList', 'projectsList', 'referencesList', 'languagesList', 'certificationsList', 'achievementsList'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '';
        });

        if (data.template) {
            const tSel = document.getElementById('templateSelector');
            if (tSel) {
                tSel.value = resolveTemplateId(data.template);
                tSel.dispatchEvent(new Event('change'));
            }
            // Removed design: keep its sidebar colour (see map above)
            // unless the saved design already has a chosen colour.
            const legacy = LEGACY_TEMPLATES[data.template];
            if (legacy && !(data.design && data.design.sidebarColour)) {
                const base = (data.design && typeof data.design === 'object')
                    ? data.design
                    : ((window.__rbDesign && window.__rbDesign.get) ? window.__rbDesign.get() : {});
                data = { ...data, design: { ...base, sidebarColour: legacy.sidebarColour } };
                legacyCarriedColour = legacy.sidebarColour;
            }
        }
        if (data.category) {
            const cSel = document.getElementById('resumeCategory');
            if (cSel && Array.from(cSel.options).some(o => o.value === data.category)) cSel.value = data.category;
        }
        if (data.design && window.__rbDesign && window.__rbDesign.set) {
            try { window.__rbDesign.set(data.design); } catch (e) {}
        }
        if (window.__rbSetLanguage) window.__rbSetLanguage('en'); // CV is English only
        if (data.headings && typeof data.headings === 'object') {
            Object.entries(data.headings).forEach(([id, text]) => {
                const h4 = document.getElementById(id)?.querySelector('h4');
                if (h4 && typeof text === 'string' && text.trim()) h4.textContent = text.trim();
            });
        }
        if (window.__rbPlacement && window.__rbPlacement.restore) {
            // Column placement + order (old saves: default columns with
            // their saved sectionOrder inside each column).
            try { window.__rbPlacement.restore(data); } catch (e) {}
        } else if (Array.isArray(data.sectionOrder)) {
            // Re-append within each parent (sidebar / main) in saved order.
            const byParent = new Map();
            data.sectionOrder.forEach(id => {
                const el = document.getElementById(id);
                if (el && el.parentElement) {
                    if (!byParent.has(el.parentElement)) byParent.set(el.parentElement, []);
                    byParent.get(el.parentElement).push(el);
                }
            });
            byParent.forEach((els, parent) => els.forEach(el => parent.appendChild(el)));
        }

        const p = data.personal || {};
        const setVal = (sel, val) => {
            const el = document.querySelector(sel);
            if (el) {
                el.value = val || '';
                el.dispatchEvent(new Event('input'));
            }
        };

        setVal('input[data-preview="prev-name"]', p.name);
        setVal('input[data-preview="prev-title"]', p.title);
        setVal('input[data-preview="prev-email"]', p.email);
        setVal('input[data-preview="prev-address"]', p.address);
        setVal('#genderSelect', p.gender);
        setVal('input[data-preview="prev-marital"]', p.marital);
        setVal('input[data-preview="prev-nationality"]', p.nationality);
        setVal('#dobInput', p.dob || '');
        setVal('#linkedinInput', p.linkedin || '');
        const gulf = data.gulf || {};
        setVal('#passportInput', gulf.passport || '');
        setVal('#passportExpiryInput', gulf.passportExpiry || '');
        setVal('#visaStatusInput', gulf.visaStatus || '');
        setVal('#licenceInput', gulf.drivingLicence || '');
        // Old saved signatures are ignored: signature was removed.

        const prevPhoto = document.getElementById('prev-photo');
        const wrapPhoto = document.getElementById('wrap-photo');
        const shapeSelect = document.getElementById('profilePhotoShape');
        if (shapeSelect) { shapeSelect.value = ['rounded','square','circle'].includes(data.photoShape) ? data.photoShape : 'rounded'; shapeSelect.dispatchEvent(new Event('change')); }
        if (prevPhoto && data.photoPosition) {
            prevPhoto.dataset.position = data.photoPosition;
            prevPhoto.style.objectPosition = data.photoPosition;
        }
        if (shapeSelect) shapeSelect.dispatchEvent(new Event('change'));
        if (data.photo && prevPhoto && wrapPhoto) {
            prevPhoto.src = data.photo;
            wrapPhoto.style.display = 'block';
        } else if (prevPhoto && wrapPhoto) {
            prevPhoto.src = '';
            wrapPhoto.style.display = 'none';
        }

        if (Array.isArray(data.contacts) && data.contacts.length > 0) {
            data.contacts.forEach(c => {
                addContact();
                const items = document.querySelectorAll('#contactList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const iconEl = last.querySelector('.contact-type');
                    const countryEl = last.querySelector('.contact-country');
                    const numEl = last.querySelector('.contact-num');
                    const rawNumber = (c.number || '').trim();
                    const legacyMatch = rawNumber.match(/^(\+\d{1,4})\s*(.*)$/);
                    const countryCode = c.countryCode || legacyMatch?.[1] || '+91';
                    if (iconEl) iconEl.value = c.icon || 'fas fa-phone';
                    if (countryEl) countryEl.value = countryCode;
                    if (numEl) numEl.value = legacyMatch ? legacyMatch[2].trim() : rawNumber;
                }
            });
            updateDynamicPreview('contact');
        } else {
            addContact();
        }

        if (Array.isArray(data.guardians) && data.guardians.length > 0) {
            data.guardians.forEach(g => {
                addGuardian();
                const items = document.querySelectorAll('#guardianList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const relEl = last.querySelector('.g-rel');
                    const relLabel = last.querySelector('.rb-relation-value');
                    const nameEl = last.querySelector('.g-name');
                    if (relEl) relEl.value = g.rel || '';
                    if (relLabel) relLabel.textContent = g.rel || '';
                    if (nameEl) nameEl.value = g.name || '';
                }
            });
            updateDynamicPreview('guardian');
        } else {
            addGuardian();
        }

        if (Array.isArray(data.idCards) && data.idCards.length > 0) {
            data.idCards.forEach(c => {
                addIDCard();
                const items = document.querySelectorAll('#idCardsList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const typeEl = last.querySelector('.id-type');
                    const numEl = last.querySelector('.id-number');
                    const expEl = last.querySelector('.id-expiry');
                    if (typeEl) typeEl.value = c.type || '';
                    if (numEl) numEl.value = c.number || '';
                    if (expEl) expEl.value = c.expiry || '';
                }
            });
            updateDynamicPreview('idcard');
        } else {
            addIDCard();
        }

        const summaryToggle = document.querySelector('input[data-toggle="prev-summary-container"]');
        if (summaryToggle) {
            summaryToggle.checked = !!(data.summary && data.summary.enabled);
            summaryToggle.dispatchEvent(new Event('change'));
        }
        setVal('#summaryInput', data.summary ? data.summary.text : '');

        const skillsToggle = document.querySelector('input[data-toggle="prev-skills-container"]');
        if (skillsToggle) {
            skillsToggle.checked = !!(data.skills && data.skills.enabled);
            skillsToggle.dispatchEvent(new Event('change'));
        }
        setVal('#skills', (data.skills && Array.isArray(data.skills.items)) ? data.skills.items.join(', ') : '');

        const langToggle = document.querySelector('input[data-toggle="prev-languages-container"]');
        if (langToggle) {
            langToggle.checked = !!(data.languages && data.languages.enabled);
            langToggle.dispatchEvent(new Event('change'));
        }
        if (data.languages && Array.isArray(data.languages.items) && data.languages.items.length > 0) {
            data.languages.items.forEach(l => {
                addLanguage();
                const items = document.querySelectorAll('#languagesList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const nameEl = last.querySelector('.lang-name');
                    const profEl = last.querySelector('.lang-prof');
                    if (nameEl) nameEl.value = l.name || '';
                    if (profEl) profEl.value = l.score || 5;
                }
            });
            updateDynamicPreview('lang');
        } else {
            addLanguage();
        }

        const hobbiesToggle = document.querySelector('input[data-toggle="prev-hobbies-container"]');
        if (hobbiesToggle) {
            hobbiesToggle.checked = !!(data.hobbies && data.hobbies.enabled);
            hobbiesToggle.dispatchEvent(new Event('change'));
        }
        setVal('#hobbies', (data.hobbies && Array.isArray(data.hobbies.items)) ? data.hobbies.items.join(', ') : '');

        // Strengths (older saved resumes may not have this field at all).
        const strengthsToggle = document.querySelector('input[data-toggle="prev-strengths-container"]');
        if (strengthsToggle) {
            strengthsToggle.checked = !!(data.strengths && data.strengths.enabled);
            strengthsToggle.dispatchEvent(new Event('change'));
        }
        setVal('#strengths', (data.strengths && Array.isArray(data.strengths.items)) ? data.strengths.items.join(', ') : '');
        renderTagSection('strengths');

        const eduToggle = document.querySelector('input[data-toggle="prev-education-container"]');
        if (eduToggle) {
            eduToggle.checked = !!(data.education && data.education.enabled);
            eduToggle.dispatchEvent(new Event('change'));
        }
        if (data.education && Array.isArray(data.education.items) && data.education.items.length > 0) {
            data.education.items.forEach(e => {
                addEducation();
                const items = document.querySelectorAll('#educationList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const degEl = last.querySelector('.edu-degree');
                    const schEl = last.querySelector('.edu-school');
                    const dateEl = last.querySelector('.edu-date');
                    const gradeEl = last.querySelector('.edu-grade');
                    if (degEl) degEl.value = e.degree || '';
                    if (schEl) schEl.value = e.school || '';
                    if (dateEl) dateEl.value = e.date || '';
                    if (gradeEl) gradeEl.value = e.grade || '';
                }
            });
            updateDynamicPreview('edu');
        } else {
            addEducation();
        }

        const expToggle = document.querySelector('input[data-toggle="prev-experience-container"]');
        if (expToggle) {
            expToggle.checked = !!(data.experience && data.experience.enabled);
            expToggle.dispatchEvent(new Event('change'));
        }
        if (data.experience && Array.isArray(data.experience.items) && data.experience.items.length > 0) {
            data.experience.items.forEach(e => {
                addExperience();
                const items = document.querySelectorAll('#experienceList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const titleEl = last.querySelector('.exp-title');
                    const compEl = last.querySelector('.exp-company');
                    const dateEl = last.querySelector('.exp-date');
                    const descEl = last.querySelector('.exp-desc');
                    if (titleEl) titleEl.value = e.title || '';
                    if (compEl) compEl.value = e.company || '';
                    if (dateEl) dateEl.value = e.date || '';
                    const startEl = last.querySelector('.exp-start');
                    const endEl = last.querySelector('.exp-end');
                    const currentEl = last.querySelector('.exp-current');
                    if (startEl) startEl.value = e.start || '';
                    if (endEl) endEl.value = e.end || '';
                    if (currentEl) currentEl.checked = !!e.current;
                    if (descEl) descEl.value = e.desc || '';
                }
            });
            updateDynamicPreview('exp');
        } else {
            addExperience();
        }

        const projToggle = document.querySelector('input[data-toggle="prev-projects-container"]');
        if (projToggle) {
            projToggle.checked = !!(data.projects && data.projects.enabled);
            projToggle.dispatchEvent(new Event('change'));
        }
        if (data.projects && Array.isArray(data.projects.items) && data.projects.items.length > 0) {
            data.projects.items.forEach(p => {
                addProject();
                const items = document.querySelectorAll('#projectsList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const nameEl = last.querySelector('.proj-name');
                    const techEl = last.querySelector('.proj-tech');
                    const descEl = last.querySelector('.proj-desc');
                    if (nameEl) nameEl.value = p.name || '';
                    if (techEl) techEl.value = p.tech || '';
                    if (descEl) descEl.value = p.desc || '';
                }
            });
            updateDynamicPreview('proj');
        } else {
            addProject();
        }

        const refToggle = document.querySelector('input[data-toggle="prev-references-container"]');
        if (refToggle) {
            refToggle.checked = !!(data.references && data.references.enabled);
            refToggle.dispatchEvent(new Event('change'));
        }
        if (data.references && Array.isArray(data.references.items) && data.references.items.length > 0) {
            data.references.items.forEach(r => {
                addReference();
                const items = document.querySelectorAll('#referencesList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    const nameEl = last.querySelector('.ref-name');
                    const desigEl = last.querySelector('.ref-desig');
                    const compEl = last.querySelector('.ref-comp');
                    const mobEl = last.querySelector('.ref-mob');
                    const emailEl = last.querySelector('.ref-email');
                    if (nameEl) nameEl.value = r.name || '';
                    if (desigEl) desigEl.value = r.desig || '';
                    if (compEl) compEl.value = r.comp || '';
                    if (mobEl) mobEl.value = r.mob || '';
                    if (emailEl) emailEl.value = r.email || '';
                }
            });
            updateDynamicPreview('ref');
        } else {
            addReference();
        }

        const certToggle = document.querySelector('input[data-toggle="prev-certifications-container"]');
        if (certToggle) {
            certToggle.checked = !(data.certifications && data.certifications.enabled === false);
            certToggle.dispatchEvent(new Event('change'));
        }
        if (data.certifications && Array.isArray(data.certifications.items) && data.certifications.items.length) {
            data.certifications.items.forEach(c => {
                addCertification();
                const items = document.querySelectorAll('#certificationsList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    last.querySelector('.cert-name').value = c.name || '';
                    last.querySelector('.cert-issuer').value = c.issuer || '';
                    last.querySelector('.cert-expiry').value = c.expiry || '';
                }
            });
        } else addCertification();
        updateDynamicPreview('cert');

        const achToggle = document.querySelector('input[data-toggle="prev-achievements-container"]');
        if (achToggle) {
            achToggle.checked = !(data.achievements && data.achievements.enabled === false);
            achToggle.dispatchEvent(new Event('change'));
        }
        if (data.achievements && Array.isArray(data.achievements.items) && data.achievements.items.length) {
            data.achievements.items.forEach(a => {
                addAchievement();
                const items = document.querySelectorAll('#achievementsList .dynamic-item');
                const last = items[items.length - 1];
                if (last) {
                    last.querySelector('.ach-title').value = a.title || '';
                    last.querySelector('.ach-year').value = a.year || '';
                    last.querySelector('.ach-desc').value = a.desc || '';
                }
            });
        } else addAchievement();
        updateDynamicPreview('ach');

        const decToggle = document.querySelector('input[data-toggle="prev-declaration-container"]');
        if (decToggle) {
            decToggle.checked = !!(data.declaration && data.declaration.enabled);
            decToggle.dispatchEvent(new Event('change'));
        }
        if (data.declaration) {
            setVal('#declarationInput', data.declaration.text);
            setVal('input[data-preview="prev-place"]', data.declaration.place);
            const dInput = document.getElementById('dateInput');
            if (dInput) {
                dInput.value = data.declaration.date || '';
                dInput.dispatchEvent(new Event('change'));
            }
            if (data.declaration.name) setVal('#declarationNameInput', data.declaration.name);
        }
        if (window.__rbUpdateDecFooter) window.__rbUpdateDecFooter();
    }

    function escapeHistoryText(value) {
        return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    }

    // --- FETCH & RENDER HISTORY LIST ---
    async function fetchResumeHistory(search = '') {
        const listContainer = document.getElementById('historyListContainer');
        if (!listContainer) return;
        listContainer.innerHTML = '<div style="padding: 1.5rem; text-align:center; color:#64748b;">Loading resumes...</div>';

        try {
            const res = await fetch(`/api/resume-builder?action=list&search=${encodeURIComponent(search)}`);
            const json = await res.json();

            if (!json.success || !json.data || json.data.length === 0) {
                listContainer.innerHTML = '<div style="padding: 1.5rem; text-align:center; color:#64748b;">No saved resumes found.</div>';
                return;
            }

            let html = '<table style="width:100%; border-collapse: collapse; font-size:0.88rem;">';
            html += `
                <thead>
                    <tr style="background: rgba(14,165,233,0.1); text-align: left; border-bottom: 1px solid #cbd5e1;">
                        <th style="padding: 10px 14px;">Name</th>
                        <th style="padding: 10px 14px;">Mobile</th>
                        <th style="padding: 10px 14px;">Email</th>
                        <th style="padding: 10px 14px;">Last Updated</th>
                        <th style="padding: 10px 14px; text-align: right;">Action</th>
                    </tr>
                </thead>
                <tbody>`;

            json.data.forEach(item => {
                html += `
                    <tr style="border-bottom: 1px solid #e2e8f0;">
                        <td style="padding: 10px 14px; font-weight:600;">${item.name ? escapeHistoryText(item.name) : '<i>Untitled</i>'}</td>
                        <td style="padding: 10px 14px;">${escapeHistoryText(item.mobile || '-')}</td>
                        <td style="padding: 10px 14px;">${escapeHistoryText(item.email || '-')}</td>
                        <td style="padding: 10px 14px; font-size:0.8rem; color:#64748b;">${escapeHistoryText(item.formatted_date || '')}</td>
                        <td style="padding: 10px 14px; text-align: right; white-space:nowrap;">
                            <button type="button" class="secondary-btn" style="padding: 4px 10px; font-size:0.78rem; margin-right:4px;" onclick="loadResumeById('${escapeHistoryText(item.id)}')">
                                <i class="fas fa-edit"></i> Open
                            </button>
                            <button type="button" class="remove-btn" style="position:static; padding: 4px 8px; font-size:0.85rem;" onclick="deleteResumeById('${escapeHistoryText(item.id)}')">
                                <i class="fas fa-trash"></i>
                            </button>
                        </td>
                    </tr>`;
            });

            html += '</tbody></table>';
            listContainer.innerHTML = html;
        } catch (e) {
            listContainer.innerHTML = '<div style="padding: 1.5rem; text-align:center; color:#ef4444;">Error connecting to API. Check console/logs.</div>';
        }
    }

    // --- GLOBAL ACTIONS: LOAD & DELETE ---
    window.loadResumeById = async function(id) {
        if (window.__rbHasUnsaved && window.__rbHasUnsaved() &&
            !(await window.__rbConfirm({ title: 'Open saved resume?', message: 'You have unsaved edits. Open the saved resume and discard the current edits?', confirmText: 'Open', icon: '📂' }))) return;
        try {
            const res = await fetch(`/api/resume-builder?action=get&id=${encodeURIComponent(id)}`, { credentials: 'same-origin' });
            const json = await res.json();
            if (json.success && json.data) {
                currentResumeId = json.id;
                populateResumeForm(json.data);
                if (typeof window.__rbOnSaved === 'function') window.__rbOnSaved();
                const historyModal = document.getElementById('historyModal');
                if (historyModal) historyModal.style.display = 'none';
                showToast('Resume loaded for editing', 'success');
            } else {
                showToast(json.message || 'Failed to load resume data', 'error');
            }
        } catch (e) {
            showToast('Error loading resume details', 'error');
        }
    };

    window.deleteResumeById = async function(id) {
        if (!(await window.__rbConfirm({ title: 'Delete this resume?', message: 'This saved resume will be deleted from the centre database.', confirmText: 'Delete', danger: true, icon: '🗑' }))) return;

        try {
            const res = await fetch('/api/resume-builder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ action: 'delete', id })
            });
            const json = await res.json();
            if (json.success) {
                showToast('Resume deleted successfully', 'success');
                if (currentResumeId === id) currentResumeId = null;
                const searchVal = document.getElementById('historySearchInput')?.value || '';
                fetchResumeHistory(searchVal);
            } else {
                showToast(json.message || 'Failed to delete resume', 'error');
            }
        } catch (e) {
            showToast('Error deleting resume', 'error');
        }
    };

    // --- BUTTON EVENT BINDINGS ---
    document.getElementById('saveResumeBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        saveResume(false);
    });

    document.getElementById('newResumeBtn')?.addEventListener('click', async (e) => {
        e.preventDefault();
        if (await window.__rbConfirm({ title: 'Start a new resume?', message: 'Any unsaved edits will be cleared and a fresh form will open.', confirmText: 'New resume', icon: '✦' })) {
            currentResumeId = null;
            if (typeof window.__rbClearDraft === 'function') window.__rbClearDraft();
            document.getElementById('bioDataForm')?.reset();
            window.location.reload();
        }
    });

    const historyBtn = document.getElementById('historyBtn');
    const historyModal = document.getElementById('historyModal');
    if (historyBtn && historyModal) {
        historyBtn.addEventListener('click', (e) => {
            e.preventDefault();
            historyModal.style.display = 'flex';
            const searchInp = document.getElementById('historySearchInput');
            if (searchInp) searchInp.value = '';
            fetchResumeHistory('');
        });
    }

    const closeHistoryBtn = document.getElementById('closeHistoryModal');
    if (closeHistoryBtn && historyModal) {
        closeHistoryBtn.addEventListener('click', (e) => {
            e.preventDefault();
            historyModal.style.display = 'none';
        });
    }

    let searchDebounceTimer;
    const searchInput = document.getElementById('historySearchInput');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                fetchResumeHistory(e.target.value.trim());
            }, 300);
        });
    }

    // Spelling + capitalisation helpers
    document.querySelectorAll('#bioDataForm input[type="text"], #bioDataForm textarea').forEach(field => {
        field.setAttribute('spellcheck', 'true');
    });
    const titleCase = (value) => value.trim().replace(/\s+/g, ' ')
        .split(' ').map(word => word.length <= 3 && word === word.toUpperCase() && /[A-Z]/.test(word)
            ? word : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    ['input[data-preview="prev-name"]', 'input[data-preview="prev-title"]'].forEach(sel => {
        document.querySelector(sel)?.addEventListener('blur', (e) => {
            if (e.target.value.trim()) {
                e.target.value = titleCase(e.target.value);
                e.target.dispatchEvent(new Event('input', { bubbles: true }));
            }
        });
    });
    ['skills', 'hobbies', 'strengths'].forEach(id => {
        document.getElementById(id)?.addEventListener('blur', (e) => {
            const seen = new Set();
            const items = e.target.value.split(',').map(s => s.trim()).filter(item => {
                if (!item) return false;
                const key = item.toLowerCase();
                if (seen.has(key)) return false;
                seen.add(key); return true;
            });
            e.target.value = items.join(', ');
            e.target.dispatchEvent(new Event('input', { bubbles: true }));
        });
    });

    // --- DRAFT AUTO-SAVE (localStorage) ---
    // Behaviour: typing saves a draft in this browser (debounced).
    // Refresh/reopen restores it with a visible "Draft restored" note.
    // Successful Save, opening a History resume, or New clears the draft,
    // so a previous candidate's data never resurrects after those actions.
    const DRAFT_KEY = 'resume-builder-draft-v1';
    let unsavedEdits = false;
    let draftTimer = null;
    const draftStatusEl = document.getElementById('draftStatus');
    const setDraftStatus = (text) => { if (draftStatusEl) draftStatusEl.textContent = text; };
    const draftHasContent = (data) => Boolean(
        data?.personal?.name || data?.personal?.title || data?.personal?.email ||
        (data?.contacts && data.contacts.length) ||
        (data?.skills?.items && data.skills.items.length) ||
        (data?.strengths?.items && data.strengths.items.length) ||
        (data?.education?.items && data.education.items.length) ||
        (data?.experience?.items && data.experience.items.length)
    );
    const writeDraft = () => {
        if (window.__rbSuppressDraft) return;
        try {
            const data = collectResumeData();
            if (!draftHasContent(data)) { localStorage.removeItem(DRAFT_KEY); return; }
            const draft = {
                savedAt: new Date().toISOString(),
                currentResumeId,
                category: document.getElementById('resumeCategory')?.value || 'general',
                data
            };
            try {
                localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
            } catch (quotaError) {
                // Photo may exceed storage quota: retry without it.
                draft.data = { ...data, photo: null };
                localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
            }
            setDraftStatus('Draft saved ' + new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }));
        } catch (e) { /* storage unavailable: draft is best-effort */ }
    };
    const scheduleDraft = () => {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(writeDraft, 600);
    };
    window.__rbMarkUnsaved = () => { unsavedEdits = true; scheduleDraft(); };
    window.__rbHasUnsaved = () => unsavedEdits;
    window.__rbClearDraft = () => {
        unsavedEdits = false;
        clearTimeout(draftTimer);
        try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        setDraftStatus('');
    };
    window.__rbOnSaved = () => { window.__rbClearDraft(); setDraftStatus('Saved'); };
    const onFormEdit = (event) => {
        if (window.__rbSuppressDraft) return;
        const target = event.target;
        if (!target || target.id === 'historySearchInput') return;
        if (target.id === 'rbSelectedSection') return;
        if (target.closest && target.closest('#historyModal')) return;
        const inForm = target.closest && target.closest('#bioDataForm');
        if (!inForm && target.id !== 'templateSelector') return;
        unsavedEdits = true;
        scheduleDraft();
    };
    document.addEventListener('input', onFormEdit);
    document.addEventListener('change', onFormEdit);
    // Photo crop applies without a form input event.
    const prevPhotoEl = document.getElementById('prev-photo');
    if (prevPhotoEl) {
        new MutationObserver(() => { if (!window.__rbSuppressDraft) window.__rbMarkUnsaved(); })
            .observe(prevPhotoEl, { attributes: true, attributeFilter: ['src'] });
    }
    window.addEventListener('beforeunload', (event) => {
        if (!unsavedEdits) return;
        writeDraft();
        event.preventDefault();
        event.returnValue = '';
    });
    // Restore draft on load.
    try {
        const rawDraft = localStorage.getItem(DRAFT_KEY);
        if (rawDraft) {
            const draft = JSON.parse(rawDraft);
            if (draft && draft.data && draftHasContent(draft.data)) {
                const categorySelect = document.getElementById('resumeCategory');
                if (categorySelect && draft.category) categorySelect.value = draft.category;
                currentResumeId = draft.currentResumeId || null;
                populateResumeForm(draft.data);
                unsavedEdits = true;
                const when = draft.savedAt ? new Date(draft.savedAt).toLocaleString('en-IN') : '';
                setDraftStatus('Draft restored' + (when ? ' (' + when + ')' : ''));
                showToast('Draft restored. Click New to start fresh, or Save to keep it.', 'success');
            } else {
                localStorage.removeItem(DRAFT_KEY);
            }
        }
    } catch (e) { /* corrupted draft: ignore */ }

    // --- DOWNLOAD PDF (validate -> auto-save -> print-to-PDF) ---
    // Honest behaviour: this opens the browser print dialog with the
    // document title set to "<Candidate>_Resume", so "Save as PDF" in the
    // dialog produces a candidate-named PDF file. It is not a server-
    // generated PDF.
    const downloadBtn = document.getElementById('downloadPdfBtn');
    if (downloadBtn) {
        downloadBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const emailInput = document.querySelector('input[data-preview="prev-email"]');
            let firstInvalid = null;
            if (emailInput && emailInput.value.trim() && !validateEmailField(emailInput)) firstInvalid = emailInput;
            document.querySelectorAll('#contactList .contact-num').forEach(input => {
                if (input.value.trim() && !validateInternationalMobile(input) && !firstInvalid) firstInvalid = input;
            });
            if (firstInvalid) {
                showToast('Please fix the highlighted mobile number / email errors', 'error');
                firstInvalid.focus();
                return;
            }
            if (!validateRequiredFields()) return;
            downloadBtn.classList.add('loading');
            downloadBtn.disabled = true;
            try {
                const saved = await saveResume(true);
                if (!saved && !(await window.__rbConfirm({ title: 'Could not save', message: 'The resume could not be saved to the centre database. Continue to PDF anyway?', confirmText: 'Continue to PDF', icon: '⚠' }))) {
                    return;
                }
                const payload = collectResumeData();
                // PDF file name = candidate's own name. Unicode letters
                // are kept so a Malayalam name stays a Malayalam file
                // name; spaces/initials/dots become underscores.
                let fileBase = 'Professional_Resume';
                if (payload.personal && payload.personal.name) {
                    const cleanName = payload.personal.name.trim()
                        .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
                    if (cleanName) fileBase = cleanName + '_Resume';
                }
                const originalTitle = document.title;
                document.title = fileBase;
                // Restore ONLY after printing finishes. A timed restore
                // can fire while Chrome's Save-as-PDF dialog is still
                // open and revert the suggested file name.
                const restoreTitle = () => { document.title = originalTitle; };
                window.addEventListener('afterprint', restoreTitle, { once: true });
                showToast('Choose "Save as PDF" — file name: ' + fileBase + '.pdf', 'success');
                window.print();
            } finally {
                downloadBtn.classList.remove('loading');
                downloadBtn.disabled = false;
            }
        });
    }

    // Job-title (and education/board/etc.) suggestion dropdowns live in
    // resume-enhancements.js — one shared full-list dropdown for all
    // suggestion fields. (A job-title-only menu used to live here.)

});
