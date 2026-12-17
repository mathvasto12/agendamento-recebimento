// Cria (ou redefine a senha de) um administrador.
// Uso: npm run criar-admin -- --usuario admin --nome "Maria Souza" --senha "SenhaForte123"
// Sem --senha, a senha é pedida no terminal.
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { db } = require('../src/db');

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function ask(q, hidden) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
  return new Promise(r => rl.question(q, a => { rl.close(); if (hidden) process.stdout.write('\n'); r(a.trim()); }));
}

(async () => {
  const username = arg('usuario') || await ask('Usuário: ');
  const name = arg('nome') || await ask('Nome completo: ') || 'Administrador';
  const password = arg('senha') || await ask('Senha (mín. 8 caracteres): ', true);
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) { console.error('Usuário inválido.'); process.exit(1); }
  if (password.length < 8) { console.error('A senha deve ter pelo menos 8 caracteres.'); process.exit(1); }
  const hash = bcrypt.hashSync(password, 10);
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    db.prepare("UPDATE users SET name = ?, password_hash = ?, role = 'admin', active = 1 WHERE id = ?").run(name, hash, existing.id);
    console.log(`Administrador "${username}" atualizado.`);
  } else {
    db.prepare("INSERT INTO users (name, username, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)").run(name, username, hash, new Date().toISOString());
    console.log(`Administrador "${username}" criado.`);
  }
})();
