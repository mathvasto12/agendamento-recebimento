// Servidor HTTP: API pública, login, API do painel e páginas estáticas.
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const { db, getSettings, setSetting } = require('./db');
const A = require('./availability');
const B = require('./bookings');
const T = require('./time');
const O = require('./occurrences');
const M = require('./mailer');
const DS = require('./discrepancies');
const { AppError } = A;

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
// Confirmação e ocorrências aceitam fotos (já reduzidas no navegador); o resto da API usa limite pequeno.
app.use(['/api/bookings/:id/confirm', '/api/bookings/:id/occurrences'], express.json({ limit: '90mb' }));
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

const wrap = (fn) => (req, res) => {
  try {
    const out = fn(req, res);
    if (out instanceof Promise) out.catch(e => fail(res, e)); else if (out !== undefined && !res.headersSent) res.json(out);
  } catch (e) { fail(res, e); }
};
function fail(res, e) {
  if (e instanceof AppError) return res.status(e.status).json({ error: e.code, message: e.message, ...(e.extra || {}) });
  console.error(e);
  res.status(500).json({ error: 'ERRO_INTERNO', message: 'Erro interno. Tente novamente.' });
}

// Bootstrap opcional do primeiro administrador por variáveis de ambiente (útil em hospedagens sem terminal).
if (process.env.ADMIN_USER && process.env.ADMIN_PASSWORD && !db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
  db.prepare("INSERT INTO users (name, username, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)")
    .run(process.env.ADMIN_NAME || 'Administrador', process.env.ADMIN_USER, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 10), new Date().toISOString());
  console.log(`Administrador inicial "${process.env.ADMIN_USER}" criado.`);
}

// ---------- autenticação ----------
const SESSION_HOURS = 12;
function auth(req, res, next) {
  const tok = req.cookies.sid;
  const s = tok && db.prepare('SELECT s.*, u.id uid, u.name, u.username, u.role, u.active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(tok);
  if (!s || s.expires_at < Date.now() || !s.active) return res.status(401).json({ error: 'NAO_AUTENTICADO', message: 'Faça login para continuar.' });
  req.user = { id: s.uid, name: s.name, username: s.username, role: s.role };
  next();
}
function perms(user) {
  const p = getSettings().operator_permissions || {};
  const all = ['criar_manual', 'editar', 'reagendar', 'trocar_doca', 'cancelar', 'bloquear', 'exportar', 'configurar'];
  return Object.fromEntries(all.map(k => [k, user.role === 'admin' ? true : (k === 'configurar' ? false : !!p[k])]));
}
const can = (perm) => (req, res, next) => perms(req.user)[perm] ? next() : res.status(403).json({ error: 'SEM_PERMISSAO', message: 'Seu perfil não tem permissão para esta ação.' });
const adminOnly = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'SEM_PERMISSAO', message: 'Apenas administradores.' });

const loginTries = new Map();
app.post('/api/auth/login', wrap((req, res) => {
  const ip = req.ip; const now = Date.now();
  const tries = (loginTries.get(ip) || []).filter(t => now - t < 15 * 60000);
  if (tries.length >= 10) throw new AppError(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde alguns minutos.');
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(req.body.username || '').trim());
  if (!u || !u.active || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
    tries.push(now); loginTries.set(ip, tries);
    throw new AppError(401, 'LOGIN_INVALIDO', 'Usuário ou senha incorretos.');
  }
  loginTries.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, u.id, now + SESSION_HOURS * 3600000);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: SESSION_HOURS * 3600000 });
  return { user: { id: u.id, name: u.name, username: u.username, role: u.role } };
}));
app.post('/api/auth/logout', (req, res) => {
  if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.cookies.sid);
  res.clearCookie('sid'); res.json({ ok: true });
});
app.get('/api/auth/me', auth, wrap((req) => ({ user: req.user, permissions: perms(req.user) })));

// ---------- API pública ----------
function publicConfig() {
  const s = getSettings();
  const now = T.nowLocal(s.timezone);
  return {
    cd_name: s.cd_name, timezone: s.timezone, slot_minutes: s.slot_minutes, min_advance_hours: s.min_advance_hours,
    max_days_ahead: s.max_days_ahead, fields: s.fields, volume_units: s.volume_units, today: now.date,
  };
}
app.get('/api/public/config', wrap(() => publicConfig()));
app.get('/api/public/days', wrap(() => ({ days: A.bookableDays() })));
app.get('/api/public/availability', wrap((req) => {
  if (!T.isDate(req.query.date)) throw new AppError(400, 'DATA_INVALIDA', 'Data inválida.');
  return A.freeSlots(req.query.date); // só horários e números de docas — nenhum dado de outras entregas
}));

const pubHits = new Map();
app.post('/api/public/bookings', wrap((req, res) => {
  const ip = req.ip; const now = Date.now();
  const hits = (pubHits.get(ip) || []).filter(t => now - t < 3600000);
  if (hits.length >= Number(process.env.PUBLIC_RATE_LIMIT || 30)) throw new AppError(429, 'LIMITE', 'Muitos agendamentos a partir deste aparelho. Tente mais tarde ou contate o CD.');
  const b = B.createBooking(req.body, null);
  hits.push(now); pubHits.set(ip, hits);
  res.status(201);
  return { receipt: B.receipt(b) };
}));
app.get('/api/public/bookings/:token', wrap((req) => {
  const row = db.prepare('SELECT id FROM bookings WHERE token = ?').get(req.params.token);
  if (!row) throw new AppError(404, 'NAO_ENCONTRADO', 'Agendamento não encontrado.');
  const b = B.getBooking(row.id);
  return { receipt: B.receipt(b), cd_name: getSettings().cd_name };
}));
app.get('/api/public/bookings/:token/qr.png', wrap(async (req, res) => {
  const row = db.prepare('SELECT protocol FROM bookings WHERE token = ?').get(req.params.token);
  if (!row) throw new AppError(404, 'NAO_ENCONTRADO', 'Agendamento não encontrado.');
  const png = await QRCode.toBuffer(baseUrl(req) + '/c/' + req.params.token, { width: 360, margin: 1 });
  res.type('png').send(png);
}));

function baseUrl(req) {
  const s = getSettings();
  return (s.public_base_url || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

// ---------- API do painel ----------
const api = express.Router();
api.use(auth);

api.get('/public-link', wrap((req) => ({ url: baseUrl(req) + '/agendar' })));
api.get('/public-link/qr.png', wrap(async (req, res) => {
  const png = await QRCode.toBuffer(baseUrl(req) + '/agendar', { width: 1024, margin: 2 });
  res.set('Content-Disposition', 'attachment; filename="qrcode-agendamento.png"').type('png').send(png);
}));

function publicSettings() {
  const s = getSettings();
  const smtp = { ...s.smtp, pass: s.smtp && s.smtp.pass ? '********' : '' };
  return { ...s, smtp, smtp_from_env: !!process.env.SMTP_HOST };
}
api.get('/settings', wrap(() => ({ settings: publicSettings(), today: T.nowLocal(getSettings().timezone).date })));
api.put('/settings', adminOnly, wrap((req) => {
  const s = req.body || {}; const cur = getSettings(); const errs = [];
  const n = (v) => Number(v);
  const next = {};
  if ('cd_name' in s) next.cd_name = String(s.cd_name || '').trim().slice(0, 80) || cur.cd_name;
  if ('timezone' in s) { try { new Intl.DateTimeFormat('pt-BR', { timeZone: s.timezone }); next.timezone = s.timezone; } catch { errs.push('Fuso horário inválido.'); } }
  if ('slot_minutes' in s) { const v = n(s.slot_minutes); if (!(v >= 5 && v <= 600 && v % 5 === 0)) errs.push('A duração da janela deve ser múltipla de 5, entre 5 e 600 minutos.'); else next.slot_minutes = v; }
  if ('min_advance_hours' in s) { const v = n(s.min_advance_hours); if (!(v >= 0 && v <= 720)) errs.push('Antecedência mínima inválida.'); else next.min_advance_hours = v; }
  if ('max_days_ahead' in s) { const v = n(s.max_days_ahead); if (!(Number.isInteger(v) && v >= 1 && v <= 365)) errs.push('Limite de dias deve ser entre 1 e 365.'); else next.max_days_ahead = v; }
  if ('week_hours' in s) { const e = checkWeek(s.week_hours); if (e) errs.push(e); else next.week_hours = s.week_hours; }
  if ('breaks' in s) { const e = checkRanges(s.breaks); if (e) errs.push('Intervalos: ' + e); else next.breaks = s.breaks; }
  if ('fields' in s) {
    const ok = ['obrigatorio', 'opcional', 'oculto'];
    if (!['cnpj', 'email', 'trailer_plate', 'notes'].every(k => ok.includes(s.fields[k]))) errs.push('Configuração de campos inválida.');
    else next.fields = { cnpj: s.fields.cnpj, email: s.fields.email, trailer_plate: s.fields.trailer_plate, notes: s.fields.notes };
  }
  if ('volume_units' in s) {
    const u = [...new Set((s.volume_units || []).map(x => String(x).trim()).filter(Boolean))];
    if (!u.length) errs.push('Informe ao menos uma unidade de volume.'); else next.volume_units = u;
  }
  if ('public_base_url' in s) {
    const v = String(s.public_base_url || '').trim();
    if (v && !/^https?:\/\/[^\s]+$/.test(v)) errs.push('Endereço público inválido (use http:// ou https://).'); else next.public_base_url = v;
  }
  if ('operator_permissions' in s) {
    const keys = Object.keys(cur.operator_permissions);
    next.operator_permissions = Object.fromEntries(keys.map(k => [k, !!s.operator_permissions[k]]));
  }
  if ('occurrence_types' in s) {
    const t = [...new Set((s.occurrence_types || []).map(x => String(x).trim()).filter(Boolean))];
    if (!t.length) errs.push('Informe ao menos um tipo de ocorrência.'); else next.occurrence_types = t;
  }
  if ('late_tolerance_min' in s) { const v = n(s.late_tolerance_min); if (!(v >= 0 && v <= 240)) errs.push('Tolerância de atraso inválida.'); else next.late_tolerance_min = v; }
  if ('smtp' in s && s.smtp) {
    const x = s.smtp;
    const port = Number(x.port || 587);
    if (x.host && !(port > 0 && port < 65536)) errs.push('Porta SMTP inválida.');
    if (x.from && !/^[^\s@]+@[^\s@]+\.[^\s@]+$|<[^\s@]+@[^\s@]+>$/.test(String(x.from).trim())) errs.push('Remetente inválido (ex.: agenda@seucd.com.br).');
    next.smtp = { host: String(x.host || '').trim(), port, secure: !!x.secure, user: String(x.user || '').trim(),
      pass: x.pass === '********' ? (cur.smtp.pass || '') : String(x.pass || ''), from: String(x.from || '').trim() };
  }
  if (errs.length) throw new AppError(422, 'CONFIG_INVALIDA', errs.join(' '));
  db.transaction(() => { for (const [k, v] of Object.entries(next)) setSetting(k, v); })();
  if (next.smtp) M.processOutbox().catch(() => {});
  return { settings: publicSettings() };
}));

function checkRanges(list) {
  if (!Array.isArray(list)) return 'formato inválido.';
  for (const r of list) {
    const a = T.parseHm(r.start), b = T.parseHm(r.end);
    if (a == null || b == null || b <= a) return `faixa ${r.start}–${r.end} inválida.`;
    if (a % 5 || b % 5) return 'use horários múltiplos de 5 minutos.';
  }
  const sorted = list.map(r => [T.parseHm(r.start), T.parseHm(r.end)]).sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < sorted.length; i++) if (sorted[i][0] < sorted[i - 1][1]) return 'faixas sobrepostas.';
  return null;
}
function checkWeek(w) {
  if (!w || typeof w !== 'object') return 'Horário semanal inválido.';
  for (let d = 0; d <= 6; d++) { const e = checkRanges(w[d] || []); if (e) return `Horário (${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d]}): ${e}`; }
  return null;
}

// Docas
api.get('/docks', wrap(() => ({ docks: db.prepare('SELECT * FROM docks ORDER BY number').all().map(d => ({ ...d, active: !!d.active, hours: d.hours ? JSON.parse(d.hours) : null })) })));
api.put('/docks/:id', adminOnly, wrap((req) => {
  const d = db.prepare('SELECT * FROM docks WHERE id = ?').get(req.params.id);
  if (!d) throw new AppError(404, 'NAO_ENCONTRADO', 'Doca não encontrada.');
  const name = String(req.body.name ?? d.name).trim().slice(0, 40) || d.name;
  const active = req.body.active === undefined ? d.active : (req.body.active ? 1 : 0);
  let hours = d.hours;
  if ('hours' in req.body) {
    if (req.body.hours === null) hours = null;
    else { const e = checkWeek(req.body.hours); if (e) throw new AppError(422, 'CONFIG_INVALIDA', e); hours = JSON.stringify(req.body.hours); }
  }
  if (d.active && !active && !req.body.confirm) {
    const today = T.nowLocal(getSettings().timezone).date;
    const aff = A.affectedByBlock({ dock_id: d.id, start_date: today, end_date: '9999-12-31', start_min: null, end_min: null, weekdays: null });
    if (aff.length) throw new AppError(409, 'AFETA_AGENDAMENTOS', `Há ${aff.length} agendamento(s) ativo(s) nesta doca. Trate-os antes de desativar ou confirme para manter.`, { affected: aff.map(slim) });
  }
  db.prepare('UPDATE docks SET name = ?, active = ?, hours = ? WHERE id = ?').run(name, active, hours, d.id);
  return { ok: true };
}));

// Feriados
api.get('/holidays', wrap(() => ({ holidays: db.prepare('SELECT * FROM holidays ORDER BY date').all() })));
api.post('/holidays', adminOnly, wrap((req) => {
  const { date, description } = req.body;
  if (!T.isDate(date)) throw new AppError(422, 'DATA_INVALIDA', 'Data inválida.');
  const desc = String(description || '').trim() || 'Feriado';
  const aff = A.affectedByBlock({ dock_id: null, start_date: date, end_date: date, start_min: null, end_min: null, weekdays: null });
  if (aff.length && !req.body.confirm) throw new AppError(409, 'AFETA_AGENDAMENTOS', `Este feriado atinge ${aff.length} agendamento(s).`, { affected: aff.map(slim) });
  db.transaction(() => {
    db.prepare('INSERT INTO holidays (date, description) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET description = excluded.description').run(date, desc);
    for (const b of aff) B.log(b.id, req.user, 'atingido_por_feriado', desc, null);
  })();
  return { ok: true };
}));
api.delete('/holidays/:date', adminOnly, wrap((req) => { db.prepare('DELETE FROM holidays WHERE date = ?').run(req.params.date); return { ok: true }; }));

// Bloqueios
function parseBlock(body) {
  const kind = body.kind;
  if (!['pontual', 'recorrente', 'manutencao'].includes(kind)) throw new AppError(422, 'BLOQUEIO_INVALIDO', 'Tipo de bloqueio inválido.');
  let dock_id = null;
  if (body.dock_number) { const d = db.prepare('SELECT id FROM docks WHERE number = ?').get(Number(body.dock_number)); if (!d) throw new AppError(422, 'DOCA_INVALIDA', 'Doca inválida.'); dock_id = d.id; }
  const start_date = body.start_date; const end_date = body.end_date || (kind === 'recorrente' ? '2099-12-31' : body.start_date);
  if (!T.isDate(start_date) || !T.isDate(end_date) || end_date < start_date) throw new AppError(422, 'BLOQUEIO_INVALIDO', 'Período do bloqueio inválido.');
  let start_min = null, end_min = null;
  if (body.start_time || body.end_time) {
    start_min = T.parseHm(body.start_time); end_min = T.parseHm(body.end_time);
    if (start_min == null || end_min == null || end_min <= start_min) throw new AppError(422, 'BLOQUEIO_INVALIDO', 'Faixa de horário do bloqueio inválida.');
  }
  let weekdays = null;
  if (kind === 'recorrente') {
    weekdays = (body.weekdays || []).map(Number).filter(x => x >= 0 && x <= 6);
    if (!weekdays.length) throw new AppError(422, 'BLOQUEIO_INVALIDO', 'Escolha os dias da semana do bloqueio recorrente.');
  }
  const reason = String(body.reason || '').trim();
  if (!reason) throw new AppError(422, 'MOTIVO', 'Informe o motivo do bloqueio.');
  return { kind, dock_id, start_date, end_date, start_min, end_min, weekdays, reason };
}
function slim(b) {
  return { id: b.id, protocol: b.protocol, status: b.status, date: b.date, date_br: T.brDate(b.date), start: T.hm(b.start_min), end: T.hm(b.end_min),
    dock_number: b.dock_number, company: [b.carrier, b.supplier].filter(Boolean).join(' / '), plate: b.plate };
}
api.get('/blocks', wrap(() => ({
  blocks: db.prepare('SELECT bl.*, d.number dock_number, u.name created_by_name FROM blocks bl LEFT JOIN docks d ON d.id = bl.dock_id LEFT JOIN users u ON u.id = bl.created_by WHERE bl.active = 1 ORDER BY bl.start_date DESC, bl.id DESC').all()
    .map(b => ({ ...b, weekdays: b.weekdays ? JSON.parse(b.weekdays) : null, start_time: b.start_min != null ? T.hm(b.start_min) : null, end_time: b.end_min != null ? T.hm(b.end_min) : null })),
})));
api.post('/blocks/preview', can('bloquear'), wrap((req) => ({ affected: A.affectedByBlock(parseBlock(req.body)).map(slim) })));
api.post('/blocks', can('bloquear'), wrap((req, res) => {
  const bl = parseBlock(req.body);
  const result = db.transaction(() => {
    const aff = A.affectedByBlock(bl);
    if (aff.length && !req.body.confirm) throw new AppError(409, 'AFETA_AGENDAMENTOS', `Este bloqueio atinge ${aff.length} agendamento(s). Trate-os ou confirme para aplicar mesmo assim.`, { affected: aff.map(slim) });
    const id = db.prepare('INSERT INTO blocks (dock_id, kind, start_date, end_date, start_min, end_min, weekdays, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(bl.dock_id, bl.kind, bl.start_date, bl.end_date, bl.start_min, bl.end_min, bl.weekdays ? JSON.stringify(bl.weekdays) : null, bl.reason, req.user.id, new Date().toISOString()).lastInsertRowid;
    for (const b of aff) B.log(b.id, req.user, 'mantido_em_bloqueio', bl.reason, { bloqueio: id });
    return { id, kept: aff.length };
  }).immediate();
  res.status(201);
  return result;
}));
api.delete('/blocks/:id', can('bloquear'), wrap((req) => { db.prepare('UPDATE blocks SET active = 0 WHERE id = ?').run(req.params.id); return { ok: true }; }));

// Usuários
api.get('/users', adminOnly, wrap(() => ({ users: db.prepare('SELECT id, name, username, role, active, created_at FROM users ORDER BY name').all() })));
api.post('/users', adminOnly, wrap((req, res) => {
  const { name, username, password, role } = req.body;
  if (!String(name || '').trim() || !/^[a-zA-Z0-9._-]{3,40}$/.test(username || '')) throw new AppError(422, 'USUARIO_INVALIDO', 'Informe nome e um usuário (3 a 40 letras, números, ponto, hífen ou sublinhado).');
  if (String(password || '').length < 8) throw new AppError(422, 'SENHA_FRACA', 'A senha deve ter pelo menos 8 caracteres.');
  if (!['admin', 'operador'].includes(role)) throw new AppError(422, 'PERFIL_INVALIDO', 'Perfil inválido.');
  try {
    db.prepare('INSERT INTO users (name, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(name.trim(), username, bcrypt.hashSync(password, 10), role, new Date().toISOString());
  } catch (e) { if (/UNIQUE/.test(e.message)) throw new AppError(409, 'USUARIO_EXISTE', 'Este usuário já existe.'); throw e; }
  res.status(201); return { ok: true };
}));
api.put('/users/:id', adminOnly, wrap((req) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) throw new AppError(404, 'NAO_ENCONTRADO', 'Usuário não encontrado.');
  const role = req.body.role ?? u.role; const active = req.body.active === undefined ? u.active : (req.body.active ? 1 : 0);
  if (!['admin', 'operador'].includes(role)) throw new AppError(422, 'PERFIL_INVALIDO', 'Perfil inválido.');
  if (u.role === 'admin' && (role !== 'admin' || !active)) {
    const admins = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(u.id).c;
    if (!admins) throw new AppError(409, 'ULTIMO_ADMIN', 'É preciso manter ao menos um administrador ativo.');
  }
  let hash = u.password_hash;
  if (req.body.password) { if (String(req.body.password).length < 8) throw new AppError(422, 'SENHA_FRACA', 'A senha deve ter pelo menos 8 caracteres.'); hash = bcrypt.hashSync(req.body.password, 10); }
  db.prepare('UPDATE users SET name = ?, role = ?, active = ?, password_hash = ? WHERE id = ?').run(String(req.body.name ?? u.name).trim() || u.name, role, active, hash, u.id);
  if (!active || req.body.password) db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(u.id, req.cookies.sid || '');
  return { ok: true };
}));

// Agenda
api.get('/grid', wrap((req) => {
  const s = getSettings();
  const date = T.isDate(req.query.date) ? req.query.date : T.nowLocal(s.timezone).date;
  return A.dayGrid(date, s);
}));
api.get('/week', wrap((req) => {
  const s = getSettings();
  const start = T.isDate(req.query.start) ? req.query.start : T.nowLocal(s.timezone).date;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = T.addDays(start, i);
    const g = A.dayGrid(date, s);
    days.push({
      date, weekday: T.weekday(date), holiday: g.holiday,
      docks: g.docks.map(d => {
        const c = { livre: 0, reservado: 0, bloqueado: 0, total: d.cells.length };
        for (const x of d.cells) if (c[x.status] !== undefined) c[x.status]++;
        return { number: d.number, active: d.active, ...c, bookable: d.cells.filter(x => x.bookable).length };
      }),
    });
  }
  return { start, days };
}));
api.get('/slots', wrap((req) => {
  if (!T.isDate(req.query.date)) throw new AppError(400, 'DATA_INVALIDA', 'Data inválida.');
  return A.freeSlots(req.query.date);
}));

api.get('/bookings', wrap((req) => ({ bookings: B.list(req.query) })));
api.get('/bookings.csv', can('exportar'), wrap((req, res) => {
  res.set('Content-Disposition', `attachment; filename="agendamentos-${T.nowLocal(getSettings().timezone).date}.csv"`).type('text/csv; charset=utf-8').send(B.csv(B.list(req.query)));
}));
api.get('/stats', wrap((req) => B.stats(req.query)));
api.get('/bookings/:id', wrap((req) => ({ booking: B.getBooking(Number(req.params.id)), history: B.history(Number(req.params.id)), occurrences: O.occurrencesOf(Number(req.params.id)) })));
api.post('/bookings/:id/confirm', wrap((req) => O.confirmReceipt(Number(req.params.id), req.body, req.user)));
api.post('/bookings/:id/occurrences', wrap((req, res) => { res.status(201); return { occurrence: O.addOccurrence(Number(req.params.id), req.body, req.user) }; }));

// Ocorrências e desempenho
api.get('/occurrences', wrap((req) => ({ occurrences: O.listOccurrences(req.query) })));
api.get('/occurrences.csv', can('exportar'), wrap((req, res) => {
  res.set('Content-Disposition', `attachment; filename="ocorrencias-${T.nowLocal(getSettings().timezone).date}.csv"`).type('text/csv; charset=utf-8').send(O.occurrencesCsv(O.listOccurrences(req.query)));
}));
api.post('/occurrences/:id/resolve', wrap((req) => ({ occurrence: O.resolveOccurrence(Number(req.params.id), req.body, req.user) })));
api.get('/photos/:id', wrap((req, res) => { const p = O.photo(Number(req.params.id)); res.set('Cache-Control', 'private, max-age=86400').type(p.mime).send(p.data); }));
api.get('/performance', wrap((req) => O.performance(req.query)));

// Registro de discrepância
api.get('/discrepancies', wrap((req) => DS.list(req.query)));
api.get('/discrepancies.csv', can('exportar'), wrap((req, res) => {
  res.set('Content-Disposition', `attachment; filename="discrepancias-${T.nowLocal(getSettings().timezone).date}.csv"`).type('text/csv; charset=utf-8').send(DS.csv(DS.list(req.query).reports));
}));
api.get('/discrepancies/:id', wrap((req) => ({ report: DS.get(Number(req.params.id)) })));
api.post('/discrepancies', wrap((req, res) => { res.status(201); return { report: DS.create(req.body, req.user) }; }));
api.post('/discrepancies/:id/resolve', wrap((req) => ({ report: DS.resolve(Number(req.params.id), req.body, req.user) })));
api.put('/discrepancies/:id', can('editar'), wrap((req) => ({ report: DS.update(Number(req.params.id), req.body, req.user) })));
api.post('/discrepancies/:id/status', wrap((req) => ({ report: DS.setStatus(Number(req.params.id), req.body, req.user) })));
api.post('/discrepancies/:id/updates', wrap((req, res) => { res.status(201); return { report: DS.addUpdate(Number(req.params.id), req.body, req.user) }; }));

// Destinatários e registro de e-mails (administrador)
function parseRecipient(b) {
  const name = String(b.name || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().toLowerCase();
  if (!name) throw new AppError(422, 'DEST_INVALIDO', 'Informe o nome do destinatário.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(422, 'DEST_INVALIDO', 'E-mail do destinatário inválido.');
  return { name, email, on_booking: b.on_booking ? 1 : 0, on_cancel: b.on_cancel ? 1 : 0, on_confirm: b.on_confirm ? 1 : 0, active: b.active === undefined ? 1 : (b.active ? 1 : 0) };
}
api.get('/recipients', adminOnly, wrap(() => ({ recipients: db.prepare('SELECT * FROM notification_recipients ORDER BY name').all() })));
api.post('/recipients', adminOnly, wrap((req, res) => {
  const r = parseRecipient(req.body);
  try { db.prepare('INSERT INTO notification_recipients (name, email, on_booking, on_cancel, on_confirm, active, created_at) VALUES (@name, @email, @on_booking, @on_cancel, @on_confirm, @active, @ts)').run({ ...r, ts: new Date().toISOString() }); }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new AppError(409, 'DEST_EXISTE', 'Este e-mail já está na lista.'); throw e; }
  res.status(201); return { ok: true };
}));
api.put('/recipients/:id', adminOnly, wrap((req) => {
  const r = parseRecipient(req.body);
  try { db.prepare('UPDATE notification_recipients SET name=@name, email=@email, on_booking=@on_booking, on_cancel=@on_cancel, on_confirm=@on_confirm, active=@active WHERE id=@id').run({ ...r, id: Number(req.params.id) }); }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new AppError(409, 'DEST_EXISTE', 'Este e-mail já está na lista.'); throw e; }
  return { ok: true };
}));
api.delete('/recipients/:id', adminOnly, wrap((req) => { db.prepare('DELETE FROM notification_recipients WHERE id = ?').run(Number(req.params.id)); return { ok: true }; }));
api.get('/email-log', adminOnly, wrap(() => {
  const tz = getSettings().timezone;
  return {
    smtp_configured: !!M.smtpConfig(),
    emails: db.prepare('SELECT id, event, booking_id, to_list, subject, status, attempts, last_error, created_at, sent_at FROM email_outbox ORDER BY id DESC LIMIT 100').all()
      .map(e => ({ ...e, to_list: JSON.parse(e.to_list), created_br: T.brDateTime(e.created_at, tz), sent_br: T.brDateTime(e.sent_at, tz) })),
  };
}));
api.get('/email-log/:id', adminOnly, wrap((req) => {
  const e = db.prepare('SELECT id, subject, to_list, html, photo_ids FROM email_outbox WHERE id = ?').get(Number(req.params.id));
  if (!e) throw new AppError(404, 'NAO_ENCONTRADO', 'E-mail não encontrado.');
  return { email: { id: e.id, subject: e.subject, to_list: JSON.parse(e.to_list), html: e.html, photo_count: e.photo_ids ? JSON.parse(e.photo_ids).length : 0 } };
}));
api.post('/email-log/:id/retry', adminOnly, wrap(async (req, res) => { await M.retryNow(Number(req.params.id)); res.json({ ok: true }); }));
api.post('/email-test', adminOnly, wrap(async (req, res) => {
  const to = String(req.body.to || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new AppError(422, 'EMAIL_INVALIDO', 'Informe um e-mail válido para o teste.');
  try { await M.sendTest(to); } catch (e) { throw new AppError(502, 'SMTP_FALHOU', 'Falha ao enviar: ' + e.message); }
  res.json({ ok: true });
}));
api.post('/bookings', can('criar_manual'), wrap((req, res) => { const b = B.createBooking(req.body, req.user); res.status(201); return { booking: b }; }));
api.put('/bookings/:id', can('editar'), wrap((req) => ({ booking: B.updateData(Number(req.params.id), req.body, req.user) })));
api.post('/bookings/:id/move', wrap((req) => {
  const p = perms(req.user); const b = B.getBooking(Number(req.params.id));
  const changesTime = (req.body.date && req.body.date !== b.date) || (req.body.start != null && T.parseHm(req.body.start) !== b.start_min && req.body.start !== b.start_min);
  if (changesTime && !p.reagendar) throw new AppError(403, 'SEM_PERMISSAO', 'Seu perfil não pode reagendar.');
  if (!changesTime && !p.trocar_doca) throw new AppError(403, 'SEM_PERMISSAO', 'Seu perfil não pode trocar a doca.');
  return { booking: B.move(b.id, req.body, req.user) };
}));
api.post('/bookings/:id/cancel', can('cancelar'), wrap((req) => ({ booking: B.cancel(Number(req.params.id), req.body, req.user) })));
api.post('/bookings/:id/status', wrap((req) => ({ booking: B.setStatus(Number(req.params.id), req.body, req.user) })));

app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'NAO_ENCONTRADO', message: 'Rota não encontrada.' }));

// ---------- páginas ----------
const pub = path.join(__dirname, '..', 'public');
app.use('/static', express.static(pub, { maxAge: '1h' }));
app.get('/', (req, res) => res.redirect('/agendar'));
app.get('/agendar', (req, res) => res.sendFile(path.join(pub, 'agendar.html')));
app.get('/c/:token', (req, res) => res.sendFile(path.join(pub, 'consulta.html')));
app.get(['/painel', '/painel/*resto'],(req, res) => res.sendFile(path.join(pub, 'painel.html')));
app.get('/saude', (req, res) => res.json({ ok: true }));

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  M.startWorker();
  app.listen(port, () => console.log(`Agendamento de Recebimento rodando em http://localhost:${port}  (painel: /painel · público: /agendar)`));
}

module.exports = app;
