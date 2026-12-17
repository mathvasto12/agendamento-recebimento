// Página pública: 3 etapas — dados, horário/doca, revisão e confirmação.
const S = { cfg: null, step: 1, data: {}, days: [], date: null, avail: null, slot: null, dock: null, notice: null, sending: false, timer: null };
const DRAFT = 'agendamento_rascunho_v1';

function saveDraft() { try { sessionStorage.setItem(DRAFT, JSON.stringify({ data: S.data })); } catch { /* sem storage */ } }
function loadDraft() { try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); if (d && d.data) S.data = d.data; } catch { /* */ } }
function clearDraft() { try { sessionStorage.removeItem(DRAFT); } catch { /* */ } }

async function init() {
  try {
    S.cfg = await api('/api/public/config');
  } catch (e) { $('#body').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; return; }
  $('#cdName').textContent = S.cfg.cd_name;
  document.title = `Agendar entrega · ${S.cfg.cd_name}`;
  loadDraft();
  render();
}

function setSteps() {
  $$('#steps li').forEach(li => {
    const n = +li.dataset.s;
    li.className = n === S.step ? 'on' : n < S.step ? 'done' : '';
    if (n === S.step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
}

function render() {
  clearInterval(S.timer);
  setSteps();
  window.scrollTo(0, 0);
  if (S.step === 1) return renderStep1();
  if (S.step === 2) return renderStep2();
  if (S.step === 3) return renderStep3();
}

// ---------- Etapa 1 ----------
function renderStep1() {
  $('#body').innerHTML = `
    <p class="muted small">Preencha os dados da entrega. Na próxima etapa você escolhe a data, o horário e a doca.</p>
    <form id="f1" novalidate>${bookingFieldsHtml(S.cfg, S.data)}</form>`;
  $('#foot').innerHTML = `<button class="btn btn-pri" id="next1">Escolher horário →</button>`;
  const f = $('#f1');
  wireBookingFields(f);
  f.addEventListener('input', () => { S.data = readBookingFields(f); saveDraft(); });
  f.addEventListener('submit', e => { e.preventDefault(); next1(); });
  $('#next1').onclick = next1;
}
function next1() {
  const f = $('#f1');
  S.data = readBookingFields(f); saveDraft();
  if (!showFieldErrors(f, checkBookingFields(S.cfg, S.data))) return;
  S.step = 2; render();
}

// ---------- Etapa 2 ----------
async function loadDays() {
  const r = await api('/api/public/days');
  S.days = r.days;
  if (!S.date || !S.days.some(d => d.date === S.date && d.free > 0)) {
    const first = S.days.find(d => d.free > 0);
    S.date = first ? first.date : null;
  }
}
async function loadAvail() {
  if (!S.date) { S.avail = null; return; }
  S.avail = await api('/api/public/availability?date=' + S.date);
  // se a vaga escolhida deixou de existir, desmarca
  if (S.slot && S.dock) {
    const s = S.avail.slots.find(x => x.start === S.slot.start);
    if (!s || !s.docks.some(d => d.number === S.dock)) {
      if (S.date === S.slot.date) S.notice = S.notice || `A vaga das ${S.slot.label} na ${dockLabel(S.dock)} acabou de ser preenchida. Escolha outra vaga.`;
      S.slot = null; S.dock = null;
    }
  }
}

async function renderStep2(skipLoad) {
  $('#foot').innerHTML = `<button class="btn" id="back2">← Dados</button><button class="btn btn-pri" id="next2" ${S.slot ? '' : 'disabled'}>Revisar →</button>`;
  $('#back2').onclick = () => { S.step = 1; render(); };
  $('#next2').onclick = () => { if (S.slot) { S.step = 3; render(); } };
  if (!skipLoad) {
    $('#body').innerHTML = `<p class="muted">Buscando horários disponíveis…</p>`;
    try { await loadDays(); await loadAvail(); } catch (e) { $('#body').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div><button class="btn" onclick="renderStep2()">Tentar novamente</button>`; return; }
  }
  const daysHtml = S.days.map(d => {
    const p = ymdParts(d.date);
    return `<button class="day ${d.date === S.date ? 'sel' : ''}" data-date="${d.date}" ${d.free ? '' : 'disabled'} aria-pressed="${d.date === S.date}"
      aria-label="${WD_LONG[p.wd]}, ${fmtDate(d.date)}: ${d.holiday ? 'feriado' : d.free ? d.free + ' vagas' : 'sem vagas'}">
      <div class="wd">${WD[p.wd]}</div><div class="dn">${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}</div>
      <div class="fr">${d.holiday ? 'Feriado' : d.free ? d.free + ' vagas' : 'Sem vagas'}</div></button>`;
  }).join('');
  let slotsHtml = '';
  if (!S.date) slotsHtml = `<div class="alert alert-warn">Não há vagas disponíveis nos próximos ${S.cfg.max_days_ahead} dias. Entre em contato com o CD.</div>`;
  else if (!S.avail || !S.avail.slots.length) slotsHtml = `<div class="alert alert-warn">Não há vagas nesta data. Escolha outro dia.</div>`;
  else slotsHtml = S.avail.slots.map(s => `
    <div class="slot"><div class="slot-h"><b>${s.label}</b><span class="small muted">${s.docks.length} doca${s.docks.length > 1 ? 's' : ''} livre${s.docks.length > 1 ? 's' : ''}</span></div>
      <div class="dockbtns">${s.docks.map(d => {
        const sel = S.slot && S.slot.start === s.start && S.slot.date === S.date && S.dock === d.number;
        return `<button class="dockbtn ${sel ? 'sel' : ''}" data-start="${s.start}" data-dock="${d.number}" aria-pressed="${sel}" aria-label="${s.label}, ${esc(d.name)}"><small>Doca</small>${String(d.number).padStart(2, '0')}</button>`;
      }).join('')}</div></div>`).join('');

  $('#body').innerHTML = `
    ${S.notice ? `<div class="alert alert-warn" role="alert">${esc(S.notice)}</div>` : ''}
    <h2 style="font-size:17px">Escolha a data</h2>
    <div class="days" id="days">${daysHtml}</div>
    ${S.date ? `<h2 style="font-size:17px">Horários em ${fmtDateShort(S.date)}</h2>` : ''}
    <div class="legend"><span><i class="sw" style="background:var(--free);border-color:var(--free-line)"></i>Doca livre — toque para escolher</span><span><i class="sw" style="background:var(--pri);border-color:var(--pri)"></i>Sua escolha</span></div>
    <p class="small muted">Antecedência mínima de ${fmtNum(S.cfg.min_advance_hours)} h · Janelas de ${S.cfg.slot_minutes} min · Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
    <div id="slots">${slotsHtml}</div>`;
  const sel = $('.day.sel'); if (sel) sel.scrollIntoView({ inline: 'center', block: 'nearest' });
  $$('#days .day').forEach(b => b.onclick = async () => { S.date = b.dataset.date; S.notice = null; await loadAvail().catch(() => {}); renderStep2(true); });
  $$('#slots .dockbtn').forEach(b => b.onclick = () => {
    const s = S.avail.slots.find(x => x.start === +b.dataset.start);
    S.slot = { date: S.date, start: s.start, end: s.end, label: s.label };
    S.dock = +b.dataset.dock; S.notice = null;
    renderStep2(true);
    $('#next2').scrollIntoView({ block: 'nearest' });
  });
  S.timer = setInterval(async () => { try { await loadDays(); await loadAvail(); renderStep2(true); } catch { /* tenta depois */ } }, 30000);
}

// ---------- Etapa 3 ----------
function reviewHtml() {
  const d = S.data;
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  return `
    <div class="slot-pick">
      <div><small>Data</small><b>${fmtDate(S.slot.date)}</b><small>${WD_LONG[ymdParts(S.slot.date).wd]}</small></div>
      <div><small>Horário</small><b>${hm(S.slot.start)}</b><small>até ${hm(S.slot.end)}</small></div>
      <div><small>Doca</small><b>${String(S.dock).padStart(2, '0')}</b><small><button class="btn-link" style="color:#fff" id="chg">trocar</button></small></div>
    </div>
    <div class="review"><h3>Motorista <button class="btn-link" data-edit>editar</button></h3><dl>${row('Nome', d.driver_name)}${row('Telefone', fmtPhone(d.driver_phone))}</dl></div>
    <div class="review"><h3>Empresa <button class="btn-link" data-edit>editar</button></h3><dl>${row('Transportadora', d.carrier)}${row('Fornecedor', d.supplier)}${row('CNPJ', fmtCnpj(d.cnpj))}${row('E-mail', d.email)}</dl></div>
    <div class="review"><h3>Veículo <button class="btn-link" data-edit>editar</button></h3><dl>${row('Placa', fmtPlate(d.plate.toUpperCase().replace(/[^A-Z0-9]/g, '')))}${row('Carreta', d.trailer_plate && fmtPlate(d.trailer_plate.toUpperCase().replace(/[^A-Z0-9]/g, '')))}</dl></div>
    <div class="review"><h3>Entrega <button class="btn-link" data-edit>editar</button></h3><dl>${row('Notas fiscais', d.invoices.split(/[,;\s]+/).filter(Boolean).join(', '))}${row('Volume', `${d.volume_qty} ${d.volume_unit}`)}${row('Observações', d.notes)}</dl></div>`;
}
function renderStep3() {
  if (!S.slot) { S.step = 2; return render(); }
  $('#body').innerHTML = `<div id="msg"></div><p class="muted small">Confira os dados. A vaga só é garantida depois que você confirmar.</p>${reviewHtml()}`;
  $('#foot').innerHTML = `<button class="btn" id="back3">← Horário</button><button class="btn btn-acc" id="confirm">Confirmar agendamento</button>`;
  $('#back3').onclick = () => { S.step = 2; render(); };
  $('#chg').onclick = () => { S.step = 2; render(); };
  $$('[data-edit]').forEach(b => b.onclick = () => { S.step = 1; render(); });
  $('#confirm').onclick = confirm;
  // Revalida a vaga periodicamente enquanto o usuário revisa.
  S.timer = setInterval(async () => {
    try {
      const a = await api('/api/public/availability?date=' + S.slot.date);
      const s = a.slots.find(x => x.start === S.slot.start);
      if (!s || !s.docks.some(d => d.number === S.dock)) lostSlot();
    } catch { /* */ }
  }, 20000);
}
function lostSlot(msg) {
  S.notice = msg || `A vaga de ${fmtDate(S.slot.date)} às ${S.slot.label} na ${dockLabel(S.dock)} acabou de ser preenchida. Seus dados foram mantidos — escolha outra vaga.`;
  S.date = S.slot.date; S.slot = null; S.dock = null;
  S.step = 2; render();
}

async function confirm() {
  if (S.sending) return;
  S.sending = true;
  const btn = $('#confirm'); btn.disabled = true; btn.textContent = 'Confirmando…';
  try {
    const r = await api('/api/public/bookings', { method: 'POST', body: { ...S.data, date: S.slot.date, start: S.slot.start, dock_number: S.dock } });
    clearDraft(); clearInterval(S.timer);
    renderReceipt(r.receipt);
  } catch (e) {
    if (e.code === 'DADOS_INVALIDOS') { S.step = 1; render(); showFieldErrors($('#f1'), e.fields); toast(e.message, 'err'); }
    else if (e.status === 409) lostSlot(e.code === 'VAGA_INDISPONIVEL' ? null : `${e.message} Seus dados foram mantidos — escolha outra vaga.`);
    else { $('#msg').innerHTML = `<div class="alert alert-err" role="alert">${esc(e.message)}</div>`; btn.disabled = false; btn.textContent = 'Confirmar agendamento'; }
  } finally { S.sending = false; }
}

// ---------- Comprovante ----------
function renderReceipt(r) {
  const url = `${location.origin}/c/${r.token}`;
  $('#steps').classList.add('hidden');
  $('#body').innerHTML = `
    <div class="success-h"><span class="ck" aria-hidden="true">✓</span><div><b style="font-size:18px">Agendamento confirmado</b><div class="small">Guarde o protocolo e apresente na portaria.</div></div></div>
    <div class="receipt" style="margin-top:14px">
      <small class="muted">PROTOCOLO</small><div class="proto mono">${esc(r.protocol)}</div>
      <div class="big"><div><small>Data</small><b>${fmtDate(r.date)}</b></div><div><small>Horário</small><b>${r.start}–${r.end}</b></div><div><small>Doca</small><b>${String(r.dock_number).padStart(2, '0')}</b></div></div>
      <dl><dt>Empresa</dt><dd>${esc(r.company)}</dd><dt>Placa</dt><dd>${fmtPlate(r.plate)}${r.trailer_plate ? ' · Carreta ' + fmtPlate(r.trailer_plate) : ''}</dd>
      <dt>Notas fiscais</dt><dd>${esc(r.invoices.join(', '))}</dd><dt>Volume</dt><dd>${fmtNum(r.volume_qty)} ${esc(r.volume_unit)}</dd></dl>
    </div>
    <div class="actions no-print">
      <button class="btn btn-pri btn-lg" id="dl">Baixar comprovante (imagem)</button>
      <button class="btn btn-lg" id="cp">Copiar comprovante</button>
      <button class="btn btn-lg" id="cl">Copiar link de consulta</button>
      <a class="btn btn-lg" href="${url}">Abrir consulta do agendamento</a>
      <p class="small muted">O link de consulta é privado: com ele você acompanha este agendamento pelo celular. Não compartilhe com terceiros.</p>
      <button class="btn-link" id="novo">Fazer outro agendamento</button>
    </div>`;
  $('#foot').innerHTML = '';
  $('#cp').onclick = async () => toast(await copyText(receiptText(r, S.cfg.cd_name, url)) ? 'Comprovante copiado.' : 'Não foi possível copiar.');
  $('#cl').onclick = async () => toast(await copyText(url) ? 'Link copiado.' : 'Não foi possível copiar.');
  $('#dl').onclick = async () => downloadBlob(await receiptPng(r, S.cfg.cd_name, url), `comprovante-${r.protocol}.png`);
  $('#novo').onclick = () => { S.data = {}; S.slot = null; S.dock = null; S.step = 1; $('#steps').classList.remove('hidden'); render(); };
}

init();
