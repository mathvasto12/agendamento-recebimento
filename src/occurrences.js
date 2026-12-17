// Ocorrências do recebimento, confirmação com horários + conferente, e indicadores de desempenho.
const { db, getSettings } = require('./db');
const B = require('./bookings');
const T = require('./time');
const { AppError } = require('./availability');

const MAX_PHOTOS = 10;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const nowIso = () => new Date().toISOString();
const clean = (s, max = 2000) => { const t = String(s ?? '').trim(); return t ? t.slice(0, max) : ''; };

function requireName(v, label = 'Informe o nome de quem está confirmando o recebimento.') {
  const n = clean(v, 120).replace(/\s+/g, ' ');
  if (n.length < 3 || !/[A-Za-zÀ-ÿ]{2,}/.test(n)) throw new AppError(422, 'NOME_OBRIGATORIO', label, { fields: { received_by: label } });
  return n;
}

// "AAAA-MM-DDTHH:MM" no fuso do CD -> ISO UTC
function parseLocal(v, label) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(v || ''));
  if (!m || !T.isDate(m[1]) || +m[2] > 23 || +m[3] > 59) throw new AppError(422, 'HORARIO_INVALIDO', `Informe ${label}.`);
  return new Date(T.zonedToUtc(m[1], +m[2] * 60 + +m[3], getSettings().timezone)).toISOString();
}

function decodePhoto(dataUrl) {
  const m = /^data:(image\/(jpeg|png|webp|heic|heif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new AppError(422, 'FOTO_INVALIDA', 'Foto em formato inválido (use JPG, PNG ou WEBP).');
  const buf = Buffer.from(m[3], 'base64');
  if (buf.length > MAX_PHOTO_BYTES) throw new AppError(422, 'FOTO_GRANDE', 'Cada foto pode ter no máximo 8 MB.');
  return { mime: m[1], data: buf };
}

function validateOccurrence(o, settings) {
  const type = clean(o.type, 120);
  if (!settings.occurrence_types.includes(type)) throw new AppError(422, 'OCORRENCIA_INVALIDA', 'Escolha o tipo de divergência da ocorrência.');
  const description = clean(o.description, 2000);
  if (description.length < 5) throw new AppError(422, 'OCORRENCIA_INVALIDA', `Descreva o problema da ocorrência "${type}".`);
  const photos = Array.isArray(o.photos) ? o.photos : [];
  if (photos.length > MAX_PHOTOS) throw new AppError(422, 'FOTOS', `Máximo de ${MAX_PHOTOS} fotos por ocorrência.`);
  return { type, description, photos: photos.map(decodePhoto) };
}

function insertOccurrence(bookingId, o, reportedBy, user) {
  const ts = nowIso();
  const id = db.prepare('INSERT INTO occurrences (booking_id, type, description, reported_by, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(bookingId, o.type, o.description, reportedBy, user ? user.id : null, ts).lastInsertRowid;
  const ins = db.prepare('INSERT INTO occurrence_photos (occurrence_id, mime, data, size, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const p of o.photos) ins.run(id, p.mime, p.data, p.data.length, ts);
  return id;
}

function occurrencesOf(bookingId) {
  return db.prepare('SELECT * FROM occurrences WHERE booking_id = ? ORDER BY id').all(bookingId).map(withPhotos);
}
function withPhotos(o) {
  const tz = getSettings().timezone;
  return { ...o, created_br: T.brDateTime(o.created_at, tz), resolved_br: T.brDateTime(o.resolved_at, tz),
    photos: db.prepare('SELECT id, mime, size FROM occurrence_photos WHERE occurrence_id = ? ORDER BY id').all(o.id) };
}

// Confirmação do recebimento: horários de chegada, início e fim + nome do conferente (obrigatório) + ocorrências.
function confirmReceipt(id, body, user) {
  const settings = getSettings();
  const receivedBy = requireName(body.received_by);
  const arrived = parseLocal(body.arrived_at, 'o horário de chegada');
  const start = parseLocal(body.receiving_start_at, 'o horário de início do descarregamento');
  const end = parseLocal(body.receiving_end_at, 'o horário de fim do descarregamento');
  if (!(arrived <= start && start <= end)) throw new AppError(422, 'ORDEM', 'Os horários precisam estar em ordem: chegada ≤ início ≤ fim do descarregamento.');
  if (Date.parse(end) > Date.now() + 5 * 60000) throw new AppError(422, 'HORA_FUTURA', 'O fim do descarregamento não pode estar no futuro.');
  const occs = (Array.isArray(body.occurrences) ? body.occurrences : []).map(o => validateOccurrence(o, settings));
  if (body.has_occurrence && !occs.length) throw new AppError(422, 'OCORRENCIA_INVALIDA', 'Você marcou que houve ocorrência: preencha ao menos uma.');

  let firstConfirmation = false;
  db.transaction(() => {
    const b = B.getBooking(id);
    if (['Cancelado', 'Não compareceu'].includes(b.status)) throw new AppError(409, 'STATUS', `Não é possível confirmar um agendamento "${b.status}".`);
    const correcting = b.status === 'Concluído';
    const reason = clean(body.reason, 300);
    if (correcting && !reason) throw new AppError(422, 'MOTIVO', 'Este recebimento já foi confirmado. Informe o motivo da correção.');
    firstConfirmation = !correcting;
    db.prepare(`UPDATE bookings SET status = 'Concluído', arrived_at = ?, receiving_start_at = ?, receiving_end_at = ?, received_by = ?, updated_at = ? WHERE id = ?`)
      .run(arrived, start, end, receivedBy, nowIso(), id);
    for (const o of occs) insertOccurrence(id, o, receivedBy, user);
    const tz = settings.timezone;
    B.log(id, user, correcting ? 'correcao_recebimento' : 'confirmacao', correcting ? reason : null, {
      conferente: receivedBy, chegada: T.brDateTime(arrived, tz), inicio: T.brDateTime(start, tz), fim: T.brDateTime(end, tz),
      ocorrencias: occs.map(o => o.type), status_anterior: b.status,
    });
  }).immediate();
  const b = B.getBooking(id);
  const occurrences = occurrencesOf(id);
  if (firstConfirmation) require('./mailer').enqueue('confirmacao', b, { occurrences });
  return { booking: b, occurrences };
}

// Ocorrência registrada depois (ex.: avaria percebida na conferência após a descarga).
function addOccurrence(bookingId, body, user) {
  const settings = getSettings();
  const reportedBy = requireName(body.reported_by, 'Informe o nome de quem está registrando a ocorrência.');
  const o = validateOccurrence(body, settings);
  let occId;
  db.transaction(() => {
    const b = B.getBooking(bookingId);
    if (!['Chegou ao CD', 'Em recebimento', 'Concluído'].includes(b.status)) throw new AppError(409, 'STATUS', 'Ocorrências só podem ser registradas para entregas que chegaram ao CD.');
    occId = insertOccurrence(bookingId, o, reportedBy, user);
    B.log(bookingId, user, 'ocorrencia', null, { tipo: o.type, registrado_por: reportedBy, fotos: o.photos.length });
  }).immediate();
  return withPhotos(db.prepare('SELECT * FROM occurrences WHERE id = ?').get(occId));
}

function resolveOccurrence(id, body, user) {
  const o = db.prepare('SELECT * FROM occurrences WHERE id = ?').get(id);
  if (!o) throw new AppError(404, 'NAO_ENCONTRADO', 'Ocorrência não encontrada.');
  const resolution = clean(body.resolution, 1000);
  if (!resolution) throw new AppError(422, 'MOTIVO', 'Descreva como a ocorrência foi tratada.');
  const by = requireName(body.resolved_by || (user && user.name), 'Informe quem tratou a ocorrência.');
  db.prepare(`UPDATE occurrences SET status = 'Tratada', resolution = ?, resolved_by = ?, resolved_at = ? WHERE id = ?`).run(resolution, by, nowIso(), id);
  B.log(o.booking_id, user, 'ocorrencia_tratada', resolution, { tipo: o.type });
  return withPhotos(db.prepare('SELECT * FROM occurrences WHERE id = ?').get(id));
}

function photo(id) {
  const p = db.prepare('SELECT mime, data FROM occurrence_photos WHERE id = ?').get(id);
  if (!p) throw new AppError(404, 'NAO_ENCONTRADO', 'Foto não encontrada.');
  return p;
}

function listOccurrences(q) {
  const where = []; const p = {};
  if (q.date_from) { where.push('b.date >= @date_from'); p.date_from = q.date_from; }
  if (q.date_to) { where.push('b.date <= @date_to'); p.date_to = q.date_to; }
  if (q.type) { where.push('o.type = @type'); p.type = q.type; }
  if (q.status) { where.push('o.status = @status'); p.status = q.status; }
  if (q.dock) { where.push('d.number = @dock'); p.dock = Number(q.dock); }
  if (q.company) { where.push('(b.carrier LIKE @company OR b.supplier LIKE @company)'); p.company = `%${q.company.trim()}%`; }
  const tz = getSettings().timezone;
  return db.prepare(`SELECT o.*, b.protocol, b.date, b.start_min, b.carrier, b.supplier, b.plate, b.invoices, d.number AS dock_number
    FROM occurrences o JOIN bookings b ON b.id = o.booking_id JOIN docks d ON d.id = b.dock_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.date DESC, o.id DESC LIMIT 5000`).all(p).map(o => ({
    ...o, date_br: T.brDate(o.date), start: T.hm(o.start_min), company: [o.carrier, o.supplier].filter(Boolean).join(' / '),
    invoices: JSON.parse(o.invoices), created_br: T.brDateTime(o.created_at, tz), resolved_br: T.brDateTime(o.resolved_at, tz),
    photos: db.prepare('SELECT id FROM occurrence_photos WHERE occurrence_id = ?').all(o.id).map(x => x.id),
  }));
}

function occurrencesCsv(rows) {
  const head = ['Data entrega', 'Horário', 'Doca', 'Protocolo', 'Transportadora', 'Fornecedor', 'Placa', 'Notas fiscais', 'Tipo', 'Descrição',
    'Registrado por', 'Registrado em', 'Fotos', 'Status', 'Tratativa', 'Tratado por', 'Tratado em'];
  const esc = (v) => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [head.join(';'), ...rows.map(o => [o.date_br, o.start, String(o.dock_number).padStart(2, '0'), o.protocol, o.carrier, o.supplier, o.plate,
    o.invoices.join(', '), o.type, o.description, o.reported_by, o.created_br, o.photos.length, o.status, o.resolution, o.resolved_by, o.resolved_br].map(esc).join(';'))].join('\r\n');
}

// ---------- Desempenho do recebimento ----------
function avg(a) { return a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; }
function pct(n, d) { return d ? Math.round((n / d) * 1000) / 10 : null; }

function performance(q) {
  const s = getSettings();
  const tol = s.late_tolerance_min;
  const rows = B.list({ date_from: q.date_from, date_to: q.date_to, dock: q.dock, company: q.company });
  const occ = listOccurrences({ date_from: q.date_from, date_to: q.date_to, dock: q.dock, company: q.company });
  const occByBooking = new Map();
  for (const o of occ) occByBooking.set(o.booking_id, (occByBooking.get(o.booking_id) || 0) + 1);

  const done = rows.filter(b => b.status === 'Concluído');
  const arrived = rows.filter(b => b.arrived_at);
  const noShow = rows.filter(b => b.status === 'Não compareceu');
  const canceled = rows.filter(b => b.status === 'Cancelado');
  const onTime = arrived.filter(b => b.delay_min <= tol);
  const withOcc = done.filter(b => occByBooking.has(b.id));

  const byType = {};
  for (const t of s.occurrence_types) byType[t] = 0;
  for (const o of occ) byType[o.type] = (byType[o.type] || 0) + 1;

  const companies = new Map();
  for (const b of rows) {
    if (b.status === 'Cancelado') continue;
    const k = b.supplier || b.carrier;
    if (!companies.has(k)) companies.set(k, { company: k, deliveries: 0, done: 0, no_show: 0, arrived: 0, on_time: 0, occurrences: 0, with_occ: 0, rec: [] });
    const c = companies.get(k);
    c.deliveries++;
    if (b.status === 'Concluído') c.done++;
    if (b.status === 'Não compareceu') c.no_show++;
    if (b.arrived_at) { c.arrived++; if (b.delay_min <= tol) c.on_time++; }
    if (occByBooking.has(b.id)) { c.occurrences += occByBooking.get(b.id); c.with_occ++; }
    if (b.receiving_min != null) c.rec.push(b.receiving_min);
  }
  const byCompany = [...companies.values()].map(c => ({
    company: c.company, deliveries: c.deliveries, done: c.done, no_show: c.no_show, occurrences: c.occurrences,
    on_time_pct: pct(c.on_time, c.arrived), occ_pct: pct(c.with_occ, c.done), avg_receiving_min: avg(c.rec),
  })).sort((a, b) => b.occurrences - a.occurrences || b.deliveries - a.deliveries);

  const days = new Map();
  for (const b of rows) {
    if (!days.has(b.date)) days.set(b.date, { date: b.date, scheduled: 0, done: 0, occurrences: 0 });
    const d = days.get(b.date);
    if (b.status !== 'Cancelado') d.scheduled++;
    if (b.status === 'Concluído') d.done++;
  }
  for (const o of occ) if (days.has(o.date)) days.get(o.date).occurrences++;

  const docks = new Map();
  for (const b of done) {
    if (!docks.has(b.dock_number)) docks.set(b.dock_number, { dock: b.dock_number, done: 0, rec: [] });
    const d = docks.get(b.dock_number); d.done++; if (b.receiving_min != null) d.rec.push(b.receiving_min);
  }
  const volume = {};
  for (const b of done) volume[b.volume_unit] = (volume[b.volume_unit] || 0) + b.volume_qty;

  return {
    tolerance_min: tol,
    totals: {
      scheduled: rows.length - canceled.length, done: done.length, no_show: noShow.length, canceled: canceled.length,
      occurrences: occ.length, open_occurrences: occ.filter(o => o.status === 'Aberta').length,
    },
    rates: {
      on_time_pct: pct(onTime.length, arrived.length), no_show_pct: pct(noShow.length, noShow.length + arrived.length),
      cancel_pct: pct(canceled.length, rows.length), occ_pct: pct(withOcc.length, done.length),
    },
    times: {
      avg_delay_min: avg(arrived.filter(b => b.delay_min > tol).map(b => b.delay_min)),
      avg_wait_min: avg(rows.filter(b => b.wait_min != null).map(b => b.wait_min)),
      avg_receiving_min: avg(rows.filter(b => b.receiving_min != null).map(b => b.receiving_min)),
      avg_total_min: avg(done.filter(b => b.arrived_at && b.receiving_end_at).map(b => Math.round((Date.parse(b.receiving_end_at) - Date.parse(b.arrived_at)) / 60000))),
    },
    by_type: Object.entries(byType).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    by_company: byCompany.slice(0, 30),
    by_day: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    by_dock: [...docks.values()].map(d => ({ dock: d.dock, done: d.done, avg_receiving_min: avg(d.rec) })).sort((a, b) => a.dock - b.dock),
    volume_received: volume,
  };
}

module.exports = { confirmReceipt, addOccurrence, resolveOccurrence, occurrencesOf, photo, listOccurrences, occurrencesCsv, performance };
