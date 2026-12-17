// Regras de disponibilidade: geração de janelas por doca, bloqueios, feriados,
// antecedência mínima, limite de dias e ocupação das docas.
const { db, getSettings } = require('./db');
const T = require('./time');

const UNIT = 5; // granularidade (minutos) da trava de sobreposição

class AppError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status; this.code = code; this.extra = extra;
  }
}

const MSG = {
  DOCA_INATIVA: 'Esta doca está desativada.',
  FORA_DO_HORARIO: 'Horário fora das janelas de funcionamento desta doca.',
  FERIADO: 'O CD não opera nesta data (feriado).',
  BLOQUEADO: 'Este horário está bloqueado para a doca escolhida.',
  PASSADO: 'Este horário já passou.',
  ANTECEDENCIA: 'Este horário não respeita a antecedência mínima para agendamento.',
  LIMITE_DIAS: 'Esta data está além do limite de dias para agendamento.',
  VAGA_INDISPONIVEL: 'Esta vaga acabou de ser preenchida por outra entrega. Escolha outro horário ou doca.',
};

function dockHours(dock, settings) {
  if (dock.hours) {
    try { return JSON.parse(dock.hours); } catch { /* usa padrão */ }
  }
  return settings.week_hours;
}

// Janelas (início/fim em minutos) que a doca oferece na data, sem considerar bloqueios/reservas.
function dockWindows(dock, date, settings, isHoliday) {
  if (isHoliday) return [];
  const ranges = (dockHours(dock, settings)[T.weekday(date)] || []);
  const slot = settings.slot_minutes;
  const breaks = (settings.breaks || []).map(b => [T.parseHm(b.start), T.parseHm(b.end)]).filter(b => b[0] != null && b[1] != null);
  const out = [];
  for (const r of ranges) {
    const rs = T.parseHm(r.start), re = T.parseHm(r.end);
    if (rs == null || re == null) continue;
    let t = rs;
    while (t + slot <= re) {
      const hit = breaks.find(([bs, be]) => t < be && t + slot > bs);
      if (hit) { t = Math.max(hit[1], t + UNIT); continue; }
      out.push({ start: t, end: t + slot });
      t += slot;
    }
  }
  return out;
}

function blocksOn(date) {
  const wd = T.weekday(date);
  return db.prepare(`SELECT * FROM blocks WHERE active = 1 AND start_date <= ? AND end_date >= ?`).all(date, date)
    .filter(b => !b.weekdays || JSON.parse(b.weekdays).includes(wd));
}

function blockHits(block, dockId, s, e) {
  if (block.dock_id != null && block.dock_id !== dockId) return false;
  if (block.start_min == null) return true;
  return s < block.end_min && e > block.start_min;
}

function leadCheck(date, start, settings, nowMs = Date.now()) {
  const tz = settings.timezone;
  const today = T.nowLocal(tz, nowMs).date;
  if (date > T.addDays(today, settings.max_days_ahead)) return 'LIMITE_DIAS';
  const startMs = T.zonedToUtc(date, start, tz);
  if (startMs <= nowMs) return 'PASSADO';
  if (startMs < nowMs + settings.min_advance_hours * 3600000) return 'ANTECEDENCIA';
  return null;
}

// Grade completa de um dia: docas x janelas com status.
function dayGrid(date, settings = getSettings(), { nowMs = Date.now() } = {}) {
  const docks = db.prepare('SELECT * FROM docks ORDER BY number').all();
  const holiday = db.prepare('SELECT * FROM holidays WHERE date = ?').get(date);
  const blocks = blocksOn(date);
  const units = db.prepare(`
    SELECT u.dock_id, u.unit, b.id, b.protocol, b.status, b.carrier, b.supplier, b.plate, b.start_min, b.end_min, b.volume_qty, b.volume_unit
    FROM booking_units u JOIN bookings b ON b.id = u.booking_id WHERE u.date = ?`).all(date);
  const occ = new Map(); // dock_id -> Map(unit -> booking)
  for (const u of units) {
    if (!occ.has(u.dock_id)) occ.set(u.dock_id, new Map());
    occ.get(u.dock_id).set(u.unit, u);
  }
  const colMap = new Map();
  const rows = docks.map(d => {
    const wins = dockWindows(d, date, settings, !!holiday);
    const cells = wins.map(w => {
      colMap.set(w.start + '-' + w.end, w);
      let booking = null;
      const dOcc = occ.get(d.id);
      if (dOcc) for (let u = w.start; u < w.end; u += UNIT) { if (dOcc.has(u)) { booking = dOcc.get(u); break; } }
      const block = blocks.find(b => blockHits(b, d.id, w.start, w.end));
      let status = 'livre';
      if (!d.active) status = 'inativa';
      else if (booking) status = 'reservado';
      else if (block) status = 'bloqueado';
      const lead = leadCheck(date, w.start, settings, nowMs);
      return {
        start: w.start, end: w.end, status,
        bookable: status === 'livre' && !lead,
        lead,
        block: block ? { id: block.id, reason: block.reason, kind: block.kind } : null,
        booking: booking ? {
          id: booking.id, protocol: booking.protocol, status: booking.status,
          company: booking.carrier || booking.supplier, plate: booking.plate,
          start: booking.start_min, end: booking.end_min,
          volume: `${fmtNum(booking.volume_qty)} ${booking.volume_unit}`,
        } : null,
        blockedBooking: !!(booking && block),
      };
    });
    return { id: d.id, number: d.number, name: d.name, active: !!d.active, customHours: !!d.hours, cells };
  });
  const columns = [...colMap.values()].sort((a, b) => a.start - b.start || a.end - b.end);
  return { date, holiday: holiday ? holiday.description : null, columns, docks: rows };
}

function fmtNum(n) {
  return Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

// Valida se a janela pode receber uma reserva (sem olhar ocupação — a ocupação é garantida pelo banco).
function validateWindow(dock, date, start, end, settings = getSettings(), { nowMs = Date.now() } = {}) {
  const err = (code) => new AppError(409, code, MSG[code]);
  if (!T.isDate(date)) throw new AppError(400, 'DATA_INVALIDA', 'Data inválida.');
  if (!dock) throw new AppError(400, 'DOCA_INVALIDA', 'Doca inválida.');
  if (!dock.active) throw err('DOCA_INATIVA');
  if (db.prepare('SELECT 1 FROM holidays WHERE date = ?').get(date)) throw err('FERIADO');
  const wins = dockWindows(dock, date, settings, false);
  if (!wins.some(w => w.start === start && w.end === end)) throw err('FORA_DO_HORARIO');
  if (blocksOn(date).some(b => blockHits(b, dock.id, start, end))) throw err('BLOQUEADO');
  const lead = leadCheck(date, start, settings, nowMs);
  if (lead) throw err(lead);
}

// Ocupa as unidades da doca. A PRIMARY KEY de booking_units garante a exclusividade.
function occupy(bookingId, dockId, date, start, end) {
  const ins = db.prepare('INSERT INTO booking_units (booking_id, dock_id, date, unit) VALUES (?, ?, ?, ?)');
  try {
    for (let u = start; u < end; u += UNIT) ins.run(bookingId, dockId, date, u);
  } catch (e) {
    if (String(e.code || '').startsWith('SQLITE_CONSTRAINT')) throw new AppError(409, 'VAGA_INDISPONIVEL', MSG.VAGA_INDISPONIVEL);
    throw e;
  }
}

function release(bookingId) {
  db.prepare('DELETE FROM booking_units WHERE booking_id = ?').run(bookingId);
}

// Janelas livres e reserváveis de uma data, agrupadas por horário, com as docas disponíveis.
function freeSlots(date, settings = getSettings()) {
  const g = dayGrid(date, settings);
  const map = new Map();
  for (const d of g.docks) {
    for (const c of d.cells) {
      if (!c.bookable) continue;
      const k = c.start + '-' + c.end;
      if (!map.has(k)) map.set(k, { start: c.start, end: c.end, label: `${T.hm(c.start)} – ${T.hm(c.end)}`, docks: [] });
      map.get(k).docks.push({ number: d.number, name: d.name });
    }
  }
  return { date, holiday: g.holiday, slots: [...map.values()].sort((a, b) => a.start - b.start) };
}

function bookableDays(settings = getSettings()) {
  const today = T.nowLocal(settings.timezone).date;
  const out = [];
  for (let i = 0; i <= settings.max_days_ahead; i++) {
    const date = T.addDays(today, i);
    const fs = freeSlots(date, settings);
    out.push({ date, weekday: T.weekday(date), free: fs.slots.reduce((a, s) => a + s.docks.length, 0), holiday: fs.holiday });
  }
  return out;
}

// Reservas ativas atingidas por um bloqueio (antes de aplicá-lo).
function affectedByBlock(block) {
  const rows = db.prepare(`
    SELECT b.*, d.number AS dock_number FROM bookings b JOIN docks d ON d.id = b.dock_id
    WHERE b.status IN ('Agendado','Chegou ao CD') AND b.date BETWEEN ? AND ?
    ${block.dock_id != null ? 'AND b.dock_id = ?' : ''}
    ORDER BY b.date, b.start_min, d.number`).all(...[block.start_date, block.end_date, ...(block.dock_id != null ? [block.dock_id] : [])]);
  const wds = block.weekdays ? (Array.isArray(block.weekdays) ? block.weekdays : JSON.parse(block.weekdays)) : null;
  return rows.filter(b => (!wds || wds.includes(T.weekday(b.date))) && blockHits(block, b.dock_id, b.start_min, b.end_min));
}

module.exports = { UNIT, AppError, MSG, dockWindows, dayGrid, validateWindow, occupy, release, freeSlots, bookableDays, affectedByBlock, leadCheck, fmtNum };
