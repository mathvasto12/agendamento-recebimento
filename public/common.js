// Utilitários compartilhados pela página pública e pelo painel.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WD_LONG = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(url, opts = {}) {
  const o = { credentials: 'same-origin', ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } };
  if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
  let res;
  try { res = await fetch(url, o); } catch { throw { status: 0, code: 'REDE', message: 'Sem conexão. Verifique a internet e tente novamente.' }; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { status: res.status, code: data.error, message: data.message || 'Erro inesperado.', ...data };
  return data;
}

function hm(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }
function ymdParts(d) { const [y, m, dd] = d.split('-').map(Number); return { y, m, d: dd, wd: new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }; }
function fmtDate(d) { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; }
function fmtDateShort(d) { const p = ymdParts(d); return `${WD[p.wd]}, ${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}`; }
function addDays(d, n) { const p = ymdParts(d); const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n)); return t.toISOString().slice(0, 10); }
function fmtPhone(p) { const d = String(p || '').replace(/\D/g, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return p || ''; }
function fmtCnpj(c) { const d = String(c || '').replace(/\D/g, ''); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : (c || ''); }
function fmtPlate(p) { return p ? (p.length === 7 ? p.slice(0, 3) + '-' + p.slice(3) : p) : ''; }
function fmtNum(n) { return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
function dockLabel(n) { return 'Doca ' + String(n).padStart(2, '0'); }

function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'toast toast-' + type; el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3800);
  setTimeout(() => el.remove(), 4300);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* */ }
    ta.remove(); return ok;
  }
}

function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- formulário de entrega (usado na página pública e no agendamento manual) ----------
function fieldLabel(base, mode) { return mode === 'obrigatorio' ? base : `${base} <span class="opt">(opcional)</span>`; }

function bookingFieldsHtml(cfg, v = {}) {
  const F = cfg.fields || {};
  const inv = Array.isArray(v.invoices) ? v.invoices.join(', ') : (v.invoices || '');
  const show = (k) => (F[k] || 'opcional') !== 'oculto';
  return `
  <fieldset class="fs"><legend>Motorista</legend>
    <label class="fld"><span>Nome completo</span><input name="driver_name" autocomplete="name" value="${esc(v.driver_name)}" required></label>
    <label class="fld"><span>Telefone / WhatsApp</span><input name="driver_phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 98765-4321" value="${esc(fmtPhone(v.driver_phone))}" required></label>
  </fieldset>
  <fieldset class="fs"><legend>Empresa</legend>
    <p class="hint">Informe a transportadora, o fornecedor ou os dois, se forem empresas diferentes.</p>
    <label class="fld"><span>Transportadora</span><input name="carrier" autocomplete="organization" value="${esc(v.carrier)}"></label>
    <label class="fld"><span>Fornecedor</span><input name="supplier" value="${esc(v.supplier)}"></label>
    ${show('cnpj') ? `<label class="fld"><span>${fieldLabel('CNPJ', F.cnpj)}</span><input name="cnpj" inputmode="numeric" placeholder="00.000.000/0000-00" value="${esc(fmtCnpj(v.cnpj))}"></label>` : ''}
    ${show('email') ? `<label class="fld"><span>${fieldLabel('E-mail de contato', F.email)}</span><input name="email" type="email" inputmode="email" autocomplete="email" value="${esc(v.email)}"></label>` : ''}
  </fieldset>
  <fieldset class="fs"><legend>Veículo</legend>
    <div class="row2">
      <label class="fld"><span>Placa do veículo</span><input name="plate" class="upper" placeholder="ABC1D23" maxlength="8" autocapitalize="characters" value="${esc(v.plate)}" required></label>
      ${show('trailer_plate') ? `<label class="fld"><span>${fieldLabel('Placa da carreta', F.trailer_plate)}</span><input name="trailer_plate" class="upper" placeholder="Se houver" maxlength="8" autocapitalize="characters" value="${esc(v.trailer_plate)}"></label>` : ''}
    </div>
  </fieldset>
  <fieldset class="fs"><legend>Entrega</legend>
    <label class="fld"><span>Nota(s) fiscal(is)</span><input name="invoices" inputmode="numeric" placeholder="Ex.: 123456, 123457" value="${esc(inv)}" required>
      <small class="hint">Separe várias notas por vírgula.</small></label>
    <div class="row2">
      <label class="fld"><span>Quantidade</span><input name="volume_qty" type="number" inputmode="decimal" min="0" step="any" value="${esc(v.volume_qty)}" required></label>
      <label class="fld"><span>Unidade</span><select name="volume_unit" required>
        <option value="">Escolha…</option>
        ${cfg.volume_units.map(u => `<option ${v.volume_unit === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}
      </select></label>
    </div>
    ${show('notes') ? `<label class="fld"><span>${fieldLabel('Observações', F.notes)}</span><textarea name="notes" rows="2" maxlength="500">${esc(v.notes)}</textarea></label>` : ''}
  </fieldset>`;
}

function wireBookingFields(root) {
  const phone = root.querySelector('[name=driver_phone]');
  phone && phone.addEventListener('input', () => {
    const d = phone.value.replace(/\D/g, '').slice(0, 11);
    phone.value = d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
  });
  root.querySelectorAll('.upper').forEach(i => i.addEventListener('input', () => { i.value = i.value.toUpperCase(); }));
  const cnpj = root.querySelector('[name=cnpj]');
  cnpj && cnpj.addEventListener('blur', () => { cnpj.value = fmtCnpj(cnpj.value); });
}

function readBookingFields(root) {
  const o = {};
  root.querySelectorAll('input[name], select[name], textarea[name]').forEach(i => { o[i.name] = i.value.trim(); });
  return o;
}

// Validação no navegador (o servidor valida de novo).
function checkBookingFields(cfg, v) {
  const e = {}; const F = cfg.fields || {};
  if (!v.driver_name || v.driver_name.split(/\s+/).length < 2) e.driver_name = 'Informe o nome completo do motorista.';
  const ph = (v.driver_phone || '').replace(/\D/g, '');
  if (ph.length < 10 || ph.length > 11) e.driver_phone = 'Informe DDD + número.';
  if (!v.carrier && !v.supplier) e.carrier = 'Informe a transportadora ou o fornecedor.';
  const plate = (v.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate)) e.plate = 'Placa inválida (ex.: ABC1D23).';
  const tp = (v.trailer_plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (tp && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(tp)) e.trailer_plate = 'Placa da carreta inválida.';
  for (const k of ['cnpj', 'email', 'trailer_plate', 'notes']) if (F[k] === 'obrigatorio' && !v[k]) e[k] = 'Campo obrigatório.';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = 'E-mail inválido.';
  if (v.cnpj && v.cnpj.replace(/\D/g, '').length !== 14) e.cnpj = 'CNPJ deve ter 14 dígitos.';
  if (!(v.invoices || '').split(/[,;\s]+/).filter(Boolean).length) e.invoices = 'Informe ao menos uma nota fiscal.';
  if (!(Number(String(v.volume_qty).replace(',', '.')) > 0)) e.volume_qty = 'Informe a quantidade.';
  if (!v.volume_unit) e.volume_unit = 'Escolha a unidade.';
  return e;
}

function showFieldErrors(root, errors) {
  root.querySelectorAll('.err-msg').forEach(x => x.remove());
  root.querySelectorAll('.has-err').forEach(x => x.classList.remove('has-err'));
  let first = null;
  for (const [k, msg] of Object.entries(errors || {})) {
    const inp = root.querySelector(`[name=${k}]`);
    if (!inp) continue;
    const lab = inp.closest('.fld'); lab.classList.add('has-err');
    const m = document.createElement('small'); m.className = 'err-msg'; m.textContent = msg; lab.appendChild(m);
    inp.setAttribute('aria-invalid', 'true');
    first = first || inp;
  }
  if (first) {
    // Em celulares, focar um campo de data/hora abre o seletor nativo por cima da tela: só rolar até ele.
    if (/date|time/.test(first.type)) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else first.focus();
  }
  return !first;
}

// ---------- comprovante ----------
function receiptText(r, cdName, privateUrl) {
  return [
    `COMPROVANTE DE AGENDAMENTO — ${cdName}`,
    `Protocolo: ${r.protocol}`,
    `Data: ${fmtDate(r.date)} (${WD_LONG[ymdParts(r.date).wd]})`,
    `Horário: ${r.start} às ${r.end}`,
    `Doca: ${String(r.dock_number).padStart(2, '0')}`,
    `Empresa: ${r.company}`,
    `Placa: ${fmtPlate(r.plate)}${r.trailer_plate ? ' · Carreta: ' + fmtPlate(r.trailer_plate) : ''}`,
    `Notas fiscais: ${r.invoices.join(', ')}`,
    `Volume: ${fmtNum(r.volume_qty)} ${r.volume_unit}`,
    `Status: ${r.status}`,
    privateUrl ? `Consultar: ${privateUrl}` : '',
  ].filter(Boolean).join('\n');
}

async function receiptPng(r, cdName, privateUrl) {
  const W = 720, pad = 48;
  const c = document.createElement('canvas'); c.width = W; c.height = 1060;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height);
  g.fillStyle = '#0f3d3e'; g.fillRect(0, 0, W, 120);
  g.fillStyle = '#fff'; g.font = '600 22px system-ui, sans-serif'; g.fillText(cdName, pad, 52);
  g.font = '16px system-ui, sans-serif'; g.fillText('Comprovante de agendamento de recebimento', pad, 84);
  g.fillStyle = '#5b6b6b'; g.font = '15px system-ui, sans-serif'; g.fillText('PROTOCOLO', pad, 170);
  g.fillStyle = '#111'; g.font = '700 40px ui-monospace, monospace'; g.fillText(r.protocol, pad, 214);
  const rows = [
    ['Data', `${fmtDate(r.date)} · ${WD_LONG[ymdParts(r.date).wd]}`], ['Horário', `${r.start} às ${r.end}`],
    ['Doca', String(r.dock_number).padStart(2, '0')], ['Empresa', r.company],
    ['Placa', fmtPlate(r.plate) + (r.trailer_plate ? '  ·  Carreta ' + fmtPlate(r.trailer_plate) : '')],
    ['Notas fiscais', r.invoices.join(', ')], ['Volume', `${fmtNum(r.volume_qty)} ${r.volume_unit}`], ['Status', r.status],
  ];
  let y = 270;
  for (const [k, v] of rows) {
    g.fillStyle = '#5b6b6b'; g.font = '15px system-ui, sans-serif'; g.fillText(k, pad, y);
    g.fillStyle = '#111'; g.font = (k === 'Doca' || k === 'Horário' ? '700 ' : '500 ') + '22px system-ui, sans-serif';
    let text = String(v || '');
    while (g.measureText(text).width > W - pad * 2 - 170 && text.length > 4) text = text.slice(0, -2);
    if (text !== String(v || '')) text = text.slice(0, -1) + '…';
    g.fillText(text, pad + 170, y); y += 50;
  }
  if (privateUrl && r.token) {
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `/api/public/bookings/${r.token}/qr.png`; });
      g.drawImage(img, pad, y + 4, 190, 190);
      g.fillStyle = '#5b6b6b'; g.font = '15px system-ui, sans-serif';
      g.fillText('Aponte a câmera para consultar', pad + 214, y + 80);
      g.fillText('o agendamento pelo celular.', pad + 214, y + 104);
    } catch { /* sem QR */ }
  }
  g.fillStyle = '#5b6b6b'; g.font = '13px system-ui, sans-serif';
  g.fillText('Apresente este comprovante na portaria. Chegue com antecedência.', pad, c.height - 36);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}

function statusClass(s) {
  return { 'Agendado': 'st-agendado', 'Chegou ao CD': 'st-chegou', 'Em recebimento': 'st-receb', 'Concluído': 'st-concl', 'Cancelado': 'st-cancel', 'Não compareceu': 'st-noshow' }[s] || '';
}

// Ao corrigir um campo, some a mensagem de erro dele.
document.addEventListener('input', (e) => {
  const f = e.target.closest && e.target.closest('.fld.has-err');
  if (!f) return;
  f.classList.remove('has-err');
  f.querySelectorAll('.err-msg').forEach(x => x.remove());
  e.target.removeAttribute('aria-invalid');
}, true);
