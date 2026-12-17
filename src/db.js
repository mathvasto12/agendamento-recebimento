// Banco de dados SQLite (arquivo persistente) — esquema, migração e configurações padrão.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'agendamento.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','operador')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS docks (
  id     INTEGER PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  hours  TEXT            -- JSON com calendário próprio da doca; NULL = usa o padrão do CD
);

CREATE TABLE IF NOT EXISTS holidays (
  date        TEXT PRIMARY KEY,   -- AAAA-MM-DD
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blocks (
  id         INTEGER PRIMARY KEY,
  dock_id    INTEGER REFERENCES docks(id),   -- NULL = todas as docas
  kind       TEXT NOT NULL CHECK (kind IN ('pontual','recorrente','manutencao')),
  start_date TEXT NOT NULL,
  end_date   TEXT NOT NULL,
  start_min  INTEGER,                         -- NULL = dia inteiro
  end_min    INTEGER,
  weekdays   TEXT,                            -- JSON [0..6] para recorrentes; NULL = todos os dias
  reason     TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id                 INTEGER PRIMARY KEY,
  protocol           TEXT NOT NULL UNIQUE,
  token              TEXT NOT NULL UNIQUE,
  status             TEXT NOT NULL CHECK (status IN ('Agendado','Chegou ao CD','Em recebimento','Concluído','Cancelado','Não compareceu')),
  dock_id            INTEGER NOT NULL REFERENCES docks(id),
  date               TEXT NOT NULL,
  start_min          INTEGER NOT NULL,
  end_min            INTEGER NOT NULL,
  driver_name        TEXT NOT NULL,
  driver_phone       TEXT NOT NULL,
  carrier            TEXT,
  supplier           TEXT,
  cnpj               TEXT,
  email              TEXT,
  plate              TEXT NOT NULL,
  trailer_plate      TEXT,
  invoices           TEXT NOT NULL,     -- JSON ["123","456"]
  volume_qty         REAL NOT NULL,
  volume_unit        TEXT NOT NULL,
  notes              TEXT,
  source             TEXT NOT NULL CHECK (source IN ('publico','manual')),
  created_by         INTEGER REFERENCES users(id),
  arrived_at         TEXT,
  receiving_start_at TEXT,
  receiving_end_at   TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  CHECK (end_min > start_min),
  CHECK (carrier IS NOT NULL OR supplier IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

-- GARANTIA CONTRA SOBREPOSIÇÃO:
-- cada reserva ativa ocupa "unidades" de 5 minutos da doca. A chave primária
-- (doca, data, unidade) impede, no próprio banco, que duas reservas ativas
-- ocupem o mesmo intervalo na mesma doca — mesmo em gravações simultâneas
-- e mesmo que a duração das janelas mude no futuro.
CREATE TABLE IF NOT EXISTS booking_units (
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  dock_id    INTEGER NOT NULL REFERENCES docks(id),
  date       TEXT NOT NULL,
  unit       INTEGER NOT NULL,          -- minuto do dia, múltiplo de 5
  PRIMARY KEY (dock_id, date, unit)
);
CREATE INDEX IF NOT EXISTS idx_units_booking ON booking_units(booking_id);

-- Uma reserva cancelada não pode manter unidades ocupadas.
CREATE TRIGGER IF NOT EXISTS trg_units_only_active
BEFORE INSERT ON booking_units
WHEN (SELECT status FROM bookings WHERE id = NEW.booking_id) IN ('Cancelado')
BEGIN
  SELECT RAISE(ABORT, 'RESERVA_INATIVA');
END;

CREATE TABLE IF NOT EXISTS history (
  id         INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id),
  user_name  TEXT,
  action     TEXT NOT NULL,
  reason     TEXT,
  details    TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_booking ON history(booking_id);
`);

db.exec(`
-- Destinatários dos e-mails automáticos (lista editável pelo administrador)
CREATE TABLE IF NOT EXISTS notification_recipients (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  on_booking INTEGER NOT NULL DEFAULT 1,   -- novo agendamento
  on_cancel  INTEGER NOT NULL DEFAULT 1,   -- cancelamento
  on_confirm INTEGER NOT NULL DEFAULT 1,   -- confirmação do recebimento
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Fila/registro de e-mails (reenvio automático em caso de falha)
CREATE TABLE IF NOT EXISTS email_outbox (
  id         INTEGER PRIMARY KEY,
  event      TEXT NOT NULL,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  to_list    TEXT NOT NULL,
  subject    TEXT NOT NULL,
  html       TEXT NOT NULL,
  text       TEXT NOT NULL,
  photo_ids  TEXT,
  status     TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','enviado','falhou')),
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  sent_at    TEXT,
  locked_until INTEGER                -- reserva do envio (evita duplicidade entre processos)
);

-- Ocorrências do recebimento (base para os dashboards de desempenho)
CREATE TABLE IF NOT EXISTS occurrences (
  id           INTEGER PRIMARY KEY,
  booking_id   INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,
  description  TEXT NOT NULL,
  reported_by  TEXT NOT NULL,             -- nome digitado pelo conferente
  user_id      INTEGER REFERENCES users(id),
  status       TEXT NOT NULL DEFAULT 'Aberta' CHECK (status IN ('Aberta','Tratada')),
  resolution   TEXT,
  resolved_by  TEXT,
  resolved_at  TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_occ_booking ON occurrences(booking_id);

CREATE TABLE IF NOT EXISTS occurrence_photos (
  id            INTEGER PRIMARY KEY,
  occurrence_id INTEGER NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
  mime          TEXT NOT NULL,
  data          BLOB NOT NULL,
  size          INTEGER NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photo_occ ON occurrence_photos(occurrence_id);
`);

// Migração: versão anterior do registro de discrepância (sem "Em tratativa"/responsável) → recria a tabela mantendo os dados
{
  const old = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'discrepancy_reports'").get();
  if (old && !old.sql.includes('Em tratativa')) {
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.exec(`CREATE TABLE discrepancy_reports_v2 (
  id            INTEGER PRIMARY KEY,
  booking_id    INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  supplier      TEXT NOT NULL,
  invoice       TEXT NOT NULL,
  order_number  TEXT NOT NULL,
  volume_qty    REAL NOT NULL,
  volume_unit   TEXT NOT NULL,
  invoice_total REAL NOT NULL,
  notes         TEXT,
  reported_by   TEXT NOT NULL,
  user_id       INTEGER REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'Aberta' CHECK (status IN ('Aberta','Em tratativa','Tratada')),
  owner         TEXT,               -- responsável pela tratativa
  resolution    TEXT,
  resolved_by   TEXT,
  resolved_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT,
  updated_by    TEXT
);`);
      db.exec(`INSERT INTO discrepancy_reports_v2 (id, booking_id, supplier, invoice, order_number, volume_qty, volume_unit, invoice_total, notes, reported_by, user_id, status, resolution, resolved_by, resolved_at, created_at)
        SELECT id, booking_id, supplier, invoice, order_number, volume_qty, volume_unit, invoice_total, notes, reported_by, user_id, status, resolution, resolved_by, resolved_at, created_at FROM discrepancy_reports`);
      db.exec('DROP TABLE discrepancy_reports');
      db.exec('ALTER TABLE discrepancy_reports_v2 RENAME TO discrepancy_reports');
    })();
    db.pragma('foreign_keys = ON');
  }
}

db.exec(`
-- Registro de discrepância (por nota fiscal) e seus itens divergentes
CREATE TABLE IF NOT EXISTS discrepancy_reports (
  id            INTEGER PRIMARY KEY,
  booking_id    INTEGER REFERENCES bookings(id) ON DELETE SET NULL,  -- agendamento vinculado (opcional)
  supplier      TEXT NOT NULL,
  invoice       TEXT NOT NULL,      -- número da NF
  order_number  TEXT NOT NULL,      -- pedido de compra
  volume_qty    REAL NOT NULL,
  volume_unit   TEXT NOT NULL,
  invoice_total REAL NOT NULL,      -- valor total da NF (R$)
  notes         TEXT,
  reported_by   TEXT NOT NULL,      -- nome digitado pelo colaborador
  user_id       INTEGER REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'Aberta' CHECK (status IN ('Aberta','Em tratativa','Tratada')),
  owner         TEXT,               -- responsável pela tratativa
  resolution    TEXT,
  resolved_by   TEXT,
  resolved_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT,
  updated_by    TEXT
);
CREATE INDEX IF NOT EXISTS idx_disc_created ON discrepancy_reports(created_at);
CREATE TABLE IF NOT EXISTS discrepancy_items (
  id            INTEGER PRIMARY KEY,
  report_id     INTEGER NOT NULL REFERENCES discrepancy_reports(id) ON DELETE CASCADE,
  item_received TEXT NOT NULL,
  item_invoice  TEXT NOT NULL,
  qty_received  REAL NOT NULL CHECK (qty_received >= 0),
  qty_invoice   REAL NOT NULL CHECK (qty_invoice >= 0)
);
CREATE INDEX IF NOT EXISTS idx_disc_items ON discrepancy_items(report_id);
-- Histórico de atualizações de cada registro de discrepância
CREATE TABLE IF NOT EXISTS discrepancy_history (
  id         INTEGER PRIMARY KEY,
  report_id  INTEGER NOT NULL REFERENCES discrepancy_reports(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id),
  user_name  TEXT,              -- usuário logado
  author     TEXT,              -- nome informado por quem fez a atualização
  action     TEXT NOT NULL,     -- criacao | edicao | status | atualizacao
  text       TEXT,              -- motivo / nota / comentário
  details    TEXT,              -- JSON com o que mudou
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_disc_hist ON discrepancy_history(report_id);
`);

// Migração de colunas novas em bancos já existentes
const bookingCols = db.prepare('PRAGMA table_info(bookings)').all().map(c => c.name);
if (!bookingCols.includes('received_by')) db.exec('ALTER TABLE bookings ADD COLUMN received_by TEXT');

const DEFAULT_SETTINGS = {
  // Tipos de divergência exibidos na barra de opções da ocorrência
  occurrence_types: [
    'Qualidade não conforme', 'Discrepância de quantidade (falta)', 'Discrepância de quantidade (sobra)',
    'Avaria / produto danificado', 'Embalagem violada', 'Produto ou SKU divergente', 'Validade ou lote divergente',
    'Nota fiscal / documentação divergente', 'Temperatura fora do padrão', 'Paletização fora do padrão', 'Outros',
  ],
  late_tolerance_min: 15, // tolerância para considerar a chegada pontual
  // Servidor de e-mail (as variáveis SMTP_* do ambiente têm prioridade)
  smtp: { host: '', port: 587, secure: false, user: '', pass: '', from: '' },
  cd_name: 'CD Recebimento',
  timezone: 'America/Sao_Paulo',
  slot_minutes: 60,
  min_advance_hours: 2,
  max_days_ahead: 30,
  // Horário de funcionamento por dia da semana (0 = domingo ... 6 = sábado). Lista vazia = não opera.
  week_hours: {
    0: [],
    1: [{ start: '07:00', end: '17:00' }],
    2: [{ start: '07:00', end: '17:00' }],
    3: [{ start: '07:00', end: '17:00' }],
    4: [{ start: '07:00', end: '17:00' }],
    5: [{ start: '07:00', end: '17:00' }],
    6: [{ start: '07:00', end: '12:00' }],
  },
  breaks: [{ start: '12:00', end: '13:00' }],
  // Campos configuráveis: 'obrigatorio' | 'opcional' | 'oculto'
  fields: { cnpj: 'opcional', email: 'opcional', trailer_plate: 'opcional', notes: 'opcional' },
  volume_units: ['Paletes', 'Caixas', 'Volumes'],
  public_base_url: '',
  operator_permissions: {
    criar_manual: true,
    editar: true,
    reagendar: true,
    trocar_doca: true,
    cancelar: true,
    bloquear: false,
    exportar: true,
  },
};

function seed() {
  const ins = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) ins.run(k, JSON.stringify(v));
  const count = db.prepare('SELECT COUNT(*) c FROM docks').get().c;
  if (count === 0) {
    const insD = db.prepare('INSERT INTO docks (number, name, active) VALUES (?, ?, 1)');
    db.transaction(() => {
      for (let i = 1; i <= 20; i++) insD.run(i, 'Doca ' + String(i).padStart(2, '0'));
    })();
  }
}
seed();

function getSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = JSON.parse(r.value);
  return out;
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

module.exports = { db, getSettings, setSetting, DEFAULT_SETTINGS, DB_PATH };
