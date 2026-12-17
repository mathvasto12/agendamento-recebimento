// Registro de discrepância: dados da NF (fornecedor, NF, volume, pedido, valor total) + itens divergentes
// (item recebido x item em NF, quantidade recebida x quantidade em NF).
const { db, getSettings } = require('./db');
const T = require('./time');
const { AppError } = require('./availability');

const clean = (v, max = 200) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

// Aceita "1.234,56", "1234,56", "1234.56" e números
function parseNumber(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Number(s);
}

// Classificação automática da linha
function kindOf(it) {
  const swapped = it.item_received.toLowerCase() !== it.item_invoice.toLowerCase();
  const diff = it.qty_received - it.qty_invoice;
  const kinds = [];
  if (swapped) kinds.push('Item divergente');
  if (diff < 0) kinds.push('Falta');
  if (diff > 0) kinds.push('Sobra');
  return kinds;
}

const STATUSES = ['Aberta', 'Em tratativa', 'Tratada'];
function requireName(v, msg) {
  const n = clean(v, 120);
  if (n.length < 3 || !/[A-Za-zÀ-ÿ]{2,}/.test(n)) throw new AppError(422, 'NOME_OBRIGATORIO', msg, { fields: { updated_by: msg } });
  return n;
}
function logHist(reportId, user, author, action, text, details) {
  db.prepare('INSERT INTO discrepancy_history (report_id, user_id, user_name, author, action, text, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(reportId, user ? user.id : null, user ? user.name : null, author || null, action, text || null, details ? JSON.stringify(details) : null, new Date().toISOString());
}

function validate(body, settings) {
  const errors = {};
  const out = {
    supplier: clean(body.supplier, 120), invoice: clean(body.invoice, 20).replace(/[^0-9A-Za-z\-\/]/g, ''),
    order_number: clean(body.order_number, 40), volume_unit: clean(body.volume_unit, 40),
    volume_qty: parseNumber(body.volume_qty), invoice_total: parseNumber(body.invoice_total),
    notes: clean(body.notes, 1000) || null, reported_by: clean(body.reported_by, 120),
  };
  if (!out.supplier) errors.supplier = 'Informe o fornecedor.';
  if (!out.invoice) errors.invoice = 'Informe o número da NF.';
  if (!out.order_number) errors.order_number = 'Informe o número do pedido.';
  if (!(out.volume_qty > 0) || out.volume_qty > 1e6) errors.volume_qty = 'Informe o volume (maior que zero).';
  if (!settings.volume_units.includes(out.volume_unit)) errors.volume_unit = 'Escolha a unidade do volume.';
  if (!(out.invoice_total > 0) || out.invoice_total > 1e11) errors.invoice_total = 'Informe o valor total da NF (ex.: 12.345,67).';
  out.invoice_total = Math.round(out.invoice_total * 100) / 100;
  if (out.reported_by.length < 3 || !/[A-Za-zÀ-ÿ]{2,}/.test(out.reported_by)) errors.reported_by = 'Preencha seu nome — é obrigatório para registrar a discrepância.';

  const raw = Array.isArray(body.items) ? body.items : [];
  const items = []; const itemErrors = [];
  raw.forEach((r, i) => {
    const it = { item_received: clean(r.item_received, 200), item_invoice: clean(r.item_invoice, 200), qty_received: parseNumber(r.qty_received), qty_invoice: parseNumber(r.qty_invoice) };
    const e = {};
    if (!it.item_received) e.item_received = 'Informe o item recebido.';
    if (!it.item_invoice) e.item_invoice = 'Informe o item da NF.';
    if (!(it.qty_received >= 0) || Number.isNaN(it.qty_received)) e.qty_received = 'Quantidade recebida inválida.';
    if (!(it.qty_invoice >= 0) || Number.isNaN(it.qty_invoice)) e.qty_invoice = 'Quantidade em NF inválida.';
    if (!Object.keys(e).length && !kindOf(it).length) e.item_received = 'Esta linha não tem divergência (mesmo item e mesma quantidade).';
    if (Object.keys(e).length) itemErrors[i] = e;
    items.push(it);
  });
  if (!items.length) errors.items = 'Inclua ao menos um item com discrepância.';
  if (Object.keys(errors).length || itemErrors.some(Boolean)) {
    throw new AppError(422, 'DADOS_INVALIDOS', 'Verifique os campos destacados.', { fields: errors, item_errors: itemErrors });
  }
  return { ...out, items };
}

function create(body, user) {
  const settings = getSettings();
  const d = validate(body, settings);
  let bookingId = null;
  if (body.booking_protocol) {
    const b = db.prepare('SELECT id FROM bookings WHERE protocol = ?').get(clean(body.booking_protocol, 40).toUpperCase());
    if (!b) throw new AppError(422, 'DADOS_INVALIDOS', 'Agendamento (protocolo) não encontrado.', { fields: { booking_protocol: 'Protocolo não encontrado.' } });
    bookingId = b.id;
  }
  const id = db.transaction(() => {
    const rid = db.prepare(`INSERT INTO discrepancy_reports (booking_id, supplier, invoice, order_number, volume_qty, volume_unit, invoice_total, notes, reported_by, user_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(bookingId, d.supplier, d.invoice, d.order_number, d.volume_qty, d.volume_unit, d.invoice_total, d.notes, d.reported_by, user ? user.id : null, new Date().toISOString()).lastInsertRowid;
    const ins = db.prepare('INSERT INTO discrepancy_items (report_id, item_received, item_invoice, qty_received, qty_invoice) VALUES (?, ?, ?, ?, ?)');
    for (const it of d.items) ins.run(rid, it.item_received, it.item_invoice, it.qty_received, it.qty_invoice);
    logHist(rid, user, d.reported_by, 'criacao', null, { itens: d.items.length });
    if (bookingId) {
      db.prepare('INSERT INTO history (booking_id, user_id, user_name, action, reason, details, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)')
        .run(bookingId, user ? user.id : null, user ? user.name : null, 'discrepancia', JSON.stringify({ nf: d.invoice, pedido: d.order_number, itens: d.items.length, registrado_por: d.reported_by }), new Date().toISOString());
    }
    return rid;
  }).immediate();
  return get(id);
}

function decorate(r) {
  const tz = getSettings().timezone;
  const items = db.prepare('SELECT * FROM discrepancy_items WHERE report_id = ? ORDER BY id').all(r.id).map(it => ({ ...it, diff: it.qty_received - it.qty_invoice, kinds: kindOf(it) }));
  const b = r.booking_id ? db.prepare('SELECT protocol, date FROM bookings WHERE id = ?').get(r.booking_id) : null;
  const history = db.prepare('SELECT * FROM discrepancy_history WHERE report_id = ? ORDER BY id DESC').all(r.id)
    .map(h => ({ ...h, details: h.details ? JSON.parse(h.details) : null, created_br: T.brDateTime(h.created_at, tz) }));
  return {
    ...r, items, history, updated_br: T.brDateTime(r.updated_at || r.created_at, tz), booking_protocol: b ? b.protocol : null, booking_date_br: b ? T.brDate(b.date) : null,
    created_br: T.brDateTime(r.created_at, tz), resolved_br: T.brDateTime(r.resolved_at, tz),
    count: {
      falta: items.filter(i => i.kinds.includes('Falta')).length,
      sobra: items.filter(i => i.kinds.includes('Sobra')).length,
      divergente: items.filter(i => i.kinds.includes('Item divergente')).length,
    },
  };
}

function get(id) {
  const r = db.prepare('SELECT * FROM discrepancy_reports WHERE id = ?').get(id);
  if (!r) throw new AppError(404, 'NAO_ENCONTRADO', 'Registro de discrepância não encontrado.');
  return decorate(r);
}

function list(q) {
  const tz = getSettings().timezone;
  const where = []; const p = {};
  // período pela data do registro, no fuso do CD
  if (q.date_from && T.isDate(q.date_from)) { where.push('created_at >= @from'); p.from = new Date(T.zonedToUtc(q.date_from, 0, tz)).toISOString(); }
  if (q.date_to && T.isDate(q.date_to)) { where.push('created_at < @to'); p.to = new Date(T.zonedToUtc(T.addDays(q.date_to, 1), 0, tz)).toISOString(); }
  if (q.supplier) { where.push('supplier LIKE @supplier'); p.supplier = `%${q.supplier.trim()}%`; }
  if (q.invoice) { where.push('invoice LIKE @invoice'); p.invoice = `%${q.invoice.trim()}%`; }
  if (q.order_number) { where.push('order_number LIKE @order'); p.order = `%${q.order_number.trim()}%`; }
  if (q.status) { where.push('status = @status'); p.status = q.status; }
  if (q.owner) { where.push('owner LIKE @owner'); p.owner = `%${q.owner.trim()}%`; }
  if (q.item) { where.push('id IN (SELECT report_id FROM discrepancy_items WHERE item_received LIKE @item OR item_invoice LIKE @item)'); p.item = `%${q.item.trim()}%`; }
  const rows = db.prepare(`SELECT * FROM discrepancy_reports ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 5000`).all(p).map(decorate);
  const summary = {
    reports: rows.length, open: rows.filter(r => r.status === 'Aberta').length, in_progress: rows.filter(r => r.status === 'Em tratativa').length,
    done: rows.filter(r => r.status === 'Tratada').length,
    invoice_total: Math.round(rows.reduce((a, r) => a + r.invoice_total, 0) * 100) / 100,
    items: rows.reduce((a, r) => a + r.items.length, 0),
    falta: rows.reduce((a, r) => a + r.count.falta, 0), sobra: rows.reduce((a, r) => a + r.count.sobra, 0),
    divergente: rows.reduce((a, r) => a + r.count.divergente, 0),
    suppliers: Object.entries(rows.reduce((m, r) => { m[r.supplier] = (m[r.supplier] || 0) + 1; return m; }, {}))
      .map(([supplier, count]) => ({ supplier, count })).sort((a, b) => b.count - a.count).slice(0, 10),
  };
  return { reports: rows, summary };
}

const FIELD_LABEL = { supplier: 'Fornecedor', invoice: 'NF', order_number: 'Pedido', volume_qty: 'Volume', volume_unit: 'Unidade', invoice_total: 'Valor total da NF', notes: 'Observações', booking: 'Agendamento' };
const itemText = (it) => `${it.item_received} / ${it.item_invoice}: ${it.qty_received} rec. × ${it.qty_invoice} NF`;

// Edição completa do registro (dados da NF + itens). Exige motivo e nome de quem alterou.
function update(id, body, user) {
  const settings = getSettings();
  const author = requireName(body.updated_by, 'Preencha seu nome para registrar a alteração.');
  const reason = clean(body.reason, 500);
  if (!reason) throw new AppError(422, 'MOTIVO', 'Informe o motivo da alteração.', { fields: { reason: 'Informe o motivo da alteração.' } });
  const d = validate({ ...body, reported_by: 'nome ok' }, settings);
  let bookingId;
  if (body.booking_protocol) {
    const b = db.prepare('SELECT id FROM bookings WHERE protocol = ?').get(clean(body.booking_protocol, 40).toUpperCase());
    if (!b) throw new AppError(422, 'DADOS_INVALIDOS', 'Agendamento (protocolo) não encontrado.', { fields: { booking_protocol: 'Protocolo não encontrado.' } });
    bookingId = b.id;
  } else bookingId = null;
  db.transaction(() => {
    const before = get(id);
    const changes = {};
    for (const k of ['supplier', 'invoice', 'order_number', 'volume_qty', 'volume_unit', 'invoice_total', 'notes']) {
      if ((before[k] ?? null) !== (d[k] ?? null)) changes[FIELD_LABEL[k]] = { de: before[k], para: d[k] };
    }
    if ((before.booking_id ?? null) !== bookingId) changes[FIELD_LABEL.booking] = { de: before.booking_protocol, para: body.booking_protocol ? clean(body.booking_protocol, 40).toUpperCase() : null };
    const oldItems = before.items.map(itemText), newItems = d.items.map(itemText);
    const removed = oldItems.filter(x => !newItems.includes(x)), added = newItems.filter(x => !oldItems.includes(x));
    if (removed.length || added.length) changes.Itens = { removidos: removed, incluidos: added };
    if (!Object.keys(changes).length) throw new AppError(422, 'SEM_MUDANCA', 'Nenhuma alteração para salvar.');
    db.prepare(`UPDATE discrepancy_reports SET booking_id = ?, supplier = ?, invoice = ?, order_number = ?, volume_qty = ?, volume_unit = ?, invoice_total = ?, notes = ?,
      updated_at = ?, updated_by = ? WHERE id = ?`).run(bookingId, d.supplier, d.invoice, d.order_number, d.volume_qty, d.volume_unit, d.invoice_total, d.notes, new Date().toISOString(), author, id);
    if (changes.Itens) {
      db.prepare('DELETE FROM discrepancy_items WHERE report_id = ?').run(id);
      const ins = db.prepare('INSERT INTO discrepancy_items (report_id, item_received, item_invoice, qty_received, qty_invoice) VALUES (?, ?, ?, ?, ?)');
      for (const it of d.items) ins.run(id, it.item_received, it.item_invoice, it.qty_received, it.qty_invoice);
    }
    logHist(id, user, author, 'edicao', reason, changes);
  }).immediate();
  return get(id);
}

// Situação (Aberta / Em tratativa / Tratada) + responsável. "Tratada" exige descrever a tratativa; reabrir exige motivo.
function setStatus(id, body, user) {
  const author = requireName(body.updated_by || (user && user.name), 'Preencha seu nome para atualizar a situação.');
  const status = body.status;
  if (!STATUSES.includes(status)) throw new AppError(422, 'STATUS_INVALIDO', 'Situação inválida.');
  const note = clean(body.note, 1000);
  const owner = body.owner === undefined ? undefined : (clean(body.owner, 120) || null);
  db.transaction(() => {
    const r = db.prepare('SELECT * FROM discrepancy_reports WHERE id = ?').get(id);
    if (!r) throw new AppError(404, 'NAO_ENCONTRADO', 'Registro de discrepância não encontrado.');
    const newOwner = owner === undefined ? r.owner : owner;
    if (r.status === status && (r.owner ?? null) === (newOwner ?? null)) throw new AppError(422, 'SEM_MUDANCA', 'Nenhuma alteração na situação ou no responsável.');
    if (status === 'Tratada' && !note) throw new AppError(422, 'MOTIVO', 'Descreva como a discrepância foi tratada.', { fields: { note: 'Descreva a tratativa.' } });
    if (r.status === 'Tratada' && status !== 'Tratada' && !note) throw new AppError(422, 'MOTIVO', 'Informe o motivo para reabrir.', { fields: { note: 'Informe o motivo para reabrir.' } });
    const ts = new Date().toISOString();
    const done = status === 'Tratada';
    db.prepare(`UPDATE discrepancy_reports SET status = ?, owner = ?, resolution = ?, resolved_by = ?, resolved_at = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
      .run(status, newOwner, done ? note : r.resolution, done ? author : (status === r.status ? r.resolved_by : null), done ? ts : (status === r.status ? r.resolved_at : null), ts, author, id);
    const det = {};
    if (r.status !== status) det.situacao = { de: r.status, para: status };
    if ((r.owner ?? null) !== (newOwner ?? null)) det.responsavel = { de: r.owner, para: newOwner };
    logHist(id, user, author, 'status', note, det);
  }).immediate();
  return get(id);
}
function resolve(id, body, user) { return setStatus(id, { status: 'Tratada', note: body.resolution, updated_by: body.resolved_by }, user); }

// Atualização de acompanhamento (texto livre)
function addUpdate(id, body, user) {
  const author = requireName(body.updated_by || (user && user.name), 'Preencha seu nome para registrar a atualização.');
  const text = clean(body.text, 2000);
  if (text.length < 3) throw new AppError(422, 'TEXTO', 'Escreva a atualização.', { fields: { text: 'Escreva a atualização.' } });
  if (!db.prepare('SELECT 1 FROM discrepancy_reports WHERE id = ?').get(id)) throw new AppError(404, 'NAO_ENCONTRADO', 'Registro de discrepância não encontrado.');
  db.transaction(() => {
    db.prepare('UPDATE discrepancy_reports SET updated_at = ?, updated_by = ? WHERE id = ?').run(new Date().toISOString(), author, id);
    logHist(id, user, author, 'atualizacao', text, null);
  }).immediate();
  return get(id);
}

function csv(rows) {
  const head = ['ID', 'Registrado em', 'Registrado por', 'Fornecedor', 'NF', 'Pedido', 'Volume', 'Unidade', 'Valor total da NF', 'Agendamento',
    'Item recebido', 'Item em NF', 'Qtd recebida', 'Qtd em NF', 'Diferença', 'Tipo', 'Observações', 'Situação', 'Responsável', 'Tratativa', 'Tratado por', 'Tratado em', 'Última atualização', 'Atualizado por'];
  const esc = (v) => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const n = (v) => String(v).replace('.', ',');
  const lines = [head.join(';')];
  for (const r of rows) for (const it of r.items) {
    lines.push([r.id, r.created_br, r.reported_by, r.supplier, r.invoice, r.order_number, n(r.volume_qty), r.volume_unit, r.invoice_total.toFixed(2).replace('.', ','),
      r.booking_protocol, it.item_received, it.item_invoice, n(it.qty_received), n(it.qty_invoice), n(it.diff), it.kinds.join(' + '), r.notes, r.status, r.owner,
      r.resolution, r.resolved_by, r.resolved_br, r.updated_br, r.updated_by || r.reported_by].map(esc).join(';'));
  }
  return '﻿' + lines.join('\r\n');
}

module.exports = { create, get, list, update, setStatus, addUpdate, resolve, csv, parseNumber, kindOf, STATUSES };
