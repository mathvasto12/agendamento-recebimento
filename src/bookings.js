// Operações de agendamento: criar, editar, reagendar/trocar doca, cancelar, andamento.
const crypto = require('crypto');
const { db, getSettings } = require('./db');
const A = require('./availability');
const T = require('./time');
const { AppError } = A;

const STATUS = ['Agendado', 'Chegou ao CD', 'Em recebimento', 'Concluído', 'Cancelado', 'Não compareceu'];
const ACTIVE = ['Agendado', 'Chegou ao CD', 'Em recebimento'];
const TRANSITIONS = {
  'Agendado': ['Chegou ao CD', 'Em recebimento', 'Não compareceu'],
  'Chegou ao CD': ['Em recebimento', 'Agendado'],
  'Em recebimento': ['Concluído', 'Chegou ao CD'],
  'Concluído': ['Em recebimento'],
  'Não compareceu': [],
  'Cancelado': [],
};

const nowIso = () => new Date().toISOString();

// ---------- validação de dados ----------
function onlyDigits(s) { return String(s || '').replace(/\D/g, ''); }

function validCnpj(c) {
  c = onlyDigits(c);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (len) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((a, wi, i) => a + wi * +c[i], 0);
    const r = s % 11; return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === +c[12] && calc(13) === +c[13];
}

function normPlate(p) { return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
const PLATE_RE = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/; // padrão antigo e Mercosul

function parseInvoices(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/);
  return [...new Set(arr.map(x => String(x).trim().replace(/[^0-9A-Za-z\-\/]/g, '')).filter(Boolean))];
}

function clean(s, max = 120) { const t = String(s ?? '').trim().replace(/\s+/g, ' '); return t ? t.slice(0, max) : null; }

function validatePayload(body, settings, { partial = false } = {}) {
  const errors = {};
  const out = {};
  const F = settings.fields || {};
  const has = (k) => !partial || Object.prototype.hasOwnProperty.call(body, k);

  if (has('driver_name')) {
    const v = clean(body.driver_name);
    if (!v || v.split(' ').length < 2) errors.driver_name = 'Informe o nome completo do motorista.';
    out.driver_name = v;
  }
  if (has('driver_phone')) {
    const v = onlyDigits(body.driver_phone);
    if (v.length < 10 || v.length > 11) errors.driver_phone = 'Telefone/WhatsApp deve ter DDD + número (10 ou 11 dígitos).';
    out.driver_phone = v;
  }
  if (has('carrier') || has('supplier')) {
    out.carrier = clean(body.carrier);
    out.supplier = clean(body.supplier);
    if (!out.carrier && !out.supplier) errors.carrier = 'Informe a transportadora ou o fornecedor.';
  }
  const optField = (key, mode, validate, normalize, msg) => {
    if (!has(key)) return;
    const raw = clean(body[key], 500);
    if (mode === 'oculto') { out[key] = null; return; }
    if (!raw) { if (mode === 'obrigatorio') errors[key] = msg.required; out[key] = null; return; }
    const v = normalize ? normalize(raw) : raw;
    if (validate && !validate(v)) errors[key] = msg.invalid;
    out[key] = v;
  };
  optField('cnpj', F.cnpj || 'opcional', validCnpj, onlyDigits, { required: 'Informe o CNPJ.', invalid: 'CNPJ inválido.' });
  optField('email', F.email || 'opcional', v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), v => v.toLowerCase(), { required: 'Informe o e-mail de contato.', invalid: 'E-mail inválido.' });
  if (has('plate')) {
    const v = normPlate(body.plate);
    if (!PLATE_RE.test(v)) errors.plate = 'Placa inválida (ex.: ABC1D23 ou ABC1234).';
    out.plate = v;
  }
  optField('trailer_plate', F.trailer_plate || 'opcional', v => PLATE_RE.test(v), normPlate, { required: 'Informe a placa da carreta.', invalid: 'Placa da carreta inválida.' });
  if (has('invoices')) {
    const inv = parseInvoices(body.invoices);
    if (!inv.length) errors.invoices = 'Informe ao menos um número de nota fiscal.';
    else if (inv.some(x => x.length > 20)) errors.invoices = 'Número de nota fiscal muito longo.';
    else if (inv.length > 50) errors.invoices = 'Máximo de 50 notas fiscais por agendamento.';
    out.invoices = inv;
  }
  if (has('volume_qty')) {
    const q = Number(String(body.volume_qty).replace(',', '.'));
    if (!(q > 0) || q > 100000) errors.volume_qty = 'Informe a quantidade (maior que zero).';
    out.volume_qty = q;
  }
  if (has('volume_unit')) {
    if (!settings.volume_units.includes(body.volume_unit)) errors.volume_unit = 'Escolha a unidade de volume.';
    out.volume_unit = body.volume_unit;
  }
  optField('notes', F.notes || 'opcional', null, null, { required: 'Preencha as observações.' });
  if (Object.keys(errors).length) throw new AppError(422, 'DADOS_INVALIDOS', 'Verifique os campos destacados.', { fields: errors });
  return out;
}

// ---------- leitura ----------
function genProtocol() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const d = T.nowLocal(getSettings().timezone).date.replace(/-/g, '').slice(2);
  let r = '';
  for (const b of crypto.randomBytes(5)) r += abc[b % abc.length];
  return `AR${d}-${r}`;
}

function getBooking(id) {
  const b = db.prepare(`SELECT b.*, d.number AS dock_number, d.name AS dock_name FROM bookings b JOIN docks d ON d.id = b.dock_id WHERE b.id = ?`).get(id);
  if (!b) throw new AppError(404, 'NAO_ENCONTRADO', 'Agendamento não encontrado.');
  return decorate(b);
}

function decorate(b, settings = getSettings()) {
  const tz = settings.timezone;
  const sched = T.zonedToUtc(b.date, b.start_min, tz);
  const diff = (a, c) => (a && c ? Math.round((Date.parse(c) - Date.parse(a)) / 60000) : null);
  return {
    ...b,
    invoices: JSON.parse(b.invoices),
    start: T.hm(b.start_min), end: T.hm(b.end_min),
    date_br: T.brDate(b.date),
    company: [b.carrier, b.supplier].filter(Boolean).join(' / '),
    delay_min: b.arrived_at ? Math.round((Date.parse(b.arrived_at) - sched) / 60000) : null,
    wait_min: diff(b.arrived_at, b.receiving_start_at),
    receiving_min: diff(b.receiving_start_at, b.receiving_end_at),
    arrived_br: T.brDateTime(b.arrived_at, tz),
    receiving_start_br: T.brDateTime(b.receiving_start_at, tz),
    receiving_end_br: T.brDateTime(b.receiving_end_at, tz),
    arrived_local: localInput(b.arrived_at, tz), receiving_start_local: localInput(b.receiving_start_at, tz), receiving_end_local: localInput(b.receiving_end_at, tz),
  };
}

function localInput(iso, tz) {
  if (!iso) return '';
  const p = T.partsInTz(Date.parse(iso), tz);
  const z = (n) => String(n).padStart(2, '0');
  return `${p.y}-${z(p.mo)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}`;
}

function receipt(b) {
  return {
    protocol: b.protocol, status: b.status, date: b.date, date_br: b.date_br, start: b.start, end: b.end,
    dock_number: b.dock_number, dock_name: b.dock_name, carrier: b.carrier, supplier: b.supplier,
    company: b.company, plate: b.plate, trailer_plate: b.trailer_plate, invoices: b.invoices,
    volume_qty: b.volume_qty, volume_unit: b.volume_unit, driver_name: b.driver_name, token: b.token,
  };
}

function history(bookingId) {
  return db.prepare('SELECT * FROM history WHERE booking_id = ? ORDER BY id').all(bookingId)
    .map(h => ({ ...h, details: h.details ? JSON.parse(h.details) : null, created_br: T.brDateTime(h.created_at, getSettings().timezone) }));
}

function log(bookingId, user, action, reason, details) {
  db.prepare('INSERT INTO history (booking_id, user_id, user_name, action, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(bookingId, user ? user.id : null, user ? user.name : 'Agendamento público', action, reason || null, details ? JSON.stringify(details) : null, nowIso());
}

function dockByNumber(n) {
  return db.prepare('SELECT * FROM docks WHERE number = ?').get(Number(n));
}

// ---------- escrita ----------
function createBooking(body, user = null) {
  const settings = getSettings();
  const data = validatePayload(body, settings);
  const date = String(body.date || '');
  const start = typeof body.start === 'number' ? body.start : T.parseHm(body.start);
  if (start == null) throw new AppError(400, 'HORARIO_INVALIDO', 'Escolha um horário.');
  const end = start + settings.slot_minutes;
  const dock = dockByNumber(body.dock_number);

  const tx = db.transaction(() => {
    A.validateWindow(dock, date, start, end, settings); // validação no servidor, dentro da transação
    const ts = nowIso();
    let id;
    for (let attempt = 0; ; attempt++) {
      try {
        id = db.prepare(`INSERT INTO bookings (protocol, token, status, dock_id, date, start_min, end_min, driver_name, driver_phone,
          carrier, supplier, cnpj, email, plate, trailer_plate, invoices, volume_qty, volume_unit, notes, source, created_by, created_at, updated_at)
          VALUES (?, ?, 'Agendado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          genProtocol(), crypto.randomBytes(18).toString('base64url'), dock.id, date, start, end,
          data.driver_name, data.driver_phone, data.carrier, data.supplier, data.cnpj ?? null, data.email ?? null,
          data.plate, data.trailer_plate ?? null, JSON.stringify(data.invoices), data.volume_qty, data.volume_unit, data.notes ?? null,
          user ? 'manual' : 'publico', user ? user.id : null, ts, ts).lastInsertRowid;
        break;
      } catch (e) {
        if (attempt < 3 && /bookings\.(protocol|token)/.test(e.message)) continue;
        throw e;
      }
    }
    A.occupy(id, dock.id, date, start, end); // trava do banco contra sobreposição
    log(id, user, 'criacao', null, { data: T.brDate(date), horario: `${T.hm(start)}–${T.hm(end)}`, doca: dock.number, origem: user ? 'manual' : 'publico' });
    return id;
  });
  const created = getBooking(tx.immediate());
  require('./mailer').enqueue('agendamento', created, { user: user && user.name });
  return created;
}

function updateData(id, body, user) {
  const settings = getSettings();
  const data = validatePayload(body, settings, { partial: true });
  const reason = clean(body.reason, 300);
  const tx = db.transaction(() => {
    const before = getBooking(id);
    if (!ACTIVE.includes(before.status)) throw new AppError(409, 'STATUS', 'Só é possível editar agendamentos ativos.');
    const changes = {};
    for (const [k, v] of Object.entries(data)) {
      const old = k === 'invoices' ? JSON.stringify(before.invoices) : before[k];
      const nv = k === 'invoices' ? JSON.stringify(v) : v;
      if (old !== nv) changes[k] = { de: k === 'invoices' ? before.invoices.join(', ') : old, para: k === 'invoices' ? v.join(', ') : v };
    }
    if (!Object.keys(changes).length) return;
    const sets = Object.keys(changes).map(k => `${k} = @${k}`).join(', ');
    const params = { id, updated_at: nowIso() };
    for (const k of Object.keys(changes)) params[k] = k === 'invoices' ? JSON.stringify(data.invoices) : data[k];
    db.prepare(`UPDATE bookings SET ${sets}, updated_at = @updated_at WHERE id = @id`).run(params);
    log(id, user, 'edicao', reason, changes);
  });
  tx.immediate();
  return getBooking(id);
}

// Reagenda e/ou troca de doca numa única transação. Se falhar, o horário original é preservado (rollback).
function move(id, body, user) {
  const settings = getSettings();
  const reason = clean(body.reason, 300);
  if (!reason) throw new AppError(422, 'MOTIVO', 'Informe o motivo da alteração.');
  const tx = db.transaction(() => {
    const b = getBooking(id);
    if (!['Agendado', 'Chegou ao CD'].includes(b.status)) throw new AppError(409, 'STATUS', 'Só é possível reagendar ou trocar a doca de entregas "Agendado" ou "Chegou ao CD".');
    const date = body.date || b.date;
    const start = body.start != null ? (typeof body.start === 'number' ? body.start : T.parseHm(body.start)) : b.start_min;
    if (start == null) throw new AppError(400, 'HORARIO_INVALIDO', 'Horário inválido.');
    const sameTime = date === b.date && start === b.start_min;
    const end = sameTime ? b.end_min : start + settings.slot_minutes;
    const dock = body.dock_number != null ? dockByNumber(body.dock_number) : dockByNumber(b.dock_number);
    if (!dock) throw new AppError(400, 'DOCA_INVALIDA', 'Doca inválida.');
    if (sameTime && dock.id === b.dock_id) throw new AppError(400, 'SEM_MUDANCA', 'Escolha um novo horário ou outra doca.');

    A.release(id);
    if (sameTime) {
      // Troca de doca no mesmo horário: dispensa antecedência (o caminhão pode já estar no pátio),
      // mas a doca precisa estar ativa, sem bloqueio e livre.
      if (!dock.active) throw new AppError(409, 'DOCA_INATIVA', A.MSG.DOCA_INATIVA);
      const g = A.dayGrid(date, settings);
      const row = g.docks.find(d => d.id === dock.id);
      const blocked = row && row.cells.some(c => c.block && c.start < end && c.end > start);
      if (blocked) throw new AppError(409, 'BLOQUEADO', A.MSG.BLOQUEADO);
    } else {
      A.validateWindow(dock, date, start, end, settings);
    }
    A.occupy(id, dock.id, date, start, end);
    db.prepare('UPDATE bookings SET dock_id = ?, date = ?, start_min = ?, end_min = ?, updated_at = ? WHERE id = ?')
      .run(dock.id, date, start, end, nowIso(), id);
    const details = {
      de: `${b.date_br} ${b.start}–${b.end} · Doca ${String(b.dock_number).padStart(2, '0')}`,
      para: `${T.brDate(date)} ${T.hm(start)}–${T.hm(end)} · Doca ${String(dock.number).padStart(2, '0')}`,
    };
    log(id, user, sameTime ? 'troca_doca' : (dock.id !== b.dock_id ? 'reagendamento_troca_doca' : 'reagendamento'), reason, details);
  });
  tx.immediate();
  return getBooking(id);
}

function cancel(id, body, user) {
  const reason = clean(body.reason, 300);
  if (!reason) throw new AppError(422, 'MOTIVO', 'Informe o motivo do cancelamento.');
  db.transaction(() => {
    const b = getBooking(id);
    if (!['Agendado', 'Chegou ao CD'].includes(b.status)) throw new AppError(409, 'STATUS', 'Este agendamento não pode ser cancelado no status atual.');
    db.prepare("UPDATE bookings SET status = 'Cancelado', updated_at = ? WHERE id = ?").run(nowIso(), id);
    A.release(id); // libera a janela; as regras de disponibilidade decidem se ela volta a aparecer
    log(id, user, 'cancelamento', reason, { status_anterior: b.status });
  }).immediate();
  const canceled = getBooking(id);
  require('./mailer').enqueue('cancelamento', canceled, { reason, user: user ? user.name : 'Motorista (link público)' });
  return canceled;
}

function setStatus(id, body, user) {
  const status = body.status;
  if (!STATUS.includes(status) || status === 'Cancelado') throw new AppError(400, 'STATUS_INVALIDO', 'Status inválido.');
  if (status === 'Concluído') throw new AppError(400, 'USE_CONFIRMACAO', 'Para concluir, use "Confirmar recebimento" (horários + nome do conferente).');
  let at = nowIso();
  if (body.at) {
    const t = Date.parse(body.at);
    if (Number.isNaN(t)) throw new AppError(400, 'HORA_INVALIDA', 'Data/hora do registro inválida.');
    if (t > Date.now() + 5 * 60000) throw new AppError(400, 'HORA_FUTURA', 'O registro não pode ficar no futuro.');
    at = new Date(t).toISOString();
  }
  db.transaction(() => {
    const b = getBooking(id);
    if (!TRANSITIONS[b.status].includes(status)) throw new AppError(409, 'TRANSICAO', `Não é possível passar de "${b.status}" para "${status}".`);
    const set = { status, updated_at: nowIso() };
    if (status === 'Chegou ao CD') { set.arrived_at = b.arrived_at || at; if (b.status === 'Em recebimento') set.receiving_start_at = null; }
    if (status === 'Em recebimento') { set.arrived_at = b.arrived_at || at; set.receiving_start_at = b.status === 'Concluído' ? b.receiving_start_at : at; set.receiving_end_at = null; set.received_by = null; }
    if (status === 'Agendado') { set.arrived_at = null; }
    if (['Chegou ao CD', 'Em recebimento', 'Concluído'].includes(status)) {
      const order = [set.arrived_at ?? b.arrived_at, set.receiving_start_at ?? b.receiving_start_at, set.receiving_end_at ?? b.receiving_end_at].filter(Boolean);
      for (let i = 1; i < order.length; i++) if (order[i] < order[i - 1]) throw new AppError(400, 'ORDEM', 'Os horários de chegada, início e fim precisam estar em ordem.');
    }
    const cols = Object.keys(set);
    db.prepare(`UPDATE bookings SET ${cols.map(c => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({ ...set, id });
    if (status === 'Não compareceu') A.release(id);
    log(id, user, 'status', clean(body.reason, 300), { de: b.status, para: status, registrado_em: T.brDateTime(at, getSettings().timezone) });
  }).immediate();
  return getBooking(id);
}

// ---------- consultas ----------
function buildFilter(q) {
  const where = []; const p = {};
  if (q.date_from) { where.push('b.date >= @date_from'); p.date_from = q.date_from; }
  if (q.date_to) { where.push('b.date <= @date_to'); p.date_to = q.date_to; }
  if (q.dock) { where.push('d.number = @dock'); p.dock = Number(q.dock); }
  if (q.status) { where.push('b.status = @status'); p.status = q.status; }
  if (q.company) { where.push("(b.carrier LIKE @company OR b.supplier LIKE @company)"); p.company = `%${q.company.trim()}%`; }
  if (q.nf) { where.push('b.invoices LIKE @nf'); p.nf = `%${q.nf.trim()}%`; }
  if (q.plate) { where.push('(b.plate LIKE @plate OR b.trailer_plate LIKE @plate)'); p.plate = `%${normPlate(q.plate)}%`; }
  if (q.protocol) { where.push('b.protocol LIKE @protocol'); p.protocol = `%${q.protocol.trim().toUpperCase()}%`; }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', p };
}

function list(q) {
  const { sql, p } = buildFilter(q);
  const settings = getSettings();
  return db.prepare(`SELECT b.*, d.number AS dock_number, d.name AS dock_name FROM bookings b JOIN docks d ON d.id = b.dock_id ${sql}
    ORDER BY b.date, b.start_min, d.number LIMIT 5000`).all(p).map(b => decorate(b, settings));
}

function stats(q) {
  const settings = getSettings();
  const qq = { ...q }; delete qq.status;
  const rows = list(qq);
  const by = Object.fromEntries(STATUS.map(s => [s, 0]));
  const volume = {};
  let delaySum = 0, delayN = 0, recSum = 0, recN = 0;
  for (const b of rows) {
    by[b.status]++;
    if (b.status !== 'Cancelado' && b.status !== 'Não compareceu') volume[b.volume_unit] = (volume[b.volume_unit] || 0) + b.volume_qty;
    if (b.delay_min != null) { delaySum += b.delay_min; delayN++; }
    if (b.receiving_min != null) { recSum += b.receiving_min; recN++; }
  }
  // Ocupação: janelas reservadas ÷ janelas abertas (livres + reservadas) nas docas ativas.
  const today = T.nowLocal(settings.timezone).date;
  const from = q.date_from || today; let to = q.date_to || from;
  if (to < from) to = from;
  let reserved = 0, free = 0, blocked = 0, days = 0;
  for (let d = from; d <= to && days < 62; d = T.addDays(d, 1), days++) {
    const g = A.dayGrid(d, settings);
    for (const r of g.docks) {
      if (!r.active || (q.dock && r.number !== Number(q.dock))) continue;
      for (const c of r.cells) {
        if (c.status === 'reservado') reserved++;
        else if (c.status === 'livre') free++;
        else if (c.status === 'bloqueado') blocked++;
      }
    }
  }
  return {
    total: rows.length, by_status: by, volume,
    occupancy: { reserved, free, blocked, pct: reserved + free ? Math.round((reserved / (reserved + free)) * 1000) / 10 : 0, from, to },
    avg_delay_min: delayN ? Math.round(delaySum / delayN) : null,
    avg_receiving_min: recN ? Math.round(recSum / recN) : null,
  };
}

function csv(rows) {
  const head = ['Protocolo', 'Data', 'Início', 'Fim', 'Doca', 'Status', 'Transportadora', 'Fornecedor', 'CNPJ', 'E-mail', 'Motorista', 'Telefone',
    'Placa', 'Placa carreta', 'Notas fiscais', 'Quantidade', 'Unidade', 'Observações', 'Origem', 'Chegada', 'Início recebimento', 'Fim recebimento',
    'Atraso na chegada (min)', 'Espera até receber (min)', 'Tempo de recebimento (min)', 'Conferente', 'Ocorrências'];
  const occCount = db.prepare('SELECT COUNT(*) c FROM occurrences WHERE booking_id = ?');
  const esc = (v) => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [head.join(';')];
  for (const b of rows) {
    lines.push([b.protocol, b.date_br, b.start, b.end, String(b.dock_number).padStart(2, '0'), b.status, b.carrier, b.supplier, b.cnpj, b.email,
      b.driver_name, b.driver_phone, b.plate, b.trailer_plate, b.invoices.join(', '), String(b.volume_qty).replace('.', ','), b.volume_unit,
      b.notes, b.source === 'manual' ? 'Manual (CD)' : 'Link público', b.arrived_br, b.receiving_start_br, b.receiving_end_br,
      b.delay_min, b.wait_min, b.receiving_min, b.received_by, occCount.get(b.id).c].map(esc).join(';'));
  }
  return '﻿' + lines.join('\r\n');
}

module.exports = { STATUS, ACTIVE, TRANSITIONS, createBooking, updateData, move, cancel, setStatus, getBooking, receipt, history, list, stats, csv, log, validCnpj, decorate };
