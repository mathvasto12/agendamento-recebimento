// Popula o banco com DADOS FICTÍCIOS para demonstração.
// Uso: npm run demo   (não use em produção)
const bcrypt = require('bcryptjs');
const { db, getSettings } = require('../src/db');
const A = require('../src/availability');
const B = require('../src/bookings');
const T = require('../src/time');

const users = [
  ['Ana Demo (admin)', 'admin', 'admin12345', 'admin'],
  ['Otávio Demo (operador)', 'operador', 'operador123', 'operador'],
];
for (const [name, username, pw, role] of users) {
  if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
    db.prepare('INSERT INTO users (name, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(name, username, bcrypt.hashSync(pw, 10), role, new Date().toISOString());
  }
}

const empresas = [
  ['Transportes Rota Sul (fictícia)', null], ['LogExpress Demo', 'Alimentos Bom Grão (fictícia)'], [null, 'Bebidas Serra Azul (fictícia)'],
  ['TransCarga Exemplo', 'Higiene Lar Limpo (fictícia)'], ['Rodo Norte Demo', null], [null, 'Eletro Casa (fictícia)'],
];
const nomes = ['João Pereira', 'Carlos Lima', 'Marcos Souza', 'Paulo Ribeiro', 'Ricardo Alves', 'Fernanda Costa', 'Sérgio Martins', 'Luiz Oliveira'];
const unidades = getSettings().volume_units;
const rand = (a) => a[Math.floor(Math.random() * a.length)];
const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const placa = () => rand(L) + rand(L) + rand(L) + Math.floor(Math.random() * 10) + rand(L) + String(Math.floor(Math.random() * 100)).padStart(2, '0');

const admin = db.prepare("SELECT id, name FROM users WHERE username = 'admin'").get();
let criados = 0;
const s = getSettings();
const today = T.nowLocal(s.timezone).date;
for (let d = 0; d <= 6; d++) {
  const date = T.addDays(today, d);
  const fs = A.freeSlots(date, s);
  for (const slot of fs.slots) {
    for (const dock of slot.docks) {
      if (Math.random() > 0.35) continue;
      const [carrier, supplier] = rand(empresas);
      try {
        B.createBooking({
          driver_name: rand(nomes), driver_phone: '119' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
          carrier, supplier, plate: placa(), invoices: [String(100000 + Math.floor(Math.random() * 900000))],
          volume_qty: 4 + Math.floor(Math.random() * 26), volume_unit: rand(unidades), date, start: slot.start, dock_number: dock.number,
          notes: Math.random() < 0.2 ? 'Carga paletizada, exige paleteira elétrica.' : '',
        }, Math.random() < 0.3 ? admin : null);
        criados++;
      } catch (e) { /* janela ocupada ou fora da regra */ }
    }
  }
}
console.log(`${criados} agendamentos fictícios criados. Logins de demonstração: admin / admin12345 · operador / operador123`);

// Histórico FICTÍCIO dos últimos 30 dias (recebimentos concluídos, atrasos, não comparecimentos e ocorrências)
// gravado direto no banco, só para os dashboards de desempenho terem o que mostrar.
const crypto = require('crypto');
const tiposOc = getSettings().occurrence_types;
const descOc = {
  'Qualidade não conforme': 'Produto com aspecto fora do padrão em parte do palete.',
  'Discrepância de quantidade (falta)': 'Quantidade física menor que a da nota fiscal.',
  'Discrepância de quantidade (sobra)': 'Volumes a mais que o informado na nota.',
  'Avaria / produto danificado': 'Caixas amassadas na base do palete.',
  'Embalagem violada': 'Filme stretch rompido e lacre ausente.',
};
const insB = db.prepare(`INSERT INTO bookings (protocol, token, status, dock_id, date, start_min, end_min, driver_name, driver_phone, carrier, supplier, plate, invoices,
  volume_qty, volume_unit, source, arrived_at, receiving_start_at, receiving_end_at, received_by, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'publico', ?, ?, ?, ?, ?, ?)`);
const insU = db.prepare('INSERT OR IGNORE INTO booking_units (booking_id, dock_id, date, unit) VALUES (?, ?, ?, ?)');
const insO = db.prepare('INSERT INTO occurrences (booking_id, type, description, reported_by, status, resolution, resolved_by, resolved_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
const conferentes = ['Ana Conferente', 'Bruno Lopes', 'Carla Mendes'];
let hist = 0;
db.transaction(() => {
  for (let d = 30; d >= 1; d--) {
    const date = T.addDays(today, -d);
    const docks = db.prepare('SELECT * FROM docks WHERE active = 1').all();
    for (const dock of docks) {
      for (const w of A.dockWindows(dock, date, s, false)) {
        if (Math.random() > 0.3) continue;
        const [carrier, supplier] = rand(empresas);
        const late = Math.random() < 0.25 ? 15 + Math.floor(Math.random() * 60) : -Math.floor(Math.random() * 20);
        const arr = T.zonedToUtc(date, w.start, s.timezone) + late * 60000;
        const st = arr + (5 + Math.floor(Math.random() * 30)) * 60000;
        const en = st + (25 + Math.floor(Math.random() * 50)) * 60000;
        const noShow = Math.random() < 0.06;
        const iso = (x) => new Date(x).toISOString();
        const id = insB.run('AR' + date.replace(/-/g, '').slice(2) + '-' + crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5), crypto.randomBytes(18).toString('base64url'),
          noShow ? 'Não compareceu' : 'Concluído', dock.id, date, w.start, w.end, rand(nomes), '11988887777', carrier, supplier, placa(),
          JSON.stringify([String(100000 + Math.floor(Math.random() * 900000))]), 4 + Math.floor(Math.random() * 26), rand(unidades),
          noShow ? null : iso(arr), noShow ? null : iso(st), noShow ? null : iso(en), noShow ? null : rand(conferentes), iso(arr - 3 * 864e5), iso(en)).lastInsertRowid;
        if (!noShow) for (let u = w.start; u < w.end; u += 5) insU.run(id, dock.id, date, u);
        if (!noShow && Math.random() < 0.12) {
          const tipo = rand(Object.keys(descOc).filter(t => tiposOc.includes(t)));
          const tratada = d > 5 && Math.random() < 0.7;
          insO.run(id, tipo, descOc[tipo], rand(conferentes), tratada ? 'Tratada' : 'Aberta', tratada ? 'Tratado com o fornecedor.' : null, tratada ? 'Ana Demo (admin)' : null, tratada ? iso(en + 864e5) : null, iso(en));
        }
        hist++;
      }
    }
  }
})();
console.log(`${hist} registros de histórico fictício (30 dias) criados para os dashboards.`);

// Registros de discrepância FICTÍCIOS
const insD = db.prepare(`INSERT INTO discrepancy_reports (supplier, invoice, order_number, volume_qty, volume_unit, invoice_total, notes, reported_by, status, resolution, resolved_by, resolved_at, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const insDI = db.prepare('INSERT INTO discrepancy_items (report_id, item_received, item_invoice, qty_received, qty_invoice) VALUES (?, ?, ?, ?, ?)');
const produtos = ['ARROZ TIPO 1 5KG', 'FEIJAO CARIOCA 1KG', 'OLEO SOJA 900ML', 'ACUCAR REFINADO 1KG', 'CAFE TORRADO 500G', 'DETERGENTE 500ML', 'REFRIGERANTE 2L', 'SABAO EM PO 1KG'];
const fornecedores = ['Alimentos Bom Grão (fictícia)', 'Bebidas Serra Azul (fictícia)', 'Higiene Lar Limpo (fictícia)', 'Eletro Casa (fictícia)'];
db.transaction(() => {
  for (let i = 0; i < 14; i++) {
    const d = Math.floor(Math.random() * 28) + 1;
    const created = new Date(T.zonedToUtc(T.addDays(today, -d), 9 * 60 + Math.floor(Math.random() * 480), s.timezone)).toISOString();
    const tratada = d > 4 && Math.random() < 0.6;
    const id = insD.run(rand(fornecedores), String(200000 + Math.floor(Math.random() * 99999)), 'PC-' + (4000 + Math.floor(Math.random() * 900)),
      2 + Math.floor(Math.random() * 20), rand(unidades), Math.round((3000 + Math.random() * 60000) * 100) / 100, null, rand(conferentes),
      tratada ? 'Tratada' : 'Aberta', tratada ? 'Fornecedor emitiu NF complementar.' : null, tratada ? 'Ana Demo (admin)' : null, tratada ? created : null, created).lastInsertRowid;
    const autor = db.prepare('SELECT reported_by FROM discrepancy_reports WHERE id = ?').get(id).reported_by;
    db.prepare("INSERT INTO discrepancy_history (report_id, author, action, details, created_at) VALUES (?, ?, 'criacao', NULL, ?)").run(id, autor, created);
    if (tratada) db.prepare("INSERT INTO discrepancy_history (report_id, user_name, author, action, text, details, created_at) VALUES (?, 'Ana Demo (admin)', 'Ana Demo (admin)', 'status', 'Fornecedor emitiu NF complementar.', ?, ?)")
      .run(id, JSON.stringify({ situacao: { de: 'Aberta', para: 'Tratada' } }), created);
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const p = rand(produtos); const qn = 10 + Math.floor(Math.random() * 60); const tipo = Math.random();
      if (tipo < 0.55) insDI.run(id, p, p, qn - 1 - Math.floor(Math.random() * 6), qn);
      else if (tipo < 0.8) insDI.run(id, p, p, qn + 1 + Math.floor(Math.random() * 4), qn);
      else insDI.run(id, rand(produtos.filter(x => x !== p)), p, qn, qn);
    }
  }
})();
console.log('14 registros de discrepância fictícios criados.');
