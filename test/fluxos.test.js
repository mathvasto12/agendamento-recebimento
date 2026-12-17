// Testes de ponta a ponta da API (servidores reais + banco SQLite temporário).
// Executar: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'agrec-'));
const DB = path.join(DIR, 'teste.db');
const procs = [];

function startServer(port) {
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'src/server.js')], { env: { ...process.env, DB_PATH: DB, PORT: String(port), PUBLIC_RATE_LIMIT: '1000' }, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    p.stdout.on('data', d => { if (String(d).includes('rodando')) ok(p); });
    p.stderr.on('data', d => process.stderr.write(d));
    p.on('exit', c => no(new Error('servidor saiu ' + c)));
  });
}

function client(port) {
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, body: ct.includes('json') ? await r.json() : await r.text(), headers: r.headers };
  };
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u) };
}

const delivery = (extra = {}) => ({
  driver_name: 'João da Silva Teste', driver_phone: '(11) 98765-4321', carrier: 'Transportadora Teste Ltda', supplier: 'Fornecedor Exemplo SA',
  cnpj: '11.222.333/0001-81', email: 'contato@exemplo.com', plate: 'abc-1d23', trailer_plate: 'XYZ9876',
  invoices: '123456, 123457', volume_qty: '12', volume_unit: 'Paletes', notes: 'Teste automatizado', ...extra,
});

function localNow(offsetMin = 0) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() + offsetMin * 60000))) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

let pub, adm, op, A1 = 3101, A2 = 3102;
let day, day2; // datas futuras com vagas

before(async () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/criar-admin.js'), '--usuario', 'admin', '--nome', 'Admin Teste', '--senha', 'senhaforte1'], { env: { ...process.env, DB_PATH: DB } });
  await startServer(A1);
  await startServer(A2); // segundo processo no MESMO banco (simula vários servidores)
  pub = client(A1); adm = client(A1); op = client(A1);
  const r = await adm.post('/api/auth/login', { username: 'admin', password: 'senhaforte1' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await adm.post('/api/users', { name: 'Operador Teste', username: 'operador', password: 'operador1', role: 'operador' });
  const lo = await op.post('/api/auth/login', { username: 'operador', password: 'operador1' }); assert.equal(lo.status, 200, JSON.stringify(lo.body));
  // dias úteis completos (seg–sex), sem hoje, para o teste não depender do dia em que roda
  const all = (await pub.get('/api/public/days')).body.days;
  const days = all.filter((d, i) => i > 0 && d.weekday >= 1 && d.weekday <= 5 && d.free >= 9 * 20);
  day = days[0].date; day2 = days[1].date;
});

after(() => { for (const p of procs) p.kill(); fs.rmSync(DIR, { recursive: true, force: true }); });

async function firstSlot(date, skip = 0) {
  const a = (await pub.get('/api/public/availability?date=' + date)).body;
  return a.slots[skip];
}

test('página pública, link e QR Code respondem', async () => {
  const html = await pub.get('/agendar');
  assert.equal(html.status, 200); assert.match(html.body, /Agendamento de Recebimento/);
  const link = await adm.get('/api/public-link');
  assert.match(link.body.url, /\/agendar$/);
  const qr = await fetch(`http://127.0.0.1:${A1}/api/public-link/qr.png`, { headers: { Cookie: '' } });
  assert.equal(qr.status, 401, 'QR do painel exige login');
});

test('painel exige login', async () => {
  assert.equal((await pub.get('/api/grid')).status, 401);
  assert.equal((await pub.post('/api/auth/login', { username: 'admin', password: 'errada' })).status, 401);
});

test('validação de campos no servidor', async () => {
  const s = await firstSlot(day);
  const r = await pub.post('/api/public/bookings', { ...delivery({ driver_name: 'João', plate: '12', carrier: '', supplier: '', invoices: '', cnpj: '11.111.111/1111-11' }), date: day, start: s.start, dock_number: s.docks[0].number });
  assert.equal(r.status, 422);
  for (const k of ['driver_name', 'plate', 'carrier', 'invoices', 'cnpj']) assert.ok(r.body.fields[k], 'erro esperado em ' + k);
});

test('fluxo completo: agendar → comprovante → consulta → painel → recebimento', async () => {
  const s = await firstSlot(day);
  const dock = s.docks[0].number;
  const r = await pub.post('/api/public/bookings', { ...delivery(), date: day, start: s.start, dock_number: dock });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const rc = r.body.receipt;
  assert.match(rc.protocol, /^AR\d{6}-[A-Z0-9]{5}$/);
  assert.equal(rc.plate, 'ABC1D23'); assert.deepEqual(rc.invoices, ['123456', '123457']); assert.equal(rc.dock_number, dock);

  // vaga some da disponibilidade pública, sem expor dados da entrega
  const av = await firstSlot(day);
  const same = (await pub.get('/api/public/availability?date=' + day)).body.slots.find(x => x.start === s.start);
  assert.ok(!same || !same.docks.some(d => d.number === dock));
  assert.ok(!JSON.stringify(av).includes('Transportadora Teste'));

  // link privado
  const c = await pub.get('/api/public/bookings/' + rc.token);
  assert.equal(c.status, 200); assert.equal(c.body.receipt.protocol, rc.protocol);
  assert.equal((await pub.get('/c/' + rc.token)).status, 200);
  assert.equal((await pub.get('/api/public/bookings/tokeninvalido')).status, 404);
  const qr = await fetch(`http://127.0.0.1:${A1}/api/public/bookings/${rc.token}/qr.png`);
  assert.equal(qr.headers.get('content-type'), 'image/png');

  // localizar no painel (grade + filtros)
  const g = (await op.get('/api/grid?date=' + day)).body;
  const cell = g.docks.find(d => d.number === dock).cells.find(x => x.start === s.start);
  assert.equal(cell.status, 'reservado'); assert.equal(cell.booking.protocol, rc.protocol);
  for (const q of [`protocol=${rc.protocol}`, 'nf=123457', 'plate=ABC1D23', 'company=fornecedor exemplo', `dock=${dock}&date_from=${day}&date_to=${day}`]) {
    const l = (await op.get('/api/bookings?' + q)).body.bookings;
    assert.ok(l.some(b => b.protocol === rc.protocol), 'filtro ' + q);
  }
  const id = cell.booking.id;

  // registrar andamento
  const t0 = Date.now() - 50 * 60000;
  let st = await op.post(`/api/bookings/${id}/status`, { status: 'Chegou ao CD', at: new Date(t0).toISOString() });
  assert.equal(st.status, 200); assert.ok(st.body.booking.arrived_at);
  st = await op.post(`/api/bookings/${id}/status`, { status: 'Em recebimento', at: new Date(t0 + 10 * 60000).toISOString() });
  assert.equal(st.body.booking.wait_min, 10);
  assert.equal((await op.post(`/api/bookings/${id}/status`, { status: 'Concluído' })).body.error, 'USE_CONFIRMACAO', 'concluir exige a confirmação');
  const loc = st.body.booking;
  st = await op.post(`/api/bookings/${id}/confirm`, { arrived_at: loc.arrived_local, receiving_start_at: loc.receiving_start_local, receiving_end_at: localNow() , received_by: 'Carlos Conferente' });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  st = { body: st.body };
  assert.equal(st.body.booking.status, 'Concluído');
  assert.equal(st.body.booking.received_by, 'Carlos Conferente');
  assert.ok(st.body.booking.receiving_min >= 38 && st.body.booking.receiving_min <= 41, String(st.body.booking.receiving_min));
  assert.equal((await op.post(`/api/bookings/${id}/status`, { status: 'Não compareceu' })).status, 409, 'transição inválida bloqueada');

  // consulta pública mostra status e o histórico registra usuário
  assert.equal((await pub.get('/api/public/bookings/' + rc.token)).body.receipt.status, 'Concluído');
  const det = (await adm.get('/api/bookings/' + id)).body;
  assert.ok(det.history.filter(h => h.action === 'status').every(h => h.user_name === 'Operador Teste'));

  // indicadores e CSV
  const stats = (await adm.get(`/api/stats?date_from=${day}&date_to=${day}`)).body;
  assert.ok(stats.by_status['Concluído'] >= 1); assert.ok(stats.volume.Paletes >= 12); assert.ok(stats.occupancy.pct > 0);
  const csv = await adm.get(`/api/bookings.csv?protocol=${rc.protocol}`);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.equal(csv.body.trim().split('\r\n').length, 2); assert.match(csv.body, new RegExp(rc.protocol));
});

test('20 tentativas simultâneas na mesma vaga (2 processos) → só 1 reserva', async () => {
  const s = await firstSlot(day, 1);
  const dock = s.docks[0].number;
  const a = client(A1), b = client(A2);
  const tries = Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).post('/api/public/bookings', { ...delivery({ plate: 'CON' + (1000 + i) }), date: day, start: s.start, dock_number: dock }));
  const res = await Promise.all(tries);
  const ok = res.filter(r => r.status === 201), conflict = res.filter(r => r.status === 409);
  assert.equal(ok.length, 1, 'exatamente uma reserva confirmada');
  assert.equal(conflict.length, 19);
  assert.ok(conflict.every(r => r.body.error === 'VAGA_INDISPONIVEL'));
  const l = (await adm.get(`/api/bookings?date_from=${day}&date_to=${day}&dock=${dock}`)).body.bookings.filter(x => x.start_min === s.start && x.status !== 'Cancelado');
  assert.equal(l.length, 1);
});

test('garantia no banco: unidades sobrepostas são rejeitadas pelo SQLite', () => {
  const out = execFileSync(process.execPath, ['-e', `
    const Database = require('better-sqlite3'); const db = new Database(process.env.DB_PATH);
    const u = db.prepare("SELECT * FROM booking_units LIMIT 1").get();
    try { db.prepare('INSERT INTO booking_units (booking_id, dock_id, date, unit) VALUES (?,?,?,?)').run(u.booking_id, u.dock_id, u.date, u.unit); console.log('INSERIU'); }
    catch (e) { console.log(e.code); }`], { env: { ...process.env, DB_PATH: DB }, cwd: ROOT }).toString().trim();
  assert.equal(out, 'SQLITE_CONSTRAINT_PRIMARYKEY');
});

test('reagendamento e troca de doca: atômico, com histórico e motivo', async () => {
  const s = await firstSlot(day, 2);
  const [d1, d2] = s.docks.map(d => d.number);
  const created = (await adm.post('/api/bookings', { ...delivery({ plate: 'REA1B23' }), date: day, start: s.start, dock_number: d1 })).body.booking;
  assert.equal(created.source, 'manual');

  assert.equal((await adm.post(`/api/bookings/${created.id}/move`, { date: day2, start: s.start })).status, 422, 'motivo obrigatório');

  // tentativa para vaga ocupada falha e preserva o original
  const s2 = await firstSlot(day2, 0);
  const blocker = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'OCU1P00' }), date: day2, start: s2.start, dock_number: s2.docks[0].number })).body.receipt;
  const fail = await adm.post(`/api/bookings/${created.id}/move`, { date: day2, start: s2.start, dock_number: blocker.dock_number, reason: 'Teste de conflito' });
  assert.equal(fail.status, 409);
  let cur = (await adm.get('/api/bookings/' + created.id)).body.booking;
  assert.equal(cur.date, day); assert.equal(cur.start_min, s.start); assert.equal(cur.dock_number, d1);
  const g0 = (await adm.get('/api/grid?date=' + day)).body;
  assert.equal(g0.docks.find(d => d.number === d1).cells.find(c => c.start === s.start).booking.id, created.id, 'horário original continua ocupado');

  // reagendamento válido
  const s3 = await firstSlot(day2, 1);
  const ok = await adm.post(`/api/bookings/${created.id}/move`, { date: day2, start: s3.start, dock_number: s3.docks[0].number, reason: 'Fornecedor pediu outro dia' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const g1 = (await adm.get('/api/grid?date=' + day)).body;
  assert.equal(g1.docks.find(d => d.number === d1).cells.find(c => c.start === s.start).status, 'livre', 'janela antiga liberada');

  // troca de doca no mesmo horário
  cur = ok.body.booking;
  const free = (await adm.get('/api/grid?date=' + day2)).body.docks.find(d => d.number !== cur.dock_number && d.cells.find(c => c.start === cur.start_min && c.status === 'livre'));
  const sw = await op.post(`/api/bookings/${created.id}/move`, { dock_number: free.number, reason: 'Doca com empilhadeira disponível' });
  assert.equal(sw.status, 200); assert.equal(sw.body.booking.dock_number, free.number);

  const h = (await adm.get('/api/bookings/' + created.id)).body.history;
  const actions = h.map(x => x.action);
  assert.ok(actions.includes('reagendamento_troca_doca') || actions.includes('reagendamento'));
  assert.ok(actions.includes('troca_doca'));
  assert.ok(h.filter(x => x.action !== 'criacao').every(x => x.reason && x.user_name && x.created_at));
  void d2;
});

test('cancelamento libera a janela e exige motivo', async () => {
  const s = await firstSlot(day, 3);
  const dock = s.docks[0].number;
  const rc = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'CAN1C00' }), date: day, start: s.start, dock_number: dock })).body.receipt;
  const id = (await adm.get('/api/bookings?protocol=' + rc.protocol)).body.bookings[0].id;
  assert.equal((await op.post(`/api/bookings/${id}/cancel`, {})).status, 422);
  const c = await op.post(`/api/bookings/${id}/cancel`, { reason: 'Carga não ficou pronta' });
  assert.equal(c.status, 200); assert.equal(c.body.booking.status, 'Cancelado');
  const again = (await pub.get('/api/public/availability?date=' + day)).body.slots.find(x => x.start === s.start);
  assert.ok(again.docks.some(d => d.number === dock), 'vaga voltou a ficar disponível');
  // nova reserva na mesma vaga funciona
  assert.equal((await pub.post('/api/public/bookings', { ...delivery({ plate: 'CAN2C00' }), date: day, start: s.start, dock_number: dock })).status, 201);
  const h = (await adm.get('/api/bookings/' + id)).body.history.find(x => x.action === 'cancelamento');
  assert.equal(h.reason, 'Carga não ficou pronta'); assert.equal(h.user_name, 'Operador Teste');
});

test('bloqueios: mostra afetados antes, respeita permissões, retira janelas da oferta', async () => {
  const s = await firstSlot(day2, 2);
  const dock = s.docks[0].number;
  const rc = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'BLQ1B00' }), date: day2, start: s.start, dock_number: dock })).body.receipt;
  const block = { kind: 'manutencao', dock_number: dock, start_date: day2, reason: 'Manutenção da niveladora' };

  assert.equal((await op.post('/api/blocks', block)).status, 403, 'operador sem permissão de bloquear');

  const prev = await adm.post('/api/blocks/preview', block);
  assert.ok(prev.body.affected.some(a => a.protocol === rc.protocol));
  const first = await adm.post('/api/blocks', block);
  assert.equal(first.status, 409); assert.equal(first.body.error, 'AFETA_AGENDAMENTOS');
  assert.equal((await adm.get('/api/blocks')).body.blocks.length, 0, 'nada aplicado antes de tratar/confirmar');

  // tratar: reagendar o afetado para outra doca/horário, depois aplicar
  for (const a of first.body.affected) {
    const other = (await pub.get('/api/public/availability?date=' + day2)).body.slots.find(x => x.docks.some(d => d.number !== dock));
    const mv = await adm.post(`/api/bookings/${a.id}/move`, { date: day2, start: other.start, dock_number: other.docks.find(d => d.number !== dock).number, reason: 'Doca em manutenção' });
    assert.equal(mv.status, 200);
  }
  assert.equal((await adm.post('/api/blocks/preview', block)).body.affected.length, 0, 'nada mais afetado');
  const applied = await adm.post('/api/blocks', block);
  assert.equal(applied.status, 201, JSON.stringify(applied.body));

  const av = (await pub.get('/api/public/availability?date=' + day2)).body;
  assert.ok(av.slots.every(x => !x.docks.some(d => d.number === dock)), 'doca bloqueada não aparece no dia');
  const g = (await adm.get('/api/grid?date=' + day2)).body;
  assert.ok(g.docks.find(d => d.number === dock).cells.filter(c => c.status !== 'reservado').every(c => c.status === 'bloqueado'));
  const tryB = await pub.post('/api/public/bookings', { ...delivery({ plate: 'BLQ2B00' }), date: day2, start: s.start, dock_number: dock });
  assert.equal(tryB.status, 409); assert.equal(tryB.body.error, 'BLOQUEADO');

  // bloqueio recorrente de horário em todas as docas + aplicar mantendo afetados
  const s5 = await firstSlot(day, 4);
  const keep = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'REC1R00' }), date: day, start: s5.start, dock_number: s5.docks[0].number })).body.receipt;
  const wd = new Date(day + 'T12:00:00Z').getUTCDay();
  const rec = { kind: 'recorrente', start_date: day, weekdays: [wd], start_time: `${String(Math.floor(s5.start / 60)).padStart(2, '0')}:${String(s5.start % 60).padStart(2, '0')}`, end_time: `${String(Math.floor(s5.end / 60)).padStart(2, '0')}:${String(s5.end % 60).padStart(2, '0')}`, reason: 'Troca de turno' };
  const r1 = await adm.post('/api/blocks', rec);
  assert.equal(r1.status, 409); assert.ok(r1.body.affected.some(a => a.protocol === keep.protocol));
  const r2 = await adm.post('/api/blocks', { ...rec, confirm: true });
  assert.equal(r2.status, 201); assert.ok(r2.body.kept >= 1);
  const g2 = (await adm.get('/api/grid?date=' + day)).body;
  assert.ok(g2.docks.some(d => d.cells.some(c => c.blockedBooking)), 'reserva mantida aparece com alerta');
  const nextWeek = new Date(Date.parse(day + 'T12:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
  const g3 = (await adm.get('/api/grid?date=' + nextWeek)).body;
  assert.ok(g3.docks.every(d => d.cells.filter(c => c.start === s5.start).every(c => c.status === 'bloqueado' || c.status === 'reservado')), 'recorrência vale na semana seguinte');
});

test('regras: antecedência, limite de dias, feriado e doca desativada', async () => {
  const cfg = (await pub.get('/api/public/config')).body;
  const far = new Date(Date.parse(cfg.today + 'T12:00:00Z') + (cfg.max_days_ahead + 3) * 864e5).toISOString().slice(0, 10);
  const r = await pub.post('/api/public/bookings', { ...delivery(), date: far, start: '08:00', dock_number: 1 });
  assert.equal(r.status, 409); assert.ok(['LIMITE_DIAS', 'FORA_DO_HORARIO'].includes(r.body.error));
  const past = await pub.post('/api/public/bookings', { ...delivery(), date: '2020-01-06', start: '08:00', dock_number: 1 });
  assert.equal(past.status, 409);
  const fora = await pub.post('/api/public/bookings', { ...delivery(), date: day, start: '03:00', dock_number: 1 });
  assert.equal(fora.body.error, 'FORA_DO_HORARIO');

  // feriado
  const hd = (await pub.get('/api/public/days')).body.days.filter(d => d.free > 0 && d.date > day2)[1].date;
  assert.equal((await adm.post('/api/holidays', { date: hd, description: 'Feriado de teste' })).status, 200);
  assert.equal((await pub.get('/api/public/availability?date=' + hd)).body.slots.length, 0);
  assert.equal((await pub.post('/api/public/bookings', { ...delivery(), date: hd, start: '08:00', dock_number: 1 })).body.error, 'FERIADO');

  // doca desativada
  const docks = (await adm.get('/api/docks')).body.docks;
  const d20 = docks.find(d => d.number === 20);
  assert.equal((await adm.put('/api/docks/' + d20.id, { active: false, confirm: true })).status, 200);
  assert.ok((await pub.get('/api/public/availability?date=' + day2)).body.slots.every(x => !x.docks.some(d => d.number === 20)));
  await adm.put('/api/docks/' + d20.id, { active: true });

  // parâmetros editáveis só pelo admin
  assert.equal((await op.put('/api/settings', { min_advance_hours: 0 })).status, 403);
  assert.equal((await adm.put('/api/settings', { slot_minutes: 7 })).status, 422);
  assert.equal((await adm.put('/api/settings', { max_days_ahead: 45, min_advance_hours: 4 })).status, 200);
  const c2 = (await pub.get('/api/public/config')).body;
  assert.equal(c2.max_days_ahead, 45); assert.equal(c2.min_advance_hours, 4);
  await adm.put('/api/settings', { max_days_ahead: 30, min_advance_hours: 2 });
});

test('mudança na duração das janelas não permite sobreposição com reservas antigas', async () => {
  const s = await firstSlot(day2, 3); // janela de 60 min já existente
  const dock = s.docks[0].number;
  assert.equal((await pub.post('/api/public/bookings', { ...delivery({ plate: 'DUR1D00' }), date: day2, start: s.start, dock_number: dock })).status, 201);
  await adm.put('/api/settings', { slot_minutes: 30 });
  const half = s.start + 30; // janela de 30 min dentro da reserva de 60
  const r = await pub.post('/api/public/bookings', { ...delivery({ plate: 'DUR2D00' }), date: day2, start: half, dock_number: dock });
  await adm.put('/api/settings', { slot_minutes: 60 });
  assert.equal(r.status, 409); assert.equal(r.body.error, 'VAGA_INDISPONIVEL');
});

// ---------------- e-mails, confirmação, ocorrências e desempenho ----------------
const { SMTPServer } = require('smtp-server');
const { simpleParser } = require('mailparser');
const inbox = [];
const PHOTO = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function waitMail(pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const m = inbox.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 150)); }
  return null;
}

test('e-mails automáticos para a lista configurável (agendamento, cancelamento, confirmação com ocorrências e fotos)', async (t) => {
  const smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], logger: false,
    onData(stream, session, cb) { simpleParser(stream).then(m => { inbox.push({ to: session.envelope.rcptTo.map(r => r.address), subject: m.subject, text: m.text, attachments: m.attachments }); cb(); }); } });
  await new Promise(r => smtp.listen(2526, '127.0.0.1', r));
  t.after(() => smtp.close());

  assert.equal((await op.get('/api/recipients')).status, 403, 'só o admin gerencia destinatários');
  assert.equal((await adm.put('/api/settings', { smtp: { host: '127.0.0.1', port: 2526, secure: false, user: '', pass: '', from: 'agenda@cd-teste.com.br' } })).status, 200);
  assert.equal((await adm.post('/api/recipients', { name: 'Gerente CD', email: 'gerente@cd-teste.com.br', on_booking: true, on_cancel: true, on_confirm: true })).status, 201);
  assert.equal((await adm.post('/api/recipients', { name: 'Compras', email: 'compras@cd-teste.com.br', on_booking: true, on_cancel: false, on_confirm: true })).status, 201);
  assert.equal((await adm.post('/api/recipients', { name: 'Duplicado', email: 'GERENTE@cd-teste.com.br', on_booking: true })).status, 409);
  const rs = (await adm.get('/api/recipients')).body.recipients;
  // alterar: compras passa a NÃO receber confirmação
  const compras = rs.find(r => r.email === 'compras@cd-teste.com.br');
  assert.equal((await adm.put('/api/recipients/' + compras.id, { ...compras, on_confirm: false })).status, 200);

  // teste de envio
  assert.equal((await adm.post('/api/email-test', { to: 'admin@cd-teste.com.br' })).status, 200);
  assert.ok(await waitMail(m => /Teste/.test(m.subject)));

  // 1) novo agendamento
  const s = await firstSlot(day2, 4);
  const rc = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'MAI1L00' }), date: day2, start: s.start, dock_number: s.docks[0].number })).body.receipt;
  const m1 = await waitMail(m => m.subject.includes(rc.protocol) && /Novo agendamento/.test(m.subject));
  assert.ok(m1, 'e-mail de agendamento');
  assert.deepEqual(m1.to.sort(), ['compras@cd-teste.com.br', 'gerente@cd-teste.com.br']);
  assert.match(m1.text, /123457/); assert.match(m1.text, /ABC-1D23|MAI-1L00/);

  // 2) cancelamento — só para quem marcou "cancelamento"
  const id1 = (await adm.get('/api/bookings?protocol=' + rc.protocol)).body.bookings[0].id;
  await op.post(`/api/bookings/${id1}/cancel`, { reason: 'Fornecedor sem carga' });
  const m2 = await waitMail(m => m.subject.includes(rc.protocol) && /Cancelamento/.test(m.subject));
  assert.ok(m2); assert.deepEqual(m2.to, ['gerente@cd-teste.com.br']); assert.match(m2.text, /Fornecedor sem carga/);

  // 3) confirmação com ocorrência e foto
  const s2 = await firstSlot(day2, 5);
  const rc2 = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'CNF1R00' }), date: day2, start: s2.start, dock_number: s2.docks[0].number })).body.receipt;
  const id2 = (await adm.get('/api/bookings?protocol=' + rc2.protocol)).body.bookings[0].id;
  const base = { arrived_at: localNow(-90), receiving_start_at: localNow(-70), receiving_end_at: localNow(-20) };
  // validações
  let r = await op.post(`/api/bookings/${id2}/confirm`, { ...base });
  assert.equal(r.status, 422); assert.equal(r.body.error, 'NOME_OBRIGATORIO', 'nome do conferente é obrigatório');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: '  ' });
  assert.equal(r.body.error, 'NOME_OBRIGATORIO');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, receiving_start_at: localNow(-100), received_by: 'Ana Conferente' });
  assert.equal(r.body.error, 'ORDEM');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, receiving_end_at: localNow(120), received_by: 'Ana Conferente' });
  assert.equal(r.body.error, 'HORA_FUTURA');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: 'Ana Conferente', has_occurrence: true, occurrences: [] });
  assert.equal(r.status, 422);
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: 'Ana Conferente', occurrences: [{ type: 'Inexistente', description: 'abcdef' }] });
  assert.equal(r.body.error, 'OCORRENCIA_INVALIDA');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: 'Ana Conferente', occurrences: [{ type: 'Qualidade não conforme', description: 'x' }] });
  assert.equal(r.status, 422, 'descrição obrigatória');
  assert.equal((await adm.get('/api/bookings/' + id2)).body.booking.status, 'Agendado', 'nada gravado nas tentativas inválidas');

  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: 'Ana Conferente', has_occurrence: true, occurrences: [
    { type: 'Qualidade não conforme', description: 'Palete 2 com caixas úmidas e mofo aparente.', photos: [PHOTO, PHOTO] },
    { type: 'Discrepância de quantidade (falta)', description: 'NF indica 40 caixas, recebidas 36.' },
  ] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.booking.status, 'Concluído'); assert.equal(r.body.booking.received_by, 'Ana Conferente');
  assert.equal(r.body.booking.wait_min, 20); assert.equal(r.body.booking.receiving_min, 50);
  assert.equal(r.body.occurrences.length, 2); assert.equal(r.body.occurrences[0].photos.length, 2);

  const m3 = await waitMail(m => m.subject.includes(rc2.protocol) && /Recebimento confirmado/.test(m.subject));
  assert.ok(m3, 'e-mail de confirmação');
  assert.deepEqual(m3.to, ['gerente@cd-teste.com.br'], 'compras foi retirado da confirmação');
  assert.match(m3.subject, /2 ocorrência/); assert.match(m3.text, /Ana Conferente/); assert.match(m3.text, /Qualidade não conforme/);
  assert.equal(m3.attachments.length, 2, 'fotos anexadas');
  await new Promise(r => setTimeout(r, 800));
  assert.equal(inbox.filter(m => m.subject.includes(rc.protocol) && /Novo agendamento/.test(m.subject)).length, 1, 'sem e-mail duplicado entre os 2 servidores');

  // foto acessível só com login
  const photoId = r.body.occurrences[0].photos[0].id;
  assert.equal((await pub.get('/api/photos/' + photoId)).status, 401);
  const ph = await fetch(`http://127.0.0.1:${A1}/api/photos/${photoId}`, { headers: { Cookie: '' } });
  assert.equal(ph.status, 401);

  // correção exige motivo e não reenvia e-mail
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, received_by: 'Ana Conferente' });
  assert.equal(r.body.error, 'MOTIVO');
  r = await op.post(`/api/bookings/${id2}/confirm`, { ...base, receiving_end_at: localNow(-10), received_by: 'Ana Conferente', reason: 'Horário de fim digitado errado' });
  assert.equal(r.status, 200); assert.equal(r.body.booking.receiving_min, 60);

  // ocorrência posterior + tratativa
  r = await op.post(`/api/bookings/${id2}/occurrences`, { type: 'Avaria / produto danificado', description: 'Avaria encontrada na conferência.', photos: [PHOTO] });
  assert.equal(r.body.error, 'NOME_OBRIGATORIO');
  r = await op.post(`/api/bookings/${id2}/occurrences`, { type: 'Avaria / produto danificado', description: 'Avaria encontrada na conferência.', photos: [PHOTO], reported_by: 'Bruno Conferente' });
  assert.equal(r.status, 201);
  const rv = await op.post(`/api/occurrences/${r.body.occurrence.id}/resolve`, { resolution: 'Fornecedor emitirá NF de devolução.' });
  assert.equal(rv.body.occurrence.status, 'Tratada');

  // base de ocorrências, CSV e desempenho
  const list = (await op.get(`/api/occurrences?date_from=${day2}&date_to=${day2}`)).body.occurrences;
  assert.equal(list.filter(o => o.booking_id === id2).length, 3);
  assert.equal((await op.get(`/api/occurrences?date_from=${day2}&date_to=${day2}&status=Aberta`)).body.occurrences.filter(o => o.booking_id === id2).length, 2);
  const csv = await adm.get(`/api/occurrences.csv?date_from=${day2}&date_to=${day2}`);
  assert.match(csv.body, /Qualidade não conforme/); assert.match(csv.body, /Bruno Conferente/);
  const perf = (await op.get(`/api/performance?date_from=${day}&date_to=${day2}`)).body;
  assert.ok(perf.totals.done >= 2); assert.ok(perf.totals.occurrences >= 3);
  assert.equal(perf.by_type.find(x => x.type === 'Qualidade não conforme').count >= 1, true);
  assert.ok(perf.rates.occ_pct > 0); assert.ok(perf.times.avg_receiving_min > 0);
  assert.ok(perf.by_company.some(c => c.occurrences >= 3));
  const bcsv = await adm.get(`/api/bookings.csv?protocol=${rc2.protocol}`);
  assert.match(bcsv.body, /Ana Conferente;3/);

  // registro de e-mails
  const log = (await adm.get('/api/email-log')).body;
  assert.ok(log.smtp_configured); assert.ok(log.emails.filter(e => e.status === 'enviado').length >= 3);
  assert.equal(log.emails.filter(e => e.event === 'confirmacao' && e.booking_id === id2).length, 1, 'correção não gera novo e-mail');
});

test('e-mail fica na fila se o SMTP cair e é reenviado depois', async () => {
  await adm.put('/api/settings', { smtp: { host: '127.0.0.1', port: 2599, secure: false, from: 'agenda@cd-teste.com.br' } });
  const s = await firstSlot(day2, 6);
  const rc = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'FIL1A00' }), date: day2, start: s.start, dock_number: s.docks[0].number })).body.receipt;
  assert.ok(rc, 'agendamento não depende do e-mail');
  let e;
  for (let i = 0; i < 40; i++) { e = (await adm.get('/api/email-log')).body.emails.find(x => x.subject.includes(rc.protocol)); if (e && e.status === 'falhou') break; await new Promise(r => setTimeout(r, 200)); }
  assert.equal(e.status, 'falhou');
  const smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], logger: false, onData(st, se, cb) { simpleParser(st).then(m => { inbox.push({ to: se.envelope.rcptTo.map(r => r.address), subject: m.subject }); cb(); }); } });
  await new Promise(r => smtp.listen(2599, '127.0.0.1', r));
  assert.equal((await adm.post(`/api/email-log/${e.id}/retry`)).status, 200);
  assert.ok(await waitMail(m => m.subject.includes(rc.protocol)), 'reenviado');
  smtp.close();
});

test('registro de discrepância: validação, nome obrigatório, tipos automáticos, filtros, CSV e tratativa', async () => {
  const base = { supplier: 'Alimentos Bom Grão', invoice: '998877', order_number: 'PC-4501', volume_qty: '10', volume_unit: 'Paletes', invoice_total: '12.345,67' };
  const items = [
    { item_received: 'ARROZ 5KG', item_invoice: 'ARROZ 5KG', qty_received: '36', qty_invoice: '40' },         // falta
    { item_received: 'FEIJAO 1KG', item_invoice: 'FEIJAO 1KG', qty_received: '22', qty_invoice: '20' },       // sobra
    { item_received: 'ACUCAR CRISTAL 1KG', item_invoice: 'ACUCAR REFINADO 1KG', qty_received: '50', qty_invoice: '50' }, // item trocado
  ];
  let r = await op.post('/api/discrepancies', { ...base, items });
  assert.equal(r.status, 422); assert.ok(r.body.fields.reported_by, 'nome do colaborador obrigatório');
  r = await op.post('/api/discrepancies', { reported_by: 'Paulo Conferente', items: [] });
  for (const k of ['supplier', 'invoice', 'order_number', 'volume_qty', 'volume_unit', 'invoice_total', 'items']) assert.ok(r.body.fields[k], 'erro esperado em ' + k);
  r = await op.post('/api/discrepancies', { ...base, reported_by: 'Paulo Conferente', items: [{ item_received: 'X', item_invoice: 'x', qty_received: '5', qty_invoice: '5' }] });
  assert.equal(r.status, 422); assert.ok(r.body.item_errors[0].item_received, 'linha sem divergência é recusada');
  r = await op.post('/api/discrepancies', { ...base, reported_by: 'Paulo Conferente', items: [{ item_received: '', item_invoice: 'A', qty_received: '-1', qty_invoice: '2' }] });
  assert.ok(r.body.item_errors[0].item_received && r.body.item_errors[0].qty_received);
  assert.equal((await op.post('/api/discrepancies', { ...base, booking_protocol: 'AR000000-XXXXX', reported_by: 'Paulo Conferente', items })).body.fields.booking_protocol, 'Protocolo não encontrado.');

  // vinculado a um agendamento
  const s = await firstSlot(day2, 7);
  const rc = (await pub.post('/api/public/bookings', { ...delivery({ plate: 'DIS1C00' }), date: day2, start: s.start, dock_number: s.docks[0].number })).body.receipt;
  r = await op.post('/api/discrepancies', { ...base, booking_protocol: rc.protocol.toLowerCase(), reported_by: 'Paulo Conferente', notes: 'Conferência cega', items });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const d = r.body.report;
  assert.equal(d.invoice_total, 12345.67); assert.equal(d.booking_protocol, rc.protocol); assert.equal(d.reported_by, 'Paulo Conferente');
  assert.deepEqual(d.items.map(i => i.kinds.join('+')), ['Falta', 'Sobra', 'Item divergente']);
  assert.deepEqual(d.items.map(i => i.diff), [-4, 2, 0]);
  assert.deepEqual(d.count, { falta: 1, sobra: 1, divergente: 1 });
  const bid = (await adm.get('/api/bookings?protocol=' + rc.protocol)).body.bookings[0].id;
  assert.ok((await adm.get('/api/bookings/' + bid)).body.history.some(h => h.action === 'discrepancia'), 'aparece no histórico da entrega');

  // filtros
  const today = (await pub.get('/api/public/config')).body.today;
  for (const q of ['supplier=bom grão', 'invoice=9988', 'order_number=PC-45', 'item=refinado', 'status=Aberta', `date_from=${today}&date_to=${today}`]) {
    assert.ok((await op.get('/api/discrepancies?' + q)).body.reports.some(x => x.id === d.id), 'filtro ' + q);
  }
  assert.equal((await op.get('/api/discrepancies?supplier=inexistente')).body.reports.length, 0);
  const sum = (await op.get('/api/discrepancies?invoice=998877')).body.summary;
  assert.equal(sum.reports, 1); assert.equal(sum.invoice_total, 12345.67); assert.equal(sum.items, 3);

  // CSV: uma linha por item
  const csv = await adm.get('/api/discrepancies.csv?invoice=998877');
  const lines = csv.body.trim().split('\r\n');
  assert.equal(lines.length, 4); assert.match(lines[1], /12345,67/); assert.match(csv.body, /ACUCAR REFINADO 1KG;50;50;0;Item divergente/);

  // tratativa
  assert.equal((await op.post(`/api/discrepancies/${d.id}/resolve`, {})).status, 422);
  r = await op.post(`/api/discrepancies/${d.id}/resolve`, { resolution: 'Fornecedor emitirá NF complementar.' });
  assert.equal(r.body.report.status, 'Tratada'); assert.equal(r.body.report.resolved_by, 'Operador Teste');
});

test('discrepância: atualizar registro (edição, situação, responsável, atualizações e histórico)', async () => {
  const base = { supplier: 'Bebidas Serra Azul', invoice: '445566', order_number: 'PC-9001', volume_qty: '8', volume_unit: 'Caixas', invoice_total: '5.000,00', reported_by: 'Rita Conferente',
    items: [{ item_received: 'AGUA 500ML', item_invoice: 'AGUA 500ML', qty_received: '90', qty_invoice: '100' }] };
  const id = (await op.post('/api/discrepancies', base)).body.report.id;

  // edição: exige motivo e nome; registra o que mudou
  let r = await op.put('/api/discrepancies/' + id, { ...base, invoice_total: '5.250,00' });
  assert.equal(r.status, 422);
  r = await op.put('/api/discrepancies/' + id, { ...base, invoice_total: '5.250,00', reason: 'Valor da NF corrigido' });
  assert.equal(r.body.error, 'NOME_OBRIGATORIO');
  r = await op.put('/api/discrepancies/' + id, { ...base, reason: 'nada', updated_by: 'Rita Conferente' });
  assert.equal(r.body.error, 'SEM_MUDANCA');
  r = await op.put('/api/discrepancies/' + id, { ...base, invoice_total: '5.250,00', reason: 'Recontagem', updated_by: 'Rita Conferente',
    items: [{ item_received: 'AGUA 500ML', item_invoice: 'AGUA 500ML', qty_received: '92', qty_invoice: '100' }, { item_received: 'SUCO 1L', item_invoice: 'SUCO 1L', qty_received: '0', qty_invoice: '12' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  let d = r.body.report;
  assert.equal(d.invoice_total, 5250); assert.equal(d.items.length, 2); assert.equal(d.updated_by, 'Rita Conferente');
  const ed = d.history.find(h => h.action === 'edicao');
  assert.equal(ed.text, 'Recontagem'); assert.deepEqual(ed.details['Valor total da NF'], { de: 5000, para: 5250 });
  assert.equal(ed.details.Itens.removidos.length, 1); assert.equal(ed.details.Itens.incluidos.length, 2);
  assert.equal(ed.user_name, 'Operador Teste');

  // situação + responsável
  r = await op.post(`/api/discrepancies/${id}/status`, { status: 'Em tratativa', owner: 'Compras - Lucas', updated_by: 'Rita Conferente' });
  assert.equal(r.body.report.status, 'Em tratativa'); assert.equal(r.body.report.owner, 'Compras - Lucas');
  assert.equal((await op.post(`/api/discrepancies/${id}/status`, { status: 'Tratada', updated_by: 'Lucas' })).body.error, 'MOTIVO', 'tratada exige tratativa');
  assert.equal((await op.post(`/api/discrepancies/${id}/status`, { status: 'Status inválido', updated_by: 'Lucas' })).status, 422);
  assert.equal((await op.get('/api/discrepancies?status=Em tratativa&owner=lucas')).body.reports.filter(x => x.id === id).length, 1);

  // atualizações de acompanhamento
  assert.equal((await op.post(`/api/discrepancies/${id}/updates`, { text: '', updated_by: 'Lucas Compras' })).status, 422);
  r = await op.post(`/api/discrepancies/${id}/updates`, { text: 'Fornecedor contatado, enviará NF complementar.', updated_by: 'Lucas Compras' });
  assert.equal(r.status, 201); assert.equal(r.body.report.history[0].action, 'atualizacao'); assert.equal(r.body.report.history[0].author, 'Lucas Compras');

  r = await op.post(`/api/discrepancies/${id}/status`, { status: 'Tratada', note: 'NF complementar recebida.', updated_by: 'Lucas Compras' });
  d = r.body.report;
  assert.equal(d.status, 'Tratada'); assert.equal(d.resolution, 'NF complementar recebida.'); assert.equal(d.resolved_by, 'Lucas Compras');
  // reabrir exige motivo
  assert.equal((await op.post(`/api/discrepancies/${id}/status`, { status: 'Aberta', updated_by: 'Lucas Compras' })).body.error, 'MOTIVO');
  r = await op.post(`/api/discrepancies/${id}/status`, { status: 'Aberta', note: 'NF complementar com valor errado', updated_by: 'Lucas Compras' });
  assert.equal(r.body.report.status, 'Aberta'); assert.equal(r.body.report.resolved_by, null);
  assert.deepEqual(r.body.report.history.map(h => h.action), ['status', 'status', 'atualizacao', 'status', 'edicao', 'criacao']);

  // permissões: operador sem "editar" não edita, mas atualiza situação
  await adm.put('/api/settings', { operator_permissions: { criar_manual: true, editar: false, reagendar: true, trocar_doca: true, cancelar: true, bloquear: false, exportar: true } });
  assert.equal((await op.put('/api/discrepancies/' + id, { ...base, reason: 'x', updated_by: 'Rita Conferente' })).status, 403);
  assert.equal((await op.post(`/api/discrepancies/${id}/status`, { status: 'Em tratativa', updated_by: 'Rita Conferente' })).status, 200);
  await adm.put('/api/settings', { operator_permissions: { criar_manual: true, editar: true, reagendar: true, trocar_doca: true, cancelar: true, bloquear: false, exportar: true } });

  // CSV traz situação, responsável e última atualização
  const csv = (await adm.get('/api/discrepancies.csv?invoice=445566')).body;
  assert.match(csv, /Situação;Responsável/); assert.match(csv, /Em tratativa;Compras - Lucas/);
});
