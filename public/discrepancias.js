// Painel: aba "Registro de discrepância".
const DISC = { from: null, to: null, supplier: '', invoice: '', order_number: '', item: '', owner: '', status: '' };
const DSTATUS = ['Aberta', 'Em tratativa', 'Tratada'];
function dBadge(st) { return `<span class="badge ${st === 'Tratada' ? 'st-concl' : st === 'Em tratativa' ? 'st-agendado' : 'st-chegou'}">${esc(st)}</span>`; }
function brl(v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function numBR(v) { const s = String(v ?? '').trim().replace(/^R\$\s*/i, '').replace(/\s/g, ''); if (!s) return NaN; return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); }
function kindBadges(kinds) {
  const cls = { 'Falta': 'st-noshow', 'Sobra': 'st-chegou', 'Item divergente': 'st-receb' };
  return kinds.map(k => `<span class="badge ${cls[k]}">${k}</span>`).join(' ');
}

async function discTab() {
  DISC.to = DISC.to || P.today; DISC.from = DISC.from || addDays(P.today, -30);
  const f = DISC;
  $('#main').innerHTML = `
    <div class="toolbar">
      <h1 style="font-size:20px;margin:0 12px 0 0">Registro de discrepância</h1>
      <span class="grow"></span>
      ${P.perms.exportar ? '<button class="btn" id="dcsv">Exportar CSV</button>' : ''}
      <button class="btn btn-pri" id="dnew">+ Registrar discrepância</button>
    </div>
    <div class="kpis" id="dkpis"></div>
    <div class="filters card" style="padding:10px">
      <label>De<input type="date" id="df_from" value="${f.from}"></label>
      <label>Até<input type="date" id="df_to" value="${f.to}"></label>
      <label>Fornecedor<input id="df_supplier" value="${esc(f.supplier)}"></label>
      <label>NF<input id="df_invoice" value="${esc(f.invoice)}"></label>
      <label>Pedido<input id="df_order_number" value="${esc(f.order_number)}"></label>
      <label>Item<input id="df_item" value="${esc(f.item)}" placeholder="recebido ou da NF"></label>
      <label>Responsável<input id="df_owner" value="${esc(f.owner)}"></label>
      <label>Situação<select id="df_status"><option value="">Todas</option>${DSTATUS.map(x => `<option ${f.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    </div>
    <div id="dlist"><div class="empty">Carregando…</div></div>`;
  for (const k of ['from', 'to', 'supplier', 'invoice', 'order_number', 'item', 'owner', 'status']) {
    const el = $('#df_' + k);
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input', debounce(() => { DISC[k] = el.value.trim(); discList(); }, 300));
  }
  $('#dnew').onclick = () => discForm();
  if ($('#dcsv')) $('#dcsv').onclick = () => downloadUrl('/api/discrepancies.csv?' + qs(discQuery()));
  discList();
}
function discQuery() { const { from, to, ...rest } = DISC; return { date_from: from, date_to: to, ...rest }; }

async function discList() {
  let r;
  try { r = await api('/api/discrepancies?' + qs(discQuery())); } catch (e) { if ($('#dlist')) $('#dlist').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; return; }
  if (!$('#dlist')) return;
  const s = r.summary;
  const k = (l, v, sub) => `<div class="kpi"><small>${l}</small><b>${v}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  $('#dkpis').innerHTML = k('Registros', s.reports, `${s.open} abertos · ${s.in_progress} em tratativa · ${s.done} tratados`) + k('Valor total das NFs', `<span style="font-size:20px">${brl(s.invoice_total)}</span>`, 'notas com discrepância')
    + k('Itens divergentes', s.items) + k('Falta', s.falta, 'itens') + k('Sobra', s.sobra, 'itens') + k('Item trocado', s.divergente, 'recebido ≠ NF')
    + `<div class="kpi wide"><small>Fornecedores com mais registros</small><div class="small" style="margin-top:4px">${s.suppliers.length ? s.suppliers.slice(0, 5).map(x => `${esc(x.supplier)} <b>(${x.count})</b>`).join(' · ') : '—'}</div></div>`;
  if (!r.reports.length) { $('#dlist').innerHTML = '<div class="card empty">Nenhum registro de discrepância com esses filtros.</div>'; return; }
  $('#dlist').innerHTML = `<div class="gridwrap" style="max-height:none"><table class="list"><thead><tr>
    <th>Registrado em</th><th>Fornecedor</th><th>NF</th><th>Pedido</th><th class="num">Volume</th><th class="num">Valor da NF</th><th>Itens</th><th>Registrado por</th><th>Responsável</th><th>Situação</th><th>Última atualização</th></tr></thead><tbody>
    ${r.reports.map(d => `<tr data-did="${d.id}"><td>${esc(d.created_br)}</td><td>${esc(d.supplier)}</td><td class="mono">${esc(d.invoice)}</td><td class="mono">${esc(d.order_number)}</td>
      <td class="num">${fmtNum(d.volume_qty)} ${esc(d.volume_unit)}</td><td class="num">${brl(d.invoice_total)}</td>
      <td>${d.items.length} · ${[d.count.falta ? d.count.falta + ' falta' : '', d.count.sobra ? d.count.sobra + ' sobra' : '', d.count.divergente ? d.count.divergente + ' trocado' : ''].filter(Boolean).join(', ')}</td>
      <td>${esc(d.reported_by)}</td><td>${esc(d.owner || '—')}</td><td>${dBadge(d.status)}</td><td class="small">${esc(d.updated_br)}${d.updated_by ? `<br><span class="muted">${esc(d.updated_by)}</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  $$('#dlist tr[data-did]').forEach(tr => tr.onclick = () => discDetail(+tr.dataset.did));
}

function itemRowHtml(i, v = {}) {
  return `<div class="ditem" data-i="${i}">
    <label class="fld"><span>Item recebido</span><input class="inp" name="item_received" value="${esc(v.item_received)}" placeholder="Código / descrição"></label>
    <label class="fld"><span>Item em NF</span><input class="inp" name="item_invoice" value="${esc(v.item_invoice)}" placeholder="Código / descrição"></label>
    <label class="fld"><span>Qtd recebida</span><input class="inp" name="qty_received" inputmode="decimal" value="${esc(v.qty_received)}"></label>
    <label class="fld"><span>Qtd em NF</span><input class="inp" name="qty_invoice" inputmode="decimal" value="${esc(v.qty_invoice)}"></label>
    <div class="dkind" aria-live="polite"></div>
    <button type="button" class="x" data-rmitem aria-label="Remover item">×</button>
  </div>`;
}

function discForm(existing) {
  const units = P.settings.volume_units;
  const ed = !!existing;
  const ov = openLayer(`<div class="dh"><h2>${ed ? `Editar discrepância · NF ${esc(existing.invoice)}` : 'Registrar discrepância'}</h2><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db"><div id="dfm"></div>
      <fieldset class="fs"><legend>Dados da nota fiscal</legend>
        <div class="row2"><label class="fld"><span>Agendamento <span class="opt">(protocolo, opcional — preenche os dados)</span></span><div class="nowrow"><input class="inp upper" name="booking_protocol" placeholder="AR261124-XXXXX"><button type="button" class="btn btn-sm" id="dlook">Buscar</button></div></label>
          <label class="fld"><span>Fornecedor</span><input class="inp" name="supplier"></label></div>
        <div class="row2"><label class="fld"><span>NF</span><input class="inp" name="invoice" inputmode="numeric"></label>
          <label class="fld"><span>Pedido</span><input class="inp" name="order_number"></label></div>
        <div class="row2"><div class="row2" style="gap:8px"><label class="fld"><span>Volume</span><input class="inp" name="volume_qty" inputmode="decimal"></label>
            <label class="fld"><span>Unidade</span><select class="inp" name="volume_unit"><option value="">Escolha…</option>${units.map(u => `<option>${esc(u)}</option>`).join('')}</select></label></div>
          <label class="fld"><span>Valor total da NF (R$)</span><input class="inp" name="invoice_total" inputmode="decimal" placeholder="Ex.: 12.345,67"></label></div>
      </fieldset>
      <fieldset class="fs"><legend>Discrepância — itens</legend>
        <p class="hint">Uma linha por item divergente. O tipo (falta, sobra ou item trocado) é calculado automaticamente.</p>
        <div id="ditems"></div><small class="err-msg hidden" id="ditems_err"></small>
        <button type="button" class="btn btn-sm" id="dadd">+ Adicionar item</button>
      </fieldset>
      <label class="fld"><span>Observações <span class="opt">(opcional)</span></span><textarea class="inp" name="notes" rows="2"></textarea></label>
      ${ed ? `<div class="row2"><label class="fld"><span>Motivo da alteração</span><input class="inp" name="reason" placeholder="Ex.: quantidade recontada; NF corrigida pelo fornecedor"></label>
        <label class="fld"><span>Seu nome</span><input class="inp" name="updated_by" autocomplete="name" value="${esc(P.me.name)}"></label></div>`
      : `<label class="fld"><span>Seu nome (colaborador responsável)</span><input class="inp" name="reported_by" autocomplete="name" placeholder="Nome e sobrenome"></label>`}
    </div>
    <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn btn-pri" id="dok">${ed ? 'Salvar alterações' : 'Registrar discrepância'}</button></div>`);
  ov.querySelector('.modal').style.width = 'min(980px,100%)';
  const box = ov.querySelector('#ditems'); let n = 0;
  const refreshKinds = () => box.querySelectorAll('.ditem').forEach(row => {
    const g = (k) => row.querySelector(`[name=${k}]`).value.trim();
    const a = g('item_received'), b = g('item_invoice'), qr = numBR(g('qty_received')), qn = numBR(g('qty_invoice'));
    const kinds = [];
    if (a && b && a.toLowerCase() !== b.toLowerCase()) kinds.push('Item divergente');
    if (!Number.isNaN(qr) && !Number.isNaN(qn)) { if (qr < qn) kinds.push('Falta'); if (qr > qn) kinds.push('Sobra'); }
    const diff = !Number.isNaN(qr) && !Number.isNaN(qn) ? qr - qn : null;
    row.querySelector('.dkind').innerHTML = (diff != null ? `<span class="small muted">Dif.: <b>${diff > 0 ? '+' : ''}${fmtNum(diff)}</b></span> ` : '') + kindBadges(kinds);
  });
  const addRow = (v) => {
    box.insertAdjacentHTML('beforeend', itemRowHtml(n++, v));
    const row = box.lastElementChild;
    row.querySelector('[data-rmitem]').onclick = () => { if (box.children.length > 1) row.remove(); };
    row.addEventListener('input', refreshKinds);
  };
  if (ed) existing.items.forEach(it => addRow({ ...it, qty_received: String(it.qty_received).replace('.', ','), qty_invoice: String(it.qty_invoice).replace('.', ',') }));
  else addRow();
  ov.querySelector('#dadd').onclick = () => { addRow(); box.lastElementChild.querySelector('input').focus(); };
  const F = (k) => ov.querySelector(`[name=${k}]`);
  if (ed) {
    F('booking_protocol').value = existing.booking_protocol || ''; F('supplier').value = existing.supplier; F('invoice').value = existing.invoice;
    F('order_number').value = existing.order_number; F('volume_qty').value = String(existing.volume_qty).replace('.', ','); F('volume_unit').value = existing.volume_unit;
    F('invoice_total').value = existing.invoice_total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); F('notes').value = existing.notes || '';
    refreshKinds();
  }
  F('booking_protocol').addEventListener('input', () => { F('booking_protocol').value = F('booking_protocol').value.toUpperCase(); });
  ov.querySelector('#dlook').onclick = async () => {
    const p = F('booking_protocol').value.trim().toUpperCase(); if (!p) return;
    try {
      const { bookings } = await api('/api/bookings?protocol=' + encodeURIComponent(p));
      const b = bookings.find(x => x.protocol === p);
      if (!b) return showFieldErrors(ov.querySelector('.db'), { booking_protocol: 'Protocolo não encontrado.' });
      showFieldErrors(ov.querySelector('.db'), {});
      F('supplier').value = b.supplier || b.carrier || ''; F('invoice').value = b.invoices[0] || '';
      F('volume_qty').value = String(b.volume_qty).replace('.', ','); F('volume_unit').value = b.volume_unit;
      toast(b.invoices.length > 1 ? `Dados preenchidos. A entrega tem ${b.invoices.length} NFs — confira o número.` : 'Dados do agendamento preenchidos.');
    } catch (e) { toast(e.message, 'err'); }
  };
  ov.querySelector('#dok').onclick = async () => {
    const body = {}; for (const k of ['booking_protocol', 'supplier', 'invoice', 'order_number', 'volume_qty', 'volume_unit', 'invoice_total', 'notes', ...(ed ? ['reason', 'updated_by'] : ['reported_by'])]) body[k] = F(k).value.trim();
    body.items = [...box.querySelectorAll('.ditem')].map(row => Object.fromEntries(['item_received', 'item_invoice', 'qty_received', 'qty_invoice'].map(k => [k, row.querySelector(`[name=${k}]`).value.trim()])));
    // validação no navegador (o servidor valida de novo)
    const e = {};
    if (!body.supplier) e.supplier = 'Informe o fornecedor.';
    if (!body.invoice) e.invoice = 'Informe a NF.';
    if (!body.order_number) e.order_number = 'Informe o pedido.';
    if (!(numBR(body.volume_qty) > 0)) e.volume_qty = 'Informe o volume.';
    if (!body.volume_unit) e.volume_unit = 'Escolha a unidade.';
    if (!(numBR(body.invoice_total) > 0)) e.invoice_total = 'Informe o valor total da NF.';
    if (!ed && body.reported_by.length < 3) e.reported_by = 'Preencha seu nome — é obrigatório.';
    if (ed && body.updated_by.length < 3) e.updated_by = 'Preencha seu nome.';
    if (ed && !body.reason) e.reason = 'Informe o motivo da alteração.';
    const headOk = showFieldErrors(ov.querySelector('.db'), e);
    markItemErrors(box, body.items.map(it => {
      const ie = {};
      if (!it.item_received) ie.item_received = 'Obrigatório.';
      if (!it.item_invoice) ie.item_invoice = 'Obrigatório.';
      if (!(numBR(it.qty_received) >= 0)) ie.qty_received = 'Inválida.';
      if (!(numBR(it.qty_invoice) >= 0)) ie.qty_invoice = 'Inválida.';
      return Object.keys(ie).length ? ie : null;
    }));
    if (!headOk || box.querySelector('.has-err')) return;
    const btn = ov.querySelector('#dok'); btn.disabled = true;
    try {
      const r = await api(ed ? '/api/discrepancies/' + existing.id : '/api/discrepancies', { method: ed ? 'PUT' : 'POST', body });
      closeLayer(ov); toast(ed ? 'Alterações salvas.' : 'Discrepância registrada.'); discList();
      if (ed && existing._ov) discDetail(r.report.id, existing._ov); else discDetail(r.report.id);
    } catch (er) {
      btn.disabled = false;
      showFieldErrors(ov.querySelector('.db'), er.fields || {});
      markItemErrors(box, er.item_errors || []);
      if (er.fields && er.fields.items) { const el = ov.querySelector('#ditems_err'); el.textContent = er.fields.items; el.classList.remove('hidden'); }
      ov.querySelector('#dfm').innerHTML = `<div class="alert alert-err" role="alert">${esc(er.message)}</div>`;
      if (!ov.querySelector('.db .has-err')) ov.querySelector('#dfm').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };
}
function markItemErrors(box, list) {
  box.querySelectorAll('.ditem .err-msg').forEach(x => x.remove());
  box.querySelectorAll('.ditem .has-err').forEach(x => x.classList.remove('has-err'));
  [...box.querySelectorAll('.ditem')].forEach((row, i) => {
    const e = list[i]; if (!e) return;
    for (const [k, m] of Object.entries(e)) {
      const lab = row.querySelector(`[name=${k}]`).closest('.fld'); lab.classList.add('has-err');
      const s = document.createElement('small'); s.className = 'err-msg'; s.textContent = m; lab.appendChild(s);
    }
  });
}

const DH_LABEL = { criacao: 'Registro criado', edicao: 'Registro editado', status: 'Situação atualizada', atualizacao: 'Atualização' };
function dHistDetails(h) {
  const d = h.details; if (!d) return '';
  const fmt = (v) => v == null || v === '' ? '—' : typeof v === 'number' ? fmtNum(v) : esc(v);
  if (h.action === 'edicao') return Object.entries(d).map(([k, v]) => k === 'Itens'
    ? `Itens: ${v.removidos.length ? 'removido(s) ' + v.removidos.map(esc).join('; ') : ''}${v.removidos.length && v.incluidos.length ? ' · ' : ''}${v.incluidos.length ? 'incluído(s) ' + v.incluidos.map(esc).join('; ') : ''}`
    : `${esc(k)}: “${fmt(v.de)}” → “${fmt(v.para)}”`).join('<br>');
  if (h.action === 'status') return [d.situacao ? `Situação: ${esc(d.situacao.de)} → <b>${esc(d.situacao.para)}</b>` : '', d.responsavel ? `Responsável: ${fmt(d.responsavel.de)} → <b>${fmt(d.responsavel.para)}</b>` : ''].filter(Boolean).join(' · ');
  if (h.action === 'criacao') return `${d.itens} item(ns)`;
  return '';
}

async function discDetail(id, existingOv) {
  let r; try { r = (await api('/api/discrepancies/' + id)).report; } catch (e) { return toast(e.message, 'err'); }
  const html = `<div class="dh"><div><div class="small muted">Registro nº ${r.id} · criado em ${esc(r.created_br)} por ${esc(r.reported_by)}</div><h2>Discrepância · NF ${esc(r.invoice)}</h2>
      ${dBadge(r.status)} ${r.owner ? `<span class="small">Responsável: <b>${esc(r.owner)}</b></span>` : '<span class="small muted">Sem responsável</span>'}</div><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db">
      <div class="dgrid">
        <div>
          <dl class="kv"><dt>Fornecedor</dt><dd>${esc(r.supplier)}</dd><dt>NF</dt><dd class="mono">${esc(r.invoice)}</dd><dt>Pedido</dt><dd class="mono">${esc(r.order_number)}</dd>
            <dt>Volume</dt><dd>${fmtNum(r.volume_qty)} ${esc(r.volume_unit)}</dd><dt>Valor total da NF</dt><dd>${brl(r.invoice_total)}</dd>
            ${r.booking_protocol ? `<dt>Agendamento</dt><dd><button class="btn-link mono" id="dbk">${esc(r.booking_protocol)}</button> · ${esc(r.booking_date_br)}</dd>` : ''}
            ${r.notes ? `<dt>Observações</dt><dd>${esc(r.notes)}</dd>` : ''}
            ${r.status === 'Tratada' && r.resolution ? `<dt>Tratativa</dt><dd>${esc(r.resolution)}<br><span class="small muted">${esc(r.resolved_by)} em ${esc(r.resolved_br)}</span></dd>` : ''}</dl>
          <div class="sec" style="margin-top:16px"><h3>Itens com discrepância</h3><div style="overflow:auto"><table class="list"><thead><tr><th>Item recebido</th><th>Item em NF</th><th class="num">Qtd recebida</th><th class="num">Qtd em NF</th><th class="num">Diferença</th><th>Tipo</th></tr></thead><tbody>
            ${r.items.map(it => `<tr><td>${esc(it.item_received)}</td><td>${esc(it.item_invoice)}</td><td class="num">${fmtNum(it.qty_received)}</td><td class="num">${fmtNum(it.qty_invoice)}</td><td class="num"><b>${it.diff > 0 ? '+' : ''}${fmtNum(it.diff)}</b></td><td>${kindBadges(it.kinds)}</td></tr>`).join('')}
          </tbody></table></div></div>
        </div>
        <div>
          <div class="card upd"><h3>Atualizar situação</h3><div id="dsm"></div>
            <div class="row2"><label class="fld"><span>Situação</span><select class="inp" name="status">${DSTATUS.map(x => `<option ${r.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
              <label class="fld"><span>Responsável</span><input class="inp" name="owner" value="${esc(r.owner || '')}" placeholder="Quem está tratando"></label></div>
            <label class="fld"><span id="dnote_l">Nota <span class="opt">(opcional)</span></span><textarea class="inp" rows="2" name="note"></textarea></label>
            <label class="fld"><span>Seu nome</span><input class="inp" name="s_by" value="${esc(P.me.name)}"></label>
            <button class="btn btn-pri" id="dst">Salvar situação</button></div>
          <div class="card upd"><h3>Adicionar atualização</h3><div id="dum"></div>
            <label class="fld"><span>Atualização</span><textarea class="inp" rows="3" name="u_text" placeholder="Ex.: fornecedor contatado; aguardando NF de devolução."></textarea></label>
            <label class="fld"><span>Seu nome</span><input class="inp" name="u_by" value="${esc(P.me.name)}"></label>
            <button class="btn" id="dup">Adicionar atualização</button></div>
        </div>
      </div>
      <div class="sec" style="margin-top:8px"><h3>Histórico de atualizações</h3><ul class="hist">${r.history.map(h => `<li><b>${DH_LABEL[h.action] || esc(h.action)}</b> · ${esc(h.author || h.user_name || '')}${h.user_name && h.author && h.user_name !== h.author ? ` <span class="small muted">(login: ${esc(h.user_name)})</span>` : ''} <span class="when">${esc(h.created_br)}</span>
        ${h.text ? `<div>${h.action === 'edicao' ? 'Motivo: ' : ''}${esc(h.text)}</div>` : ''}<div class="muted">${dHistDetails(h)}</div></li>`).join('')}</ul></div>
    </div>
    <div class="df">${P.perms.editar ? '<button class="btn" id="ded">Editar registro</button>' : ''}<button class="btn btn-pri" data-close>Fechar</button></div>`;
  const ov = existingOv || openLayer('');
  ov.querySelector('.modal').innerHTML = html;
  ov.querySelector('.modal').style.width = 'min(1100px,100%)';
  ov.querySelectorAll('[data-close]').forEach(x => x.onclick = () => closeLayer(ov));
  const Q = (sel) => ov.querySelector(sel);
  const reload = () => { discDetail(id, ov); if ($('#dlist')) discList(); };
  const noteLabel = () => {
    const st = Q('[name=status]').value;
    Q('#dnote_l').innerHTML = st === 'Tratada' && r.status !== 'Tratada' ? 'Como foi tratada' : r.status === 'Tratada' && st !== 'Tratada' ? 'Motivo para reabrir' : 'Nota <span class="opt">(opcional)</span>';
  };
  Q('[name=status]').onchange = noteLabel;
  const bk = Q('#dbk');
  if (bk) bk.onclick = async () => { const b = (await api('/api/bookings?protocol=' + r.booking_protocol)).bookings.find(x => x.protocol === r.booking_protocol); if (b) openBooking(b.id); };
  Q('#dst').onclick = async () => {
    try {
      await api(`/api/discrepancies/${id}/status`, { method: 'POST', body: { status: Q('[name=status]').value, owner: Q('[name=owner]').value, note: Q('[name=note]').value, updated_by: Q('[name=s_by]').value } });
      toast('Situação atualizada.'); reload();
    } catch (e) { Q('#dsm').innerHTML = `<div class="alert alert-err small">${esc(e.message)}</div>`; }
  };
  Q('#dup').onclick = async () => {
    try { await api(`/api/discrepancies/${id}/updates`, { method: 'POST', body: { text: Q('[name=u_text]').value, updated_by: Q('[name=u_by]').value } }); toast('Atualização registrada.'); reload(); }
    catch (e) { Q('#dum').innerHTML = `<div class="alert alert-err small">${esc(e.message)}</div>`; }
  };
  const edb = Q('#ded');
  if (edb) edb.onclick = () => discForm({ ...r, _ov: ov });
  return ov;
}
