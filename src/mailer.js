// E-mails automáticos: novo agendamento, cancelamento e confirmação do recebimento.
// As mensagens entram numa fila (email_outbox) e são enviadas em segundo plano,
// com novas tentativas automáticas em caso de falha — a operação do CD nunca
// fica travada esperando o servidor de e-mail.
const nodemailer = require('nodemailer');
const { db, getSettings } = require('./db');
const T = require('./time');

const EVENTS = {
  agendamento: { col: 'on_booking', label: 'Novo agendamento' },
  cancelamento: { col: 'on_cancel', label: 'Cancelamento' },
  confirmacao: { col: 'on_confirm', label: 'Confirmação do recebimento' },
};
const MAX_ATTEMPTS = 6;

function smtpConfig() {
  const s = getSettings().smtp || {};
  const env = process.env;
  const cfg = {
    host: env.SMTP_HOST || s.host,
    port: Number(env.SMTP_PORT || s.port || 587),
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : !!s.secure,
    user: env.SMTP_USER || s.user,
    pass: env.SMTP_PASS || s.pass,
    from: env.SMTP_FROM || s.from || env.SMTP_USER || s.user,
    fromEnv: !!env.SMTP_HOST,
  };
  return cfg.host ? cfg : null;
}

function transport(cfg) {
  return nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
    tls: process.env.SMTP_INSECURE_TLS === 'true' ? { rejectUnauthorized: false } : undefined,
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plate = (p) => (p && p.length === 7 ? p.slice(0, 3) + '-' + p.slice(3) : p || '');
const num = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const dur = (m) => (m == null ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);

function recipientsFor(event) {
  const col = EVENTS[event].col;
  return db.prepare(`SELECT name, email FROM notification_recipients WHERE active = 1 AND ${col} = 1 ORDER BY name`).all();
}

function layout(title, color, rows, extraHtml, cdName, link) {
  const tr = rows.filter(r => r[1] != null && r[1] !== '').map(([k, v, strong]) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#5b6b6b;font-size:13px;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:14px;${strong ? 'font-weight:700' : ''}">${esc(v)}</td></tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#f5f7f6;font-family:Segoe UI,Arial,sans-serif;color:#142222">
  <div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #d9e0df">
    <div style="background:#0f3d3e;color:#fff;padding:16px 20px"><div style="font-size:12px;opacity:.8;text-transform:uppercase;letter-spacing:.08em">${esc(cdName)}</div>
      <div style="font-size:19px;font-weight:700;margin-top:2px">Agendamento de Recebimento</div></div>
    <div style="padding:16px 20px;border-left:5px solid ${color}"><div style="font-size:18px;font-weight:700">${esc(title)}</div></div>
    <div style="padding:4px 20px 16px"><table style="border-collapse:collapse;width:100%">${tr}</table>${extraHtml || ''}
    ${link ? `<p style="margin-top:18px"><a href="${esc(link)}" style="background:#0f3d3e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;display:inline-block">Abrir no painel</a></p>` : ''}</div>
    <div style="padding:12px 20px;font-size:12px;color:#7c8a8a;border-top:1px solid #eef2f1">Mensagem automática. Para deixar de receber, peça ao administrador do painel.</div>
  </div></body></html>`;
}

// Monta o e-mail a partir do agendamento (decorado) e enfileira para os destinatários do evento.
function enqueue(event, b, extra = {}) {
  try {
    const to = recipientsFor(event);
    if (!to.length) return null;
    const s = getSettings();
    const base = (s.public_base_url || '').replace(/\/+$/, '');
    const link = base ? `${base}/painel` : null;
    const when = `${b.date_br} ${b.start}–${b.end}`;
    const dock = 'Doca ' + String(b.dock_number).padStart(2, '0');
    const common = [
      ['Protocolo', b.protocol, true], ['Data e horário', `${when} (${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][T.weekday(b.date)]})`, true], ['Doca', dock, true],
      ['Transportadora', b.carrier], ['Fornecedor', b.supplier], ['Motorista', `${b.driver_name} · ${b.driver_phone}`],
      ['Placa', plate(b.plate) + (b.trailer_plate ? ` · carreta ${plate(b.trailer_plate)}` : '')],
      ['Notas fiscais', b.invoices.join(', ')], ['Volume', `${num(b.volume_qty)} ${b.volume_unit}`], ['Observações', b.notes],
    ];
    let subject, title, color, rows, extraHtml = '', photoIds = [];
    if (event === 'agendamento') {
      subject = `[Novo agendamento] ${when} · ${dock} · ${b.company} · ${b.protocol}`;
      title = 'Nova entrega agendada'; color = '#1d3f8f';
      rows = [...common, ['Origem', b.source === 'manual' ? `Criado pela equipe do CD (${extra.user || ''})` : 'Link público']];
    } else if (event === 'cancelamento') {
      subject = `[Cancelamento] ${when} · ${dock} · ${b.company} · ${b.protocol}`;
      title = 'Agendamento cancelado'; color = '#b3261e';
      rows = [['Motivo', extra.reason, true], ['Cancelado por', extra.user], ...common];
    } else {
      const occ = extra.occurrences || [];
      subject = `[Recebimento confirmado${occ.length ? ` · ${occ.length} ocorrência(s)` : ''}] ${b.date_br} · ${dock} · ${b.company} · ${b.protocol}`;
      title = occ.length ? `Recebimento confirmado com ${occ.length} ocorrência(s)` : 'Recebimento confirmado sem ocorrências';
      color = occ.length ? '#c77700' : '#17603a';
      rows = [
        ['Conferente', b.received_by, true], ['Chegada', b.arrived_br], ['Início da descarga', b.receiving_start_br], ['Fim da descarga', b.receiving_end_br],
        ['Atraso na chegada', b.delay_min == null ? '' : b.delay_min > 0 ? `${b.delay_min} min` : `adiantado ${Math.abs(b.delay_min)} min`],
        ['Espera até a descarga', dur(b.wait_min)], ['Tempo de descarga', dur(b.receiving_min)], ...common,
      ];
      if (occ.length) {
        extraHtml = `<h3 style="font-size:15px;margin:18px 0 8px;color:#7a4b00">Ocorrências</h3>` + occ.map(o =>
          `<div style="border:1px solid #f0cf8a;background:#fff8e8;border-radius:6px;padding:10px 12px;margin-bottom:8px">
            <b>${esc(o.type)}</b><div style="margin:4px 0">${esc(o.description)}</div>
            <div style="font-size:12px;color:#5b6b6b">Registrado por ${esc(o.reported_by)} · ${o.photos.length} foto(s)${o.photos.length ? ' em anexo' : ''}</div></div>`).join('');
        photoIds = occ.flatMap(o => o.photos.map(p => p.id));
      }
    }
    const html = layout(title, color, rows, extraHtml, s.cd_name, link);
    const text = `${title}\n\n` + rows.filter(r => r[1]).map(([k, v]) => `${k}: ${v}`).join('\n') +
      (extra.occurrences && extra.occurrences.length ? '\n\nOCORRÊNCIAS\n' + extra.occurrences.map(o => `- ${o.type}: ${o.description} (por ${o.reported_by})`).join('\n') : '') +
      (link ? `\n\nPainel: ${link}` : '');
    const id = db.prepare(`INSERT INTO email_outbox (event, booking_id, to_list, subject, html, text, photo_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(event, b.id, JSON.stringify(to), subject, html, text, photoIds.length ? JSON.stringify(photoIds) : null, new Date().toISOString()).lastInsertRowid;
    setImmediate(() => processOutbox().catch(e => console.error('Fila de e-mail:', e.message)));
    return id;
  } catch (e) {
    console.error('Falha ao montar e-mail:', e);
    return null;
  }
}

const lastTry = new Map(); // horário da última tentativa por e-mail (memória)
let running = false, again = false;
async function processOutbox() {
  if (running) { again = true; return; }
  running = true;
  try {
    do { again = false; await processBatch(); } while (again);
  } finally { running = false; }
}

async function processBatch() {
  {
    const cfg = smtpConfig();
    const rows = db.prepare(`SELECT * FROM email_outbox WHERE status != 'enviado' AND attempts < ? ORDER BY id LIMIT 20`).all(MAX_ATTEMPTS);
    if (!rows.length) return;
    if (!cfg) {
      db.prepare(`UPDATE email_outbox SET last_error = 'Servidor de e-mail (SMTP) não configurado' WHERE status != 'enviado'`).run();
      return;
    }
    const tr = transport(cfg);
    for (const r of rows) {
      // espera progressiva entre tentativas: 0, 1, 2, 4, 8, 16 min
      const lt = lastTry.get(r.id);
      if (r.attempts > 0 && lt && Date.now() - lt < 60000 * 2 ** (r.attempts - 1)) continue;
      // reserva atômica: só um processo envia cada e-mail
      const claimed = db.prepare(`UPDATE email_outbox SET locked_until = ? WHERE id = ? AND status != 'enviado' AND (locked_until IS NULL OR locked_until < ?)`)
        .run(Date.now() + 120000, r.id, Date.now()).changes;
      if (!claimed) continue;
      const attachments = [];
      if (r.photo_ids) {
        let total = 0;
        for (const pid of JSON.parse(r.photo_ids)) {
          const p = db.prepare('SELECT id, mime, data, size FROM occurrence_photos WHERE id = ?').get(pid);
          if (!p || total + p.size > 15 * 1024 * 1024) continue;
          total += p.size;
          attachments.push({ filename: `ocorrencia-foto-${p.id}.${p.mime.split('/')[1] || 'jpg'}`, content: p.data, contentType: p.mime });
        }
      }
      try {
        await tr.sendMail({
          from: cfg.from, to: JSON.parse(r.to_list).map(t => ({ name: t.name, address: t.email })),
          subject: r.subject, html: r.html, text: r.text, attachments,
        });
        db.prepare(`UPDATE email_outbox SET status = 'enviado', attempts = attempts + 1, sent_at = ?, last_error = NULL, locked_until = NULL WHERE id = ?`).run(new Date().toISOString(), r.id);
      } catch (e) {
        db.prepare(`UPDATE email_outbox SET status = 'falhou', attempts = attempts + 1, last_error = ?, locked_until = NULL WHERE id = ?`).run(String(e.message).slice(0, 300), r.id);
        lastTry.set(r.id, Date.now());
      }
    }
  }
}

async function sendTest(to) {
  const cfg = smtpConfig();
  if (!cfg) throw new Error('Configure o servidor de e-mail (SMTP) antes de testar.');
  const s = getSettings();
  await transport(cfg).sendMail({
    from: cfg.from, to, subject: `[Teste] E-mails do Agendamento de Recebimento — ${s.cd_name}`,
    html: layout('E-mail de teste', '#17603a', [['Resultado', 'A configuração de e-mail está funcionando.']], '', s.cd_name, null),
    text: 'A configuração de e-mail está funcionando.',
  });
}

function retryNow(id) {
  db.prepare(`UPDATE email_outbox SET status = 'pendente', attempts = 0, locked_until = NULL WHERE id = ? AND status != 'enviado'`).run(id);
  lastTry.delete(Number(id));
  return processOutbox();
}

let timer = null;
function startWorker() {
  if (timer) return;
  timer = setInterval(() => processOutbox().catch(() => {}), 60000);
  if (timer.unref) timer.unref();
  processOutbox().catch(() => {});
}

module.exports = { EVENTS, enqueue, processOutbox, sendTest, retryNow, startWorker, smtpConfig, lastTry };
