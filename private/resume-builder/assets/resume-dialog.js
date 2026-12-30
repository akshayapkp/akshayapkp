/* Resume Builder designed dialog + toast (replaces native
   alert/confirm/prompt, Irfan 2026-12-30). Promise-based:
   __rbConfirm({title,message,confirmText,cancelText,danger}) -> bool
   __rbPrompt({title,label,value}) -> string|null
   __rbToast(message, 'success'|'error') */
(() => {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
    .rb-dialog-backdrop{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;
      background:rgba(15,23,42,.55);backdrop-filter:blur(3px);animation:rbDlgFade .18s ease;padding:16px;box-sizing:border-box}
    @keyframes rbDlgFade{from{opacity:0}to{opacity:1}}
    @keyframes rbDlgPop{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
    .rb-dialog{width:min(420px,100%);border-radius:20px;padding:26px 26px 22px;box-sizing:border-box;
      background:linear-gradient(160deg,#ffffff,#eef4ff);color:#0f172a;
      box-shadow:0 30px 70px rgba(2,6,23,.45);animation:rbDlgPop .22s cubic-bezier(.2,.9,.3,1.2);font-family:inherit}
    .rb-dialog-icon{width:52px;height:52px;border-radius:16px;display:flex;align-items:center;justify-content:center;
      font-size:1.45rem;color:#fff;margin-bottom:14px;background:linear-gradient(135deg,#1e3a8a,#2563eb 60%,#0284c7);
      box-shadow:0 10px 24px rgba(37,99,235,.4)}
    .rb-dialog.danger .rb-dialog-icon{background:linear-gradient(135deg,#991b1b,#dc2626);box-shadow:0 10px 24px rgba(220,38,38,.4)}
    .rb-dialog h3{margin:0 0 8px;font-size:1.12rem;font-weight:800}
    .rb-dialog p{margin:0 0 6px;font-size:.92rem;line-height:1.55;color:#475569}
    .rb-dialog label{display:block;font-size:.8rem;font-weight:700;margin:12px 0 6px;color:#334155}
    .rb-dialog input{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:12px;border:1.5px solid #cbd5e1;
      font-size:.95rem;font-family:inherit;background:#fff;color:#0f172a;outline:none}
    .rb-dialog input:focus{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.2)}
    .rb-dialog-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:20px}
    .rb-dialog-actions button{border:0;cursor:pointer;font-family:inherit;font-weight:800;font-size:.9rem;
      padding:11px 20px;border-radius:999px;transition:transform .12s,box-shadow .12s,background .12s}
    .rb-dialog-actions button:hover{transform:translateY(-1px)}
    .rb-dialog-cancel{background:#e2e8f0;color:#334155}
    .rb-dialog-cancel:hover{background:#cbd5e1}
    .rb-dialog-ok{background:linear-gradient(120deg,#1e3a8a,#2563eb 60%,#0284c7);color:#fff;box-shadow:0 10px 22px rgba(37,99,235,.35)}
    .rb-dialog.danger .rb-dialog-ok{background:linear-gradient(120deg,#991b1b,#dc2626);box-shadow:0 10px 22px rgba(220,38,38,.35)}
    @media (prefers-color-scheme:dark){
      .rb-dialog{background:linear-gradient(160deg,#1e293b,#0f172a);color:#f1f5f9}
      .rb-dialog p{color:#94a3b8}.rb-dialog label{color:#cbd5e1}
      .rb-dialog input{background:#0f172a;border-color:#334155;color:#f1f5f9}
      .rb-dialog-cancel{background:#334155;color:#e2e8f0}.rb-dialog-cancel:hover{background:#475569}}
    body.dark .rb-dialog,html.dark .rb-dialog{background:linear-gradient(160deg,#1e293b,#0f172a);color:#f1f5f9}
    body.dark .rb-dialog p,html.dark .rb-dialog p{color:#94a3b8}
    @media print{.rb-dialog-backdrop{display:none!important}}`;
  document.head.appendChild(style);

  function open({ title, message, icon, danger, inputLabel, inputValue, confirmText, cancelText }) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'rb-dialog-backdrop';
      const box = document.createElement('div');
      box.className = 'rb-dialog' + (danger ? ' danger' : '');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-modal', 'true');
      const iconEl = document.createElement('div');
      iconEl.className = 'rb-dialog-icon';
      iconEl.textContent = icon || '✦';
      const h = document.createElement('h3'); h.textContent = title || 'Resume Builder';
      box.append(iconEl, h);
      if (message) { const p = document.createElement('p'); p.textContent = message; box.appendChild(p); }
      let input = null;
      if (inputLabel != null) {
        const label = document.createElement('label'); label.textContent = inputLabel;
        input = document.createElement('input');
        input.type = 'text'; input.value = inputValue || '';
        label.appendChild(input); box.appendChild(label);
      }
      const actions = document.createElement('div');
      actions.className = 'rb-dialog-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button'; cancelBtn.className = 'rb-dialog-cancel';
      cancelBtn.textContent = cancelText || 'Cancel';
      const okBtn = document.createElement('button');
      okBtn.type = 'button'; okBtn.className = 'rb-dialog-ok';
      okBtn.textContent = confirmText || 'OK';
      actions.append(cancelBtn, okBtn);
      box.appendChild(actions);
      backdrop.appendChild(box);
      document.body.appendChild(backdrop);
      const prevFocus = document.activeElement;
      const close = (value) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey, true);
        if (prevFocus && prevFocus.focus) prevFocus.focus();
        resolve(value);
      };
      const ok = () => close(input ? input.value : true);
      const cancel = () => close(input ? null : false);
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        else if (e.key === 'Enter' && (input || document.activeElement === okBtn)) { e.preventDefault(); ok(); }
      }
      document.addEventListener('keydown', onKey, true);
      okBtn.addEventListener('click', ok);
      cancelBtn.addEventListener('click', cancel);
      backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) cancel(); });
      (input || okBtn).focus();
      if (input) input.select();
    });
  }

  window.__rbConfirm = (opts) => open(opts || {});
  window.__rbPrompt = (opts) => open({ ...(opts || {}), inputLabel: (opts && opts.label) || 'Text', inputValue: (opts && opts.value) || '', confirmText: (opts && opts.confirmText) || 'Save' });
  window.__rbToast = (message, type = 'success') => {
    const box = document.getElementById('toast');
    const msgEl = document.getElementById('toastMsg');
    if (!box || !msgEl) return;
    const icon = box.querySelector('i');
    if (icon) icon.className = type === 'success' ? 'fas fa-circle-check' : 'fas fa-circle-exclamation';
    msgEl.textContent = message;
    box.className = 'toast ' + type + ' show';
    window.clearTimeout(box.__rbToastTimer);
    box.__rbToastTimer = window.setTimeout(() => box.classList.remove('show'), 4500);
  };
  window.showToast = window.__rbToast;
})();
