// Painel interno do CD.
const P = {
  me: null, perms: {}, settings: null, today: null, tab: 'agenda', view: 'dia', date: null,
  filters: { dock: '', status: '', company: '', nf: '', plate: '', protocol: '' },
  listFrom: null, listTo: null, refreshTimer: null,
};
const ICON = (() => {
  const w = (d) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  return {
    agenda: w('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h3v3H8z"/>'),
    disc: w('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    perf: w('<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-6"/>'),
    docas: w('<path d="M3 21V8l9-5 9 5v13"/><path d="M7 21v-8h10v8M7 17h10"/>'),
    bell: w('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    gear: w('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    users: w('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
    link: w('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'),
    logout: w('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'),
    plus: w('<path d="M12 5v14M5 12h14"/>'),
    left: w('<path d="m15 18-6-6 6-6"/>'), right: w('<path d="m9 18 6-6-6-6"/>'), down: w('<path d="m6 9 6 6 6-6"/>'),
    filter: w('<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>'),
    download: w('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>'),
    truck: w('<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>'),
    check: w('<path d="M20 6 9 17l-5-5"/>'), x: w('<path d="M18 6 6 18M6 6l12 12"/>'), clock: w('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
    box: w('<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>'),
    gauge: w('<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
    trend: w('<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>'),
  };
})();
const BRANDMARK = `<span class="brandmark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V4h11l-2 4 2 4H4"/></svg></span>`;
function initials(n) { return String(n || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase(); }

const STATUSES = ['Agendado', 'Chegou ao CD', 'Em recebimento', 'Concluído', 'Cancelado', 'Não compareceu'];
const isAdmin = () => P.me && P.me.role === 'admin';
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

// ---------- camadas (gaveta / modal) ----------
function openLayer(html, kind = 'modal') {
  const ov = document.createElement('div');
  ov.className = 'overlay' + (kind === 'modal' ? ' center' : '');
  ov.innerHTML = `<div class="${kind === 'modal' ? 'modal' : 'drawer'}" role="dialog" aria-modal="true">${html}</div>`;
  ov.addEventListener('mousedown', e => { if (e.target === ov) closeLayer(ov); });
  $('#layer').appendChild(ov);
  ov.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeLayer(ov));
  const f = ov.querySelector('input, select, textarea, button:not(.x)'); if (f) setTimeout(() => f.focus(), 30);
  return ov;
}
// Diálogos na própria página (substituem confirm()/prompt() do navegador)
function askConfirm(message, okLabel = 'Confirmar', danger = false) {
  return new Promise(resolve => {
    const ov = openLayer(`<div class="dh"><h2>Confirmar</h2><button class="x" data-close aria-label="Fechar">×</button></div>
      <div class="db"><p>${esc(message)}</p></div>
      <div class="df"><button class="btn" data-close>Voltar</button><button class="btn ${danger ? 'btn-danger solid' : 'btn-pri'}" id="ask_ok">${esc(okLabel)}</button></div>`);
    let done = false;
    ov._onclose = () => { if (!done) resolve(false); };
    ov.querySelector('#ask_ok').onclick = () => { done = true; closeLayer(ov); resolve(true); };
  });
}
function askText(title, label, { type = 'text', minLength = 1, okLabel = 'Salvar' } = {}) {
  return new Promise(resolve => {
    const ov = openLayer(`<div class="dh"><h2>${esc(title)}</h2><button class="x" data-close aria-label="Fechar">×</button></div>
      <div class="db"><label class="fld"><span>${esc(label)}</span><input class="inp" id="ask_v" type="${type}" ${type === 'password' ? 'autocomplete="new-password"' : ''}></label><div id="ask_e"></div></div>
      <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="ask_ok">${esc(okLabel)}</button></div>`);
    let done = false;
    ov._onclose = () => { if (!done) resolve(null); };
    const ok = () => {
      const v = ov.querySelector('#ask_v').value.trim();
      if (v.length < minLength) { ov.querySelector('#ask_e').innerHTML = `<div class="alert alert-err small">Mínimo de ${minLength} caractere(s).</div>`; return; }
      done = true; closeLayer(ov); resolve(v);
    };
    ov.querySelector('#ask_ok').onclick = ok;
    ov.querySelector('#ask_v').onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  });
}
// Download de um arquivo gerado pela API (CSV, QR Code)
function downloadUrl(url) { location.href = url; }

function closeLayer(ov) { if (ov && ov.parentNode) { ov.remove(); if (ov._onclose) ov._onclose(); } }
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const l = $$('#layer .overlay').pop(); if (l) closeLayer(l); } });

// ---------- inicialização / login ----------
async function boot() {
  try {
    const r = await api('/api/auth/me');
    P.me = r.user; P.perms = r.permissions;
    const s = await api('/api/settings');
    P.settings = s.settings; P.today = s.today;
    P.date = P.date || P.today;
    P.listFrom = P.listFrom || P.today; P.listTo = P.listTo || addDays(P.today, 7);
    shell();
  } catch (e) {
    if (e.status === 401) login(); else $('#app').innerHTML = `<div class="login"><div class="alert alert-err">${esc(e.message)}</div><button class="btn" onclick="boot()">Tentar novamente</button></div>`;
  }
}

function login() {
  $('#app').innerHTML = `
    <div class="login-page">
      <span class="shape-ring" aria-hidden="true"></span><span class="shape-tri" aria-hidden="true"></span>
      <span class="tile t1" aria-hidden="true">${ICON.bell}</span><span class="tile t2" aria-hidden="true">${ICON.trend}</span>
    <form class="login" id="lf">
      <div class="brand">${BRANDMARK} Recebimento</div>
      <h1 style="font-size:24px">Painel do CD</h1>
      <p class="muted">Agendamento de Recebimento — acesso da equipe</p>
      <div id="lmsg"></div>
      <label class="fld"><span>Usuário</span><input name="username" autocomplete="username" required></label>
      <label class="fld"><span>Senha</span><input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn btn-pri btn-lg">Entrar</button>
      <p class="small muted" style="margin-top:14px">Motoristas e transportadoras: use o <a href="/agendar">link de agendamento</a>.</p>
    </form></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try { await api('/api/auth/login', { method: 'POST', body: { username: f.username.value, password: f.password.value } }); boot(); }
    catch (er) { $('#lmsg').innerHTML = `<div class="alert alert-err">${esc(er.message)}</div>`; }
  };
}

function shell() {
  const tabs = [['agenda', 'Agenda', 'agenda'], ['discrepancias', 'Registro de discrepância', 'disc'], ['desempenho', 'Desempenho', 'perf'], ['docas', 'Docas e bloqueios', 'docas'],
    ...(isAdmin() ? [['notificacoes', 'Notificações', 'bell'], ['config', 'Configurações', 'gear'], ['usuarios', 'Usuários', 'users']] : [])];
  $('#app').innerHTML = `
    <header class="top">
      <div class="brand">${BRANDMARK}<div>Recebimento<small>${esc(P.settings.cd_name)}</small></div></div>
      <nav>${tabs.map(([k, l, i]) => `<button data-tab="${k}" class="${P.tab === k ? 'on' : ''}" title="${l}">${ICON[i]}<span class="lb">${l}</span></button>`).join('')}</nav>
      <div class="who"><button class="btn btn-sm" id="plink" title="Link público e QR Code">${ICON.link}<span class="lb">Link / QR Code</span></button>
        <span class="avatar" title="${esc(P.me.name)}">${esc(initials(P.me.name))}${P.me.role === 'admin' ? '<i title="Administrador"></i>' : ''}</span>
        <span class="who-name">${esc(P.me.name)}<small>${P.me.role === 'admin' ? 'Administrador' : 'Operador'}</small></span>
        <button class="btn btn-icon btn-ghost" id="logout" title="Sair" aria-label="Sair">${ICON.logout}</button></div>
    </header>
    <main class="main" id="main"></main>`;
  $$('.top nav button').forEach(b => b.onclick = () => { P.tab = b.dataset.tab; shell(); });
  $('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); P.me = null; login(); };
  $('#plink').onclick = publicLinkModal;
  clearInterval(P.refreshTimer);
  if (P.tab === 'agenda') { agenda(); P.refreshTimer = setInterval(() => { if (!$('#layer .overlay') && document.visibilityState === 'visible') agendaContent(true); }, 60000); }
  if (P.tab === 'docas') docasTab();
  if (P.tab === 'config') configTab();
  if (P.tab === 'usuarios') usersTab();
  if (P.tab === 'desempenho') perfTab();
  if (P.tab === 'discrepancias') discTab();
  if (P.tab === 'notificacoes') notifTab();
}

async function publicLinkModal() {
  const { url } = await api('/api/public-link');
  const ov = openLayer(`
    <div class="dh"><h2>Link público de agendamento</h2><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db" style="text-align:center">
      <p class="muted">Envie este link ou imprima o QR Code para motoristas, transportadoras e fornecedores.</p>
      <input class="inp mono" value="${esc(url)}" readonly id="purl" style="text-align:center">
      <img src="/api/public-link/qr.png" alt="QR Code do link de agendamento" style="width:240px;height:240px;margin:16px auto;display:block;border:1px solid var(--line);border-radius:8px">
      ${!P.settings.public_base_url && /localhost|127\.0\.0\.1/.test(url) ? `<div class="alert alert-warn small">O link usa "localhost". Para celulares, configure o endereço público em Configurações.</div>` : ''}
    </div>
    <div class="df"><button class="btn" id="cpu">Copiar link</button><a class="btn btn-pri" href="/api/public-link/qr.png" download="qrcode-agendamento.png">Baixar QR Code</a><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Abrir página</a></div>`);
  ov.querySelector('#cpu').onclick = async () => toast(await copyText(url) ? 'Link copiado.' : 'Não foi possível copiar.');
}

// ================= AGENDA =================
function agenda() {
  const f = P.filters;
  const active = Object.values(f).some(Boolean);
  if (P.showFilters === undefined) P.showFilters = false;
  $('#main').innerHTML = `
    <div class="kpis" id="kpis"></div>
    <div class="cal-bar">
      <div class="datebox" id="datebox"></div>
      <div class="grow"></div>
      <div class="seg" role="tablist">${[['dia', 'Dia'], ['semana', 'Semana'], ['lista', 'Lista']].map(([k, l]) => `<button data-view="${k}" class="${P.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn btn-icon filter-btn" id="ftoggle" title="Filtros" aria-label="Filtros" aria-expanded="${P.showFilters || active}">${ICON.filter}${active ? '<span class="dot"></span>' : ''}</button>
      ${P.perms.exportar ? `<button class="btn btn-icon" id="csv" title="Exportar CSV" aria-label="Exportar CSV">${ICON.download}</button>` : ''}
    </div>
    ${P.perms.criar_manual ? `<button class="fab" id="nova" title="Novo agendamento" aria-label="Novo agendamento">${ICON.plus}</button>` : ''}
    ${P.view === 'dia' ? `<div class="zoom" role="group" aria-label="Zoom da grade"><button id="zin" title="Aproximar" aria-label="Aproximar">+</button><button id="zout" title="Afastar" aria-label="Afastar">−</button></div>` : ''}
    <div class="filters card ${P.showFilters || active ? '' : 'collapsed'}" id="fpanel" style="padding:10px;margin-bottom:12px">
      <label>Doca<select id="f_dock"><option value="">Todas</option>${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}" ${+f.dock === i + 1 ? 'selected' : ''}>${String(i + 1).padStart(2, '0')}</option>`).join('')}</select></label>
      <label>Status<select id="f_status"><option value="">Todos</option>${STATUSES.map(s => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label>Empresa<input id="f_company" value="${esc(f.company)}" placeholder="Transp. ou fornecedor"></label>
      <label>Nota fiscal<input id="f_nf" value="${esc(f.nf)}"></label>
      <label>Placa<input id="f_plate" value="${esc(f.plate)}" class="upper"></label>
      <label>Protocolo<input id="f_protocol" value="${esc(f.protocol)}" class="upper"></label>
      <div><button class="btn btn-sm" id="fclear">Limpar filtros</button></div>
    </div>
    <div id="content"></div>`;
  $$('[data-view]').forEach(b => b.onclick = () => { P.view = b.dataset.view; agenda(); });
  for (const k of Object.keys(P.filters)) {
    const el = $('#f_' + k);
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', debounce(() => { P.filters[k] = el.value.trim(); agendaContent(); }, 300));
  }
  $('#fclear').onclick = () => { for (const k of Object.keys(P.filters)) P.filters[k] = ''; agenda(); };
  const zoom = (d) => { P.zoom = Math.max(96, Math.min(212, (P.zoom || 132) + d)); const g = $('#content .grid'); if (g) { g.style.setProperty('--cellw', P.zoom + 'px'); drawNowLine(); } };
  if ($('#zin')) { $('#zin').onclick = () => zoom(16); $('#zout').onclick = () => zoom(-16); }
  $('#ftoggle').onclick = () => { P.showFilters = $('#fpanel').classList.toggle('collapsed') ? false : true; $('#ftoggle').setAttribute('aria-expanded', String(P.showFilters)); if (P.showFilters) $('#f_protocol').focus(); };
  if ($('#csv')) $('#csv').onclick = () => downloadUrl('/api/bookings.csv?' + qs({ ...P.filters, ...range() }));
  if ($('#nova')) $('#nova').onclick = () => newBookingModal({ date: P.view === 'dia' ? P.date : null });
  agendaContent();
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function weekStart(d) { const wd = ymdParts(d).wd; return addDays(d, wd === 0 ? -6 : 1 - wd); }
function range() {
  if (P.view === 'dia') return { date_from: P.date, date_to: P.date };
  if (P.view === 'semana') { const s = weekStart(P.date); return { date_from: s, date_to: addDays(s, 6) }; }
  return { date_from: P.listFrom, date_to: P.listTo };
}

function dateboxHtml() {
  if (P.view === 'lista') return `<label class="small muted">De <input type="date" id="lf_from" value="${P.listFrom}"></label><label class="small muted">até <input type="date" id="lf_to" value="${P.listTo}"></label>`;
  const r = range();
  const label = P.view === 'dia' ? `${WD_LONG[ymdParts(P.date).wd]}, ${fmtDate(P.date)}` : `${fmtDate(r.date_from)} a ${fmtDate(r.date_to)}`;
  return `<button class="btn btn-sm" id="hoje">Hoje</button><button class="chev" id="prev" aria-label="Anterior">${ICON.left}</button><button class="chev" id="next" aria-label="Próximo">${ICON.right}</button>
    <label class="lbl" title="Escolher data">${label} ${ICON.down}<input type="date" id="pick" value="${P.date}" aria-label="Escolher data"></label>`;
}

async function agendaContent(silent) {
  $('#datebox').innerHTML = dateboxHtml();
  const step = P.view === 'semana' ? 7 : 1;
  if ($('#prev')) {
    $('#prev').onclick = () => { P.date = addDays(P.date, -step); agendaContent(); };
    $('#next').onclick = () => { P.date = addDays(P.date, step); agendaContent(); };
    $('#hoje').onclick = () => { P.date = P.today; agendaContent(); };
    $('#pick').onchange = (e) => { if (e.target.value) { P.date = e.target.value; agendaContent(); } };
  } else {
    $('#lf_from').onchange = (e) => { P.listFrom = e.target.value; agendaContent(); };
    $('#lf_to').onchange = (e) => { P.listTo = e.target.value; agendaContent(); };
  }
  if (!silent) $('#content').innerHTML = `<div class="empty">Carregando…</div>`;
  const r = range();
  const query = qs({ ...P.filters, ...r });
  const seq = P.seq = (P.seq || 0) + 1; // só a carga mais recente pode desenhar a tela
  const current = () => seq === P.seq && $('#content');
  try {
    const [stats] = await Promise.all([api('/api/stats?' + query)]);
    if (!current() || !$('#kpis')) return; // trocou de aba/visão enquanto carregava
    renderKpis(stats);
    if (P.view === 'dia') await renderDay(query, current);
    else if (P.view === 'semana') await renderWeek(r.date_from, current);
    else await renderList(query, current);
  } catch (e) {
    if (e.status === 401) return login();
    if ($('#content')) $('#content').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`;
  }
}

function renderKpis(s) {
  const by = s.by_status;
  const vol = Object.entries(s.volume).map(([u, q]) => `${fmtNum(q)} ${esc(u)}`).join(' · ') || '—';
  const k = (label, val, sub, icon, tone, cls = '') => `<div class="kpi ${cls}"><span class="kico ${tone}">${ICON[icon]}</span><small>${label}</small><b>${val}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  $('#kpis').innerHTML =
    k('Agendadas', by['Agendado'], 'aguardando chegada', 'agenda', 'k-blue') +
    k('No CD', by['Chegou ao CD'] + by['Em recebimento'], `${by['Chegou ao CD']} aguardando · ${by['Em recebimento']} em receb.`, 'truck', 'k-amber') +
    k('Concluídas', by['Concluído'], s.avg_receiving_min != null ? `tempo médio ${s.avg_receiving_min} min` : '', 'check', 'k-green') +
    k('Canceladas', by['Cancelado'], '', 'x', 'k-gray') +
    k('Não compareceram', by['Não compareceu'], '', 'clock', 'k-red') +
    `<div class="kpi"><span class="kico k-navy">${ICON.gauge}</span><small>Ocupação das docas</small><b>${fmtNum(s.occupancy.pct)}%</b><div class="bar"><i style="width:${Math.min(100, s.occupancy.pct)}%"></i></div><div class="sub">${s.occupancy.reserved} de ${s.occupancy.reserved + s.occupancy.free} janelas · ${s.occupancy.blocked} bloq.</div></div>` +
    k('Volume previsto', `<span style="font-size:17px">${vol}</span>`, s.avg_delay_min != null ? (s.avg_delay_min > 0 ? `chegada média: ${s.avg_delay_min} min de atraso` : `chegada média: ${Math.abs(s.avg_delay_min)} min adiantado`) : '', 'box', 'k-purple', 'wide');
}

function hasFilter() { return Object.values(P.filters).some(Boolean); }

async function renderDay(query, current = () => true) {
  const [g, matches] = await Promise.all([
    api('/api/grid?date=' + P.date),
    hasFilter() ? api('/api/bookings?' + query) : Promise.resolve(null),
  ]);
  if (!$('#content') || !current()) return;
  const ids = matches ? new Set(matches.bookings.map(b => b.id)) : null;
  if (!g.columns.length) {
    $('#content').innerHTML = `<div class="card empty">${g.holiday ? `Feriado: <b>${esc(g.holiday)}</b>. ` : ''}O CD não opera neste dia (sem janelas configuradas).</div>`;
    return;
  }
  const stCls = { 'Concluído': 's-concl', 'Chegou ao CD': 's-chegou', 'Em recebimento': 's-receb', 'Não compareceu': 's-noshow' };
  const head = `<tr><th class="dk">Doca</th>${g.columns.map(c => `<th data-s="${c.start}" data-e="${c.end}"><span class="hh">${hm(c.start)}</span><br>${hm(c.end)}</th>`).join('')}</tr>`;
  const rows = g.docks.map(d => {
    const dockDim = P.filters.dock && +P.filters.dock !== d.number;
    return `<tr class="${d.active ? '' : 'inactive'}"><th class="dk"><div class="dkh"><span class="dkn">${String(d.number).padStart(2, '0')}</span><div><b>${esc(d.name)}</b><small>${d.active ? (d.customHours ? 'calendário próprio' : 'disponível') : 'desativada'}</small></div></div></th>${g.columns.map(col => {
      const c = d.cells.find(x => x.start === col.start && x.end === col.end);
      if (!c) return `<td><span class="cell c-fechado" aria-label="Fechado"><span class="t">Fechado</span></span></td>`;
      const dim = dockDim || (ids && (!c.booking || !ids.has(c.booking.id))) ? ' dim' : '';
      const when = `${hm(c.start)}–${hm(c.end)}`;
      if (c.status === 'reservado') {
        const b = c.booking;
        return `<td><button class="cell c-reservado ${stCls[b.status] || ''} ${c.blockedBooking ? 'conf' : ''}${dim}" data-bid="${b.id}" title="${esc(`${b.protocol} · ${b.company} · ${fmtPlate(b.plate)} · ${b.volume} · ${b.status}${c.blockedBooking ? ' · ATENÇÃO: horário bloqueado (' + c.block.reason + ')' : ''}`)}">
          <span class="t">${c.blockedBooking ? '⚠ ' : ''}${esc(b.status === 'Agendado' ? 'Reservado' : b.status)}</span><span class="c">${esc(b.company)}</span><span class="p">${fmtPlate(b.plate)} · ${esc(b.volume)}</span></button></td>`;
      }
      if (c.status === 'bloqueado') return `<td><button class="cell c-bloqueado${dim}" data-block="${esc(c.block.reason)}" title="Bloqueado: ${esc(c.block.reason)}"><span class="t">Bloqueado</span><span class="c">${esc(c.block.reason)}</span></button></td>`;
      if (c.status === 'inativa') return `<td><span class="cell c-inativa${dim}"><span class="t">Doca inativa</span></span></td>`;
      return `<td><button class="cell c-livre ${c.bookable ? (P.perms.criar_manual ? 'canbook' : '') : 'nb'}${dim}" data-free="${c.start}" data-dock="${d.number}" data-lead="${c.lead || ''}" title="${dockLabel(d.number)} ${when}: livre${c.bookable ? '' : ' (fora do prazo de agendamento)'}">
        <span class="t">Livre</span>${c.bookable ? '' : '<span class="p">fora do prazo</span>'}</button></td>`;
    }).join('')}</tr>`;
  }).join('');
  $('#content').innerHTML = `
    <div class="legend"><span><i class="sw" style="background:#fff;box-shadow:inset 0 0 0 1px var(--line)"></i>Livre</span><span><i class="sw" style="background:var(--s-ag-bar)"></i>Reservado</span>
      <span><i class="sw" style="background:var(--s-ch-bar)"></i>Chegou</span><span><i class="sw" style="background:var(--s-rc-bar)"></i>Em recebimento</span>
      <span><i class="sw" style="background:var(--s-ok-bar)"></i>Concluído</span><span><i class="sw" style="background:var(--s-ns-bar)"></i>Não compareceu</span><span><i class="sw" style="background:#a3abb9"></i>Bloqueado</span>
      <span>⚠ reserva dentro de bloqueio</span>${g.holiday ? `<span><b>Feriado: ${esc(g.holiday)}</b></span>` : ''}${ids ? `<span><b>${ids.size}</b> agendamento(s) atendem aos filtros</span>` : ''}</div>
    <div class="gridwrap"><table class="grid" style="--cellw:${P.zoom || 132}px"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  drawNowLine();
  $$('#content [data-bid]').forEach(b => b.onclick = () => openBooking(+b.dataset.bid));
  $$('#content [data-block]').forEach(b => b.onclick = () => toast('Bloqueado: ' + b.dataset.block));
  $$('#content [data-free]').forEach(b => b.onclick = () => {
    if (b.dataset.lead) return toast({ PASSADO: 'Este horário já passou.', ANTECEDENCIA: 'Fora da antecedência mínima configurada.', LIMITE_DIAS: 'Além do limite de dias para agendamento.' }[b.dataset.lead] || 'Horário indisponível.', 'err');
    if (P.perms.criar_manual) newBookingModal({ date: P.date, start: +b.dataset.free, dock: +b.dataset.dock });
  });
}

// Linha vermelha do horário atual (só no dia de hoje)
function drawNowLine() {
  const wrap = $('#content .gridwrap'); if (!wrap) return;
  wrap.querySelectorAll('.nowline').forEach(x => x.remove());
  const nowStr = nowLocalInput(P.settings.timezone);
  if (nowStr.slice(0, 10) !== P.date) return;
  const now = +nowStr.slice(11, 13) * 60 + +nowStr.slice(14, 16);
  const ths = [...wrap.querySelectorAll('thead th[data-s]')];
  if (!ths.length || now < +ths[0].dataset.s || now > +ths[ths.length - 1].dataset.e) return;
  let x = null;
  for (let i = 0; i < ths.length; i++) {
    const s = +ths[i].dataset.s, e = +ths[i].dataset.e;
    if (now >= s && now <= e) { x = ths[i].offsetLeft + ((now - s) / (e - s)) * ths[i].offsetWidth; break; }
    if (i + 1 < ths.length && now > e && now < +ths[i + 1].dataset.s) { x = ths[i].offsetLeft + ths[i].offsetWidth; break; }
  }
  if (x == null) return;
  const line = document.createElement('div');
  line.className = 'nowline'; line.style.left = x + 'px'; line.style.height = wrap.querySelector('table').offsetHeight + 'px';
  line.innerHTML = `<span>${nowStr.slice(11)}</span>`;
  line.title = 'Agora';
  wrap.appendChild(line);
}

async function renderWeek(start, current = () => true) {
  const w = await api('/api/week?start=' + start);
  if (!$('#content') || !current()) return;
  const head = `<tr><th class="dk">Doca</th>${w.days.map(d => `<th><button class="btn-link" data-day="${d.date}">${fmtDateShort(d.date)}</button>${d.holiday ? `<br><span class="small">Feriado</span>` : ''}</th>`).join('')}</tr>`;
  const docks = w.days[0].docks.map(d => d.number).filter(n => !P.filters.dock || +P.filters.dock === n);
  const rows = docks.map(n => `<tr><th class="dk">${dockLabel(n)}</th>${w.days.map(day => {
    const d = day.docks.find(x => x.number === n);
    if (!d.total) return `<td><span class="small muted">Fechado</span></td>`;
    const open = d.reservado + d.livre;
    const pct = open ? Math.round(d.reservado / open * 100) : 0;
    return `<td><button class="wkc" data-day="${day.date}" title="${d.reservado} reservadas, ${d.livre} livres, ${d.bloqueado} bloqueadas">
      <b>${d.reservado}</b>/${open} reservadas<div class="bar"><i style="width:${pct}%"></i></div><span class="small muted">${d.livre} livres${d.bloqueado ? ` · ${d.bloqueado} bloq.` : ''}${d.active ? '' : ' · inativa'}</span></button></td>`;
  }).join('')}</tr>`).join('');
  $('#content').innerHTML = `<p class="small muted">Clique em um dia para abrir a grade diária.</p><div class="gridwrap"><table class="grid wk"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  $$('#content [data-day]').forEach(b => b.onclick = () => { P.date = b.dataset.day; P.view = 'dia'; agenda(); });
}

async function renderList(query, current = () => true) {
  const { bookings } = await api('/api/bookings?' + query);
  if (!$('#content') || !current()) return;
  if (!bookings.length) { $('#content').innerHTML = `<div class="card empty">Nenhum agendamento encontrado com esses filtros.</div>`; return; }
  $('#content').innerHTML = `<p class="small muted">${bookings.length} agendamento(s)</p><div class="gridwrap" style="max-height:none"><table class="list"><thead><tr>
    <th>Data</th><th>Horário</th><th>Doca</th><th>Status</th><th>Empresa</th><th>Placa</th><th>Notas fiscais</th><th class="num">Volume</th><th>Protocolo</th><th>Chegada</th><th class="num">Atraso</th><th class="num">Receb.</th></tr></thead><tbody>
    ${bookings.map(b => `<tr data-bid="${b.id}"><td>${fmtDateShort(b.date)}</td><td>${b.start}–${b.end}</td><td>${String(b.dock_number).padStart(2, '0')}</td>
      <td><span class="badge ${statusClass(b.status)}">${esc(b.status)}</span></td><td>${esc(b.company)}</td><td class="mono">${fmtPlate(b.plate)}</td>
      <td>${esc(b.invoices.join(', '))}</td><td class="num">${fmtNum(b.volume_qty)} ${esc(b.volume_unit)}</td><td class="mono">${esc(b.protocol)}</td>
      <td>${esc(b.arrived_br.slice(11))}</td><td class="num">${b.delay_min != null ? b.delay_min + ' min' : ''}</td><td class="num">${b.receiving_min != null ? b.receiving_min + ' min' : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  $$('#content tr[data-bid]').forEach(r => r.onclick = () => openBooking(+r.dataset.bid));
}

// ================= DETALHE DO AGENDAMENTO =================
const ACTION_LABEL = {
  criacao: 'Agendamento criado', edicao: 'Dados editados', reagendamento: 'Reagendado', troca_doca: 'Troca de doca',
  reagendamento_troca_doca: 'Reagendado com troca de doca', cancelamento: 'Cancelado', status: 'Andamento atualizado',
  mantido_em_bloqueio: 'Mantido em horário bloqueado', atingido_por_feriado: 'Atingido por feriado',
  confirmacao: 'Recebimento confirmado', correcao_recebimento: 'Confirmação corrigida', ocorrencia: 'Ocorrência registrada', ocorrencia_tratada: 'Ocorrência tratada', discrepancia: 'Discrepância registrada',
};
const FIELD_LABEL = { driver_name: 'Motorista', driver_phone: 'Telefone', carrier: 'Transportadora', supplier: 'Fornecedor', cnpj: 'CNPJ', email: 'E-mail', plate: 'Placa', trailer_plate: 'Placa carreta', invoices: 'Notas fiscais', volume_qty: 'Quantidade', volume_unit: 'Unidade', notes: 'Observações' };

function histDetails(h) {
  const d = h.details; if (!d) return '';
  if (h.action === 'edicao') return Object.entries(d).map(([k, v]) => `${FIELD_LABEL[k] || k}: “${esc(v.de ?? '—')}” → “${esc(v.para ?? '—')}”`).join('<br>');
  if (h.action === 'confirmacao' || h.action === 'correcao_recebimento') return `Conferente: ${esc(d.conferente)} · chegada ${esc(d.chegada.slice(11))} · início ${esc(d.inicio.slice(11))} · fim ${esc(d.fim.slice(11))}${d.ocorrencias && d.ocorrencias.length ? ' · ocorrências: ' + d.ocorrencias.map(esc).join(', ') : ' · sem ocorrência'}`;
  if (h.action === 'ocorrencia') return `${esc(d.tipo)} · por ${esc(d.registrado_por)} · ${d.fotos} foto(s)`;
  if (h.action === 'ocorrencia_tratada') return esc(d.tipo);
  if (h.action === 'discrepancia') return `NF ${esc(d.nf)} · pedido ${esc(d.pedido)} · ${d.itens} item(ns) · por ${esc(d.registrado_por)}`;
  if (d.de && d.para) return `${esc(d.de)} → ${esc(d.para)}${d.registrado_em ? ` (registrado: ${esc(d.registrado_em)})` : ''}`;
  if (h.action === 'criacao') return `${esc(d.data)} ${esc(d.horario)} · Doca ${String(d.doca).padStart(2, '0')} · ${d.origem === 'manual' ? 'criado pela equipe do CD' : 'pelo link público'}`;
  return '';
}

async function openBooking(id, existing) {
  let data;
  try { data = await api('/api/bookings/' + id); } catch (e) { return toast(e.message, 'err'); }
  const b = data.booking;
  const url = `${location.origin}/c/${b.token}`;
  const next = {
    'Agendado': [['Chegou ao CD', 'Registrar chegada', 'btn-pri'], ['Em recebimento', 'Iniciar recebimento', ''], ['Não compareceu', 'Não compareceu', 'btn-danger']],
    'Chegou ao CD': [['Em recebimento', 'Iniciar recebimento', 'btn-pri'], ['Agendado', 'Desfazer chegada', '']],
    'Em recebimento': [['Chegou ao CD', 'Desfazer início', '']],
    'Concluído': [['Em recebimento', 'Reabrir recebimento', '']],
  }[b.status] || [];
  const canConfirm = ['Agendado', 'Chegou ao CD', 'Em recebimento', 'Concluído'].includes(b.status);
  const canOcc = ['Chegou ao CD', 'Em recebimento', 'Concluído'].includes(b.status);
  const occs = data.occurrences || [];
  const canMove = ['Agendado', 'Chegou ao CD'].includes(b.status);
  const html = `
    <div class="dh"><div><div class="small muted">Protocolo</div><h2 class="mono">${esc(b.protocol)}</h2>
      <span class="badge ${statusClass(b.status)}">${esc(b.status)}</span> <span class="small muted">${b.source === 'manual' ? 'Criado pela equipe' : 'Link público'}</span></div>
      <button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db">
      <div class="slot-pick"><div><small>Data</small><b>${fmtDate(b.date)}</b><small>${WD_LONG[ymdParts(b.date).wd]}</small></div><div><small>Horário</small><b>${b.start}</b><small>até ${b.end}</small></div><div><small>Doca</small><b>${String(b.dock_number).padStart(2, '0')}</b><small>${esc(b.dock_name)}</small></div></div>
      ${next.length || canConfirm ? `<div class="sec"><h3>Andamento</h3>
        <div class="toolbar">${canConfirm ? `<button class="btn btn-acc" id="b_confirm">${b.status === 'Concluído' ? 'Corrigir horários / conferente' : '✓ Confirmar recebimento'}</button>` : ''}${next.map(([s, l, c]) => `<button class="btn ${c}" data-st="${s}">${l}</button>`).join('')}</div>
        <details class="small"><summary>Registrar em outro horário</summary><label class="fld" style="margin-top:6px"><span>Data e hora do registro</span><input type="datetime-local" id="st_at" class="inp"></label></details></div>` : ''}
      <div class="sec"><div class="timeline">
        <div><small>Chegada</small><b>${b.arrived_br ? esc(b.arrived_br.slice(11)) : '—'}</b></div>
        <div><small>Início do recebimento</small><b>${b.receiving_start_br ? esc(b.receiving_start_br.slice(11)) : '—'}</b></div>
        <div><small>Fim do recebimento</small><b>${b.receiving_end_br ? esc(b.receiving_end_br.slice(11)) : '—'}</b></div></div>
        <div class="metrics">${b.delay_min != null ? `<span>Chegada: <b class="${b.delay_min > 15 ? 'late' : ''}">${b.delay_min > 0 ? b.delay_min + ' min de atraso' : Math.abs(b.delay_min) + ' min adiantado'}</b></span>` : ''}
          ${b.received_by ? `<span>Conferente: <b>${esc(b.received_by)}</b></span>` : ''}
          ${b.wait_min != null ? `<span>Espera até a descarga: <b>${b.wait_min} min</b></span>` : ''}${b.receiving_min != null ? `<span>Tempo de recebimento: <b>${b.receiving_min} min</b></span>` : ''}</div></div>
      ${canOcc || occs.length ? `<div class="sec"><div class="toolbar" style="margin-bottom:6px"><h3 style="margin:0">Ocorrências (${occs.length})</h3><span class="grow"></span>${canOcc ? '<button class="btn btn-sm" id="b_occ">+ Registrar ocorrência</button>' : ''}</div><div id="occbox">${occurrencesHtml(occs)}</div></div>` : ''}
      <div class="sec"><h3>Entrega</h3><dl class="kv">
        <dt>Notas fiscais</dt><dd><div class="chips">${b.invoices.map(n => `<span class="chip mono">${esc(n)}</span>`).join('')}</div></dd>
        <dt>Volume</dt><dd>${fmtNum(b.volume_qty)} ${esc(b.volume_unit)}</dd>${b.notes ? `<dt>Observações</dt><dd>${esc(b.notes)}</dd>` : ''}</dl></div>
      <div class="sec"><h3>Empresa e motorista</h3><dl class="kv">
        ${b.carrier ? `<dt>Transportadora</dt><dd>${esc(b.carrier)}</dd>` : ''}${b.supplier ? `<dt>Fornecedor</dt><dd>${esc(b.supplier)}</dd>` : ''}
        ${b.cnpj ? `<dt>CNPJ</dt><dd>${fmtCnpj(b.cnpj)}</dd>` : ''}${b.email ? `<dt>E-mail</dt><dd><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></dd>` : ''}
        <dt>Motorista</dt><dd>${esc(b.driver_name)}</dd><dt>Telefone</dt><dd><a href="https://wa.me/55${b.driver_phone}" target="_blank" rel="noopener">${fmtPhone(b.driver_phone)}</a></dd>
        <dt>Placa</dt><dd class="mono">${fmtPlate(b.plate)}${b.trailer_plate ? ` · carreta ${fmtPlate(b.trailer_plate)}` : ''}</dd>
        <dt>Link do motorista</dt><dd><button class="btn btn-sm" id="cplink">Copiar link de consulta</button></dd></dl></div>
      <div class="sec"><h3>Histórico</h3><ul class="hist">${data.history.slice().reverse().map(h => `<li><b>${esc(ACTION_LABEL[h.action] || h.action)}</b> · ${esc(h.user_name || '')} <span class="when">${esc(h.created_br)}</span>
        ${h.reason ? `<div>Motivo: ${esc(h.reason)}</div>` : ''}<div class="muted">${histDetails(h)}</div></li>`).join('')}</ul></div>
    </div>
    <div class="df">
      ${b.status !== 'Cancelado' && P.perms.cancelar && canMove ? `<button class="btn btn-danger" id="b_cancel">Cancelar agendamento</button>` : ''}
      <span style="flex:1"></span>
      ${P.perms.editar && ['Agendado', 'Chegou ao CD', 'Em recebimento'].includes(b.status) ? `<button class="btn" id="b_edit">Editar dados</button>` : ''}
      ${canMove && P.perms.trocar_doca ? `<button class="btn" id="b_dock">Trocar doca</button>` : ''}
      ${canMove && P.perms.reagendar ? `<button class="btn btn-pri" id="b_move">Reagendar</button>` : ''}
    </div>`;
  const ov = existing || openLayer('', 'drawer');
  ov.querySelector('.drawer').innerHTML = html;
  ov.querySelectorAll('[data-close]').forEach(x => x.onclick = () => closeLayer(ov));
  const refresh = () => { openBooking(id, ov); if (P.tab === 'agenda') agendaContent(true); };
  ov.querySelector('#cplink').onclick = async () => toast(await copyText(url) ? 'Link copiado.' : 'Não foi possível copiar.');
  ov.querySelectorAll('[data-st]').forEach(btn => btn.onclick = async () => {
    const at = ov.querySelector('#st_at') && ov.querySelector('#st_at').value;
    let reason = null;
    if (btn.dataset.st === 'Não compareceu' && !(await askConfirm('Registrar que o veículo não compareceu? A janela será liberada.', 'Registrar não comparecimento', true))) return;
    if (['Agendado'].includes(btn.dataset.st) || (btn.textContent.startsWith('Desfazer') || btn.textContent.startsWith('Reabrir'))) { reason = await askText('Corrigir andamento', 'Motivo da correção', { minLength: 3, okLabel: 'Confirmar correção' }); if (!reason) return; }
    try {
      await api(`/api/bookings/${id}/status`, { method: 'POST', body: { status: btn.dataset.st, at: at ? new Date(at).toISOString() : undefined, reason } });
      toast('Andamento registrado: ' + btn.dataset.st); refresh();
    } catch (e) { toast(e.message, 'err'); }
  });
  const on = (sel, fn) => { const el = ov.querySelector(sel); if (el) el.onclick = fn; };
  on('#b_cancel', () => cancelModal(b, refresh));
  on('#b_confirm', () => confirmModal(b, refresh));
  on('#b_occ', () => addOccurrenceModal(b, refresh));
  if (ov.querySelector('#occbox')) wireOccurrences(ov.querySelector('#occbox'), occs, refresh);
  on('#b_edit', () => editModal(b, refresh));
  on('#b_move', () => moveModal(b, refresh, false));
  on('#b_dock', () => moveModal(b, refresh, true));
  ov._onclose = () => { if (P.tab === 'agenda') agendaContent(true); if (ov._after) ov._after(); };
  return ov;
}

function cancelModal(b, done) {
  const ov = openLayer(`<div class="dh"><h2>Cancelar ${esc(b.protocol)}</h2><button class="x" data-close>×</button></div>
    <div class="db"><p>${fmtDate(b.date)} · ${b.start}–${b.end} · ${dockLabel(b.dock_number)} · ${esc(b.company)}</p><div id="cm"></div>
    <label class="fld"><span>Motivo do cancelamento</span><textarea id="creason" rows="3" class="inp" required></textarea></label>
    <p class="small muted">A janela será liberada se ainda estiver dentro das regras de disponibilidade.</p></div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-danger solid" id="cok">Cancelar agendamento</button></div>`);
  ov.querySelector('#cok').onclick = async () => {
    const reason = ov.querySelector('#creason').value.trim();
    if (!reason) return ov.querySelector('#cm').innerHTML = `<div class="alert alert-err">Informe o motivo.</div>`;
    try { await api(`/api/bookings/${b.id}/cancel`, { method: 'POST', body: { reason } }); closeLayer(ov); toast('Agendamento cancelado.'); done(); }
    catch (e) { ov.querySelector('#cm').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; }
  };
}

function editModal(b, done) {
  const ov = openLayer(`<div class="dh"><h2>Editar dados · ${esc(b.protocol)}</h2><button class="x" data-close>×</button></div>
    <div class="db"><div id="em"></div><form id="ef" novalidate>${bookingFieldsHtml(P.settings, b)}
    <label class="fld"><span>Motivo da alteração <span class="opt">(opcional)</span></span><input name="reason" class="inp"></label></form></div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="eok">Salvar</button></div>`);
  const f = ov.querySelector('#ef'); wireBookingFields(f);
  ov.querySelector('#eok').onclick = async () => {
    const v = readBookingFields(f);
    if (!showFieldErrors(f, checkBookingFields(P.settings, v))) return;
    try { await api(`/api/bookings/${b.id}`, { method: 'PUT', body: v }); closeLayer(ov); toast('Dados atualizados.'); done(); }
    catch (e) { if (e.fields) showFieldErrors(f, e.fields); ov.querySelector('#em').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; }
  };
}

// Seletor de vaga (data → horário → doca), usado em reagendamento e agendamento manual.
function slotPicker(container, { date, onPick, sameTimeOf }) {
  const st = { date: date || P.today, pick: null };
  const draw = async () => {
    container.innerHTML = `<label class="fld"><span>Data</span><input type="date" class="inp" id="sp_date" value="${st.date}" min="${P.today}"></label><div id="sp_list" class="slotlist"><div class="muted small">Carregando…</div></div>`;
    container.querySelector('#sp_date').onchange = (e) => { st.date = e.target.value; st.pick = null; onPick(null); draw(); };
    try {
      let slots;
      if (sameTimeOf) {
        const g = await api('/api/grid?date=' + sameTimeOf.date);
        const docks = g.docks.filter(d => d.active && d.cells.some(c => c.start <= sameTimeOf.start_min && c.end >= sameTimeOf.end_min) &&
          d.cells.filter(c => c.start < sameTimeOf.end_min && c.end > sameTimeOf.start_min).every(c => c.status === 'livre'));
        slots = [{ start: sameTimeOf.start_min, end: sameTimeOf.end_min, label: `${hm(sameTimeOf.start_min)} – ${hm(sameTimeOf.end_min)}`, docks }];
        container.querySelector('.fld').classList.add('hidden');
      } else slots = (await api('/api/slots?date=' + st.date)).slots;
      const list = container.querySelector('#sp_list');
      if (!slots.length || !slots.some(s => s.docks.length)) { list.innerHTML = `<div class="alert alert-warn">Nenhuma vaga disponível ${sameTimeOf ? 'neste horário em outra doca' : 'nesta data'}.</div>`; return; }
      list.innerHTML = slots.filter(s => s.docks.length).map(s => `<div class="slotrow"><b>${s.label}</b>${s.docks.map(d => `<button class="dockbtn" data-s="${s.start}" data-d="${d.number}" aria-label="${s.label} ${dockLabel(d.number)}">${String(d.number).padStart(2, '0')}</button>`).join('')}</div>`).join('');
      list.querySelectorAll('.dockbtn').forEach(btn => btn.onclick = () => {
        list.querySelectorAll('.dockbtn.sel').forEach(x => x.classList.remove('sel'));
        btn.classList.add('sel');
        st.pick = { date: st.date, start: +btn.dataset.s, dock_number: +btn.dataset.d };
        onPick(st.pick);
      });
    } catch (e) { container.querySelector('#sp_list').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; }
  };
  draw();
  return { reload: draw, preselect(start, dock) { const btn = container.querySelector(`.dockbtn[data-s="${start}"][data-d="${dock}"]`); if (btn) btn.click(); } };
}

function moveModal(b, done, dockOnly) {
  const ov = openLayer(`<div class="dh"><h2>${dockOnly ? 'Trocar doca' : 'Reagendar'} · ${esc(b.protocol)}</h2><button class="x" data-close>×</button></div>
    <div class="db"><p class="muted">Atual: ${fmtDate(b.date)} · ${b.start}–${b.end} · ${dockLabel(b.dock_number)}</p><div id="mm"></div>
    <div id="mpick"></div>
    <label class="fld" style="margin-top:12px"><span>Motivo</span><input class="inp" id="mreason" required></label>
    <p class="small muted">A troca é feita numa única operação: se a nova vaga não puder ser reservada, o horário atual é mantido.</p></div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="mok" disabled>Confirmar</button></div>`);
  let pick = null;
  const picker = slotPicker(ov.querySelector('#mpick'), { date: b.date, sameTimeOf: dockOnly ? b : null, onPick: (p) => { pick = p; ov.querySelector('#mok').disabled = !p; } });
  ov.querySelector('#mok').onclick = async () => {
    const reason = ov.querySelector('#mreason').value.trim();
    if (!reason) return ov.querySelector('#mm').innerHTML = `<div class="alert alert-err">Informe o motivo.</div>`;
    try {
      await api(`/api/bookings/${b.id}/move`, { method: 'POST', body: dockOnly ? { dock_number: pick.dock_number, reason } : { ...pick, reason } });
      closeLayer(ov); toast(dockOnly ? 'Doca alterada.' : 'Agendamento reagendado.'); done();
    } catch (e) {
      ov.querySelector('#mm').innerHTML = `<div class="alert alert-err">${esc(e.message)} O horário original foi mantido.</div>`;
      picker.reload(); pick = null; ov.querySelector('#mok').disabled = true;
    }
  };
}

function newBookingModal(pre = {}) {
  const ov = openLayer(`<div class="dh"><h2>Novo agendamento (equipe do CD)</h2><button class="x" data-close>×</button></div>
    <div class="db"><div id="nm"></div><div class="cols" style="grid-template-columns:1fr 1fr">
      <form id="nf" novalidate>${bookingFieldsHtml(P.settings, {})}</form>
      <div><h3 class="small" style="text-transform:uppercase;color:var(--pri2)">Vaga</h3><div id="npick"></div></div></div></div>
    <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn btn-pri" id="nok" disabled>Confirmar agendamento</button></div>`);
  ov.querySelector('.modal').style.width = 'min(1080px, 100%)';
  const f = ov.querySelector('#nf'); wireBookingFields(f);
  let pick = null;
  const picker = slotPicker(ov.querySelector('#npick'), { date: pre.date || P.date, onPick: (p) => { pick = p; ov.querySelector('#nok').disabled = !p; } });
  if (pre.start != null) setTimeout(() => picker.preselect(pre.start, pre.dock), 400);
  ov.querySelector('#nok').onclick = async () => {
    const v = readBookingFields(f);
    if (!showFieldErrors(f, checkBookingFields(P.settings, v))) return;
    const btn = ov.querySelector('#nok'); btn.disabled = true;
    try {
      const r = await api('/api/bookings', { method: 'POST', body: { ...v, ...pick } });
      closeLayer(ov); toast(`Agendamento ${r.booking.protocol} criado.`);
      if (P.tab === 'agenda') agendaContent(true);
      openBooking(r.booking.id);
    } catch (e) {
      if (e.fields) showFieldErrors(f, e.fields);
      ov.querySelector('#nm').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`;
      if (e.status === 409) { picker.reload(); pick = null; } else btn.disabled = false;
    }
  };
}

// ================= DOCAS E BLOQUEIOS =================
function hoursToText(list) { return (list || []).map(r => `${r.start}-${r.end}`).join(', '); }
function textToHours(t) {
  return String(t || '').split(',').map(x => x.trim()).filter(Boolean).map(x => { const [a, b] = x.split(/\s*[-–a]\s*/); return { start: (a || '').trim(), end: (b || '').trim() }; });
}

async function docasTab() {
  $('#main').innerHTML = `<div class="cols">
    <div class="card"><h2 style="font-size:16px">Docas</h2><div id="docks"></div></div>
    <div><div class="card" style="margin-bottom:14px"><h2 style="font-size:16px">Bloqueios</h2><div id="blocks"></div></div>
    <div class="card"><h2 style="font-size:16px">Feriados (CD fechado)</h2><div id="hol"></div></div></div></div>`;
  loadDocks(); loadBlocks(); loadHolidays();
}

async function loadDocks() {
  const { docks } = await api('/api/docks');
  const adm = isAdmin();
  $('#docks').innerHTML = `<table class="list"><thead><tr><th>Nº</th><th>Nome</th><th>Ativa</th><th>Calendário</th>${adm ? '<th></th>' : ''}</tr></thead><tbody>
    ${docks.map(d => `<tr data-id="${d.id}"><td><b>${String(d.number).padStart(2, '0')}</b></td>
      <td>${adm ? `<input class="inp" style="min-height:34px;padding:5px 8px" name="name" value="${esc(d.name)}">` : esc(d.name)}</td>
      <td>${adm ? `<input type="checkbox" name="active" ${d.active ? 'checked' : ''} aria-label="Doca ativa">` : (d.active ? 'Sim' : 'Não')}</td>
      <td>${d.hours ? 'Próprio' : 'Padrão do CD'} ${adm ? `<button class="btn-link" data-cal>editar</button>` : ''}</td>
      ${adm ? `<td><button class="btn btn-sm" data-save>Salvar</button></td>` : ''}</tr>`).join('')}</tbody></table>`;
  if (!adm) return;
  $$('#docks tr[data-id]').forEach(tr => {
    const d = docks.find(x => x.id === +tr.dataset.id);
    tr.querySelector('[data-save]').onclick = () => saveDock(d.id, { name: tr.querySelector('[name=name]').value, active: tr.querySelector('[name=active]').checked });
    tr.querySelector('[data-cal]').onclick = () => dockCalendar(d);
  });
}
async function saveDock(id, body) {
  try { await api('/api/docks/' + id, { method: 'PUT', body }); toast('Doca salva.'); loadDocks(); }
  catch (e) {
    if (e.code === 'AFETA_AGENDAMENTOS') affectedModal(e.message, e.affected, () => saveDock(id, { ...body, confirm: true }), () => saveDock(id, body));
    else toast(e.message, 'err');
  }
}
function dockCalendar(d) {
  const h = d.hours || P.settings.week_hours;
  const ov = openLayer(`<div class="dh"><h2>Calendário · ${dockLabel(d.number)}</h2><button class="x" data-close>×</button></div>
    <div class="db"><label class="chk"><input type="checkbox" id="usedef" ${d.hours ? '' : 'checked'}> Usar o horário padrão do CD</label>
    <div id="wk" class="${d.hours ? '' : 'dim'}">${[1, 2, 3, 4, 5, 6, 0].map(i => `<div class="wkrow"><span>${WD_LONG[i]}</span><input class="inp" data-wd="${i}" value="${esc(hoursToText(h[i]))}" placeholder="Fechado"></div>`).join('')}</div>
    <p class="small muted">Formato: 07:00-12:00, 13:00-17:00. Deixe vazio para fechado. Intervalos globais e duração das janelas vêm das Configurações.</p></div>
    <div class="df"><button class="btn" data-close>Cancelar</button><button class="btn btn-pri" id="calok">Salvar</button></div>`);
  ov.querySelector('#usedef').onchange = (e) => ov.querySelector('#wk').classList.toggle('dim', e.target.checked);
  ov.querySelector('#calok').onclick = async () => {
    let hours = null;
    if (!ov.querySelector('#usedef').checked) { hours = {}; ov.querySelectorAll('[data-wd]').forEach(i => { hours[i.dataset.wd] = textToHours(i.value); }); }
    try { await api('/api/docks/' + d.id, { method: 'PUT', body: { hours } }); closeLayer(ov); toast('Calendário salvo.'); loadDocks(); }
    catch (e) { toast(e.message, 'err'); }
  };
}

function affectedModal(msg, affected, onConfirm, onRecheck) {
  const ov = openLayer(`<div class="dh"><h2>Agendamentos afetados</h2><button class="x" data-close>×</button></div>
    <div class="db"><div class="alert alert-warn">${esc(msg)}</div>
    <p class="small">Abra cada agendamento para reagendar, trocar de doca ou cancelar. Depois clique em <b>Verificar novamente</b>. Se aplicar mesmo assim, os agendamentos que restarem serão mantidos e marcados com ⚠ na grade.</p>
    <table class="list"><thead><tr><th>Data</th><th>Horário</th><th>Doca</th><th>Empresa</th><th>Protocolo</th><th></th></tr></thead><tbody>
    ${affected.map(a => `<tr><td>${fmtDateShort(a.date)}</td><td>${a.start}–${a.end}</td><td>${String(a.dock_number).padStart(2, '0')}</td><td>${esc(a.company)}</td><td class="mono">${esc(a.protocol)}</td><td><button class="btn btn-sm" data-open="${a.id}">Tratar</button></td></tr>`).join('')}
    </tbody></table></div>
    <div class="df"><button class="btn" data-close>Voltar sem aplicar</button><button class="btn" id="recheck">Verificar novamente</button><button class="btn btn-acc" id="force">Aplicar mesmo assim</button></div>`);
  ov.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => { const d = await openBooking(+b.dataset.open); if (d) d._after = () => {}; });
  ov.querySelector('#recheck').onclick = () => { closeLayer(ov); onRecheck(); };
  ov.querySelector('#force').onclick = () => { closeLayer(ov); onConfirm(); };
}

async function loadBlocks() {
  const { blocks } = await api('/api/blocks');
  const canB = P.perms.bloquear;
  const kindL = { pontual: 'Pontual', recorrente: 'Recorrente', manutencao: 'Manutenção' };
  $('#blocks').innerHTML = `
    ${canB ? `<form id="bf" class="card" style="background:#fafbfb;margin-bottom:12px">
      <div class="row2"><label class="fld"><span>Tipo</span><select name="kind" class="inp"><option value="pontual">Pontual</option><option value="manutencao">Manutenção</option><option value="recorrente">Recorrente</option></select></label>
      <label class="fld"><span>Doca</span><select name="dock_number" class="inp"><option value="">Todas as docas</option>${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">${dockLabel(i + 1)}</option>`).join('')}</select></label></div>
      <div class="row2"><label class="fld"><span>De</span><input type="date" name="start_date" class="inp" value="${P.today}" required></label><label class="fld"><span>Até <span class="opt">(vazio = mesmo dia; recorrente = sem fim)</span></span><input type="date" name="end_date" class="inp"></label></div>
      <div class="row2"><label class="fld"><span>Hora inicial <span class="opt">(vazio = dia todo)</span></span><input type="time" name="start_time" class="inp" step="300"></label><label class="fld"><span>Hora final</span><input type="time" name="end_time" class="inp" step="300"></label></div>
      <div id="wds" class="hidden fld"><span style="font-weight:600;font-size:14px">Dias da semana</span><div class="toolbar">${[1, 2, 3, 4, 5, 6, 0].map(i => `<label class="chk"><input type="checkbox" value="${i}">${WD[i]}</label>`).join('')}</div></div>
      <label class="fld"><span>Motivo</span><input name="reason" class="inp" required placeholder="Ex.: manutenção da niveladora"></label>
      <button class="btn btn-pri">Verificar impacto e bloquear</button></form>` : `<p class="small muted">Seu perfil pode consultar os bloqueios, mas não criar.</p>`}
    ${blocks.length ? `<table class="list"><thead><tr><th>Tipo</th><th>Doca</th><th>Período</th><th>Horário</th><th>Motivo</th>${canB ? '<th></th>' : ''}</tr></thead><tbody>
      ${blocks.map(b => `<tr><td>${kindL[b.kind]}</td><td>${b.dock_number ? String(b.dock_number).padStart(2, '0') : 'Todas'}</td>
        <td>${fmtDate(b.start_date)}${b.end_date !== b.start_date ? ' a ' + (b.end_date === '2099-12-31' ? 'sem fim' : fmtDate(b.end_date)) : ''}${b.weekdays ? '<br><span class="small">' + b.weekdays.map(w => WD[w]).join(', ') + '</span>' : ''}</td>
        <td>${b.start_time ? b.start_time + '–' + b.end_time : 'Dia todo'}</td><td>${esc(b.reason)}<br><span class="small muted">${esc(b.created_by_name || '')}</span></td>
        ${canB ? `<td><button class="btn btn-sm btn-danger" data-del="${b.id}">Remover</button></td>` : ''}</tr>`).join('')}</tbody></table>` : '<p class="muted small">Nenhum bloqueio ativo.</p>'}`;
  if (!canB) return;
  const f = $('#bf');
  f.kind.onchange = () => $('#wds').classList.toggle('hidden', f.kind.value !== 'recorrente');
  f.onsubmit = (e) => {
    e.preventDefault();
    const body = { kind: f.kind.value, dock_number: f.dock_number.value || null, start_date: f.start_date.value, end_date: f.end_date.value || null,
      start_time: f.start_time.value || null, end_time: f.end_time.value || null, reason: f.reason.value.trim(),
      weekdays: $$('#wds input:checked').map(i => +i.value) };
    applyBlock(body);
  };
  $$('#blocks [data-del]').forEach(b => b.onclick = async () => { if (!(await askConfirm('Remover este bloqueio? As janelas voltam a ficar disponíveis.', 'Remover bloqueio', true))) return; await api('/api/blocks/' + b.dataset.del, { method: 'DELETE' }); toast('Bloqueio removido.'); loadBlocks(); });
}
async function applyBlock(body) {
  try { const r = await api('/api/blocks', { method: 'POST', body }); toast(r.kept ? `Bloqueio aplicado. ${r.kept} agendamento(s) mantido(s) com alerta.` : 'Bloqueio aplicado.'); loadBlocks(); }
  catch (e) {
    if (e.code === 'AFETA_AGENDAMENTOS') affectedModal(e.message, e.affected, () => applyBlock({ ...body, confirm: true }), () => applyBlock(body));
    else toast(e.message, 'err');
  }
}

async function loadHolidays() {
  const { holidays } = await api('/api/holidays');
  const adm = isAdmin();
  $('#hol').innerHTML = `${adm ? `<form id="hf" class="toolbar"><input type="date" name="date" class="inp" style="width:auto" required><input name="description" class="inp" style="flex:1;width:auto" placeholder="Descrição"><button class="btn">Adicionar</button></form>` : ''}
    ${holidays.length ? `<table class="list"><tbody>${holidays.map(h => `<tr><td>${fmtDate(h.date)} · ${WD[ymdParts(h.date).wd]}</td><td>${esc(h.description)}</td>${adm ? `<td><button class="btn btn-sm btn-danger" data-hdel="${h.date}">Remover</button></td>` : ''}</tr>`).join('')}</tbody></table>` : '<p class="muted small">Nenhum feriado cadastrado.</p>'}`;
  if (!adm) return;
  const add = async (body) => {
    try { await api('/api/holidays', { method: 'POST', body }); toast('Feriado salvo.'); loadHolidays(); }
    catch (e) { if (e.code === 'AFETA_AGENDAMENTOS') affectedModal(e.message, e.affected, () => add({ ...body, confirm: true }), () => add(body)); else toast(e.message, 'err'); }
  };
  $('#hf').onsubmit = (e) => { e.preventDefault(); add({ date: e.target.date.value, description: e.target.description.value }); };
  $$('#hol [data-hdel]').forEach(b => b.onclick = async () => { await api('/api/holidays/' + b.dataset.hdel, { method: 'DELETE' }); loadHolidays(); });
}

// ================= CONFIGURAÇÕES (admin) =================
function configTab() {
  const s = P.settings;
  const sel = (name, v) => `<select class="inp" name="${name}">${[['obrigatorio', 'Obrigatório'], ['opcional', 'Opcional'], ['oculto', 'Oculto']].map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const permL = { criar_manual: 'Criar agendamento manual', editar: 'Editar dados de entregas', reagendar: 'Reagendar', trocar_doca: 'Trocar doca', cancelar: 'Cancelar', bloquear: 'Criar/remover bloqueios', exportar: 'Exportar CSV' };
  $('#main').innerHTML = `<form id="cf" class="cols cfg">
    <div class="card"><h2>Geral</h2>
      <label class="fld"><span>Nome do CD</span><input class="inp" name="cd_name" value="${esc(s.cd_name)}"></label>
      <label class="fld"><span>Fuso horário do CD</span><select class="inp" name="timezone">${['America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Campo_Grande', 'America/Porto_Velho', 'America/Boa_Vista', 'America/Rio_Branco', 'America/Belem', 'America/Fortaleza', 'America/Recife', 'America/Bahia', 'America/Maceio', 'America/Araguaina', 'America/Noronha'].map(z => `<option ${s.timezone === z ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
      <label class="fld"><span>Endereço público do sistema <span class="opt">(para o link e o QR Code)</span></span><input class="inp" name="public_base_url" value="${esc(s.public_base_url)}" placeholder="https://agenda.seucd.com.br"></label>
    </div>
    <div class="card"><h2>Regras de agendamento</h2>
      <div class="row2"><label class="fld"><span>Duração da janela (min)</span><input class="inp" type="number" name="slot_minutes" step="5" min="5" value="${s.slot_minutes}"></label>
      <label class="fld"><span>Antecedência mínima (horas)</span><input class="inp" type="number" name="min_advance_hours" step="0.5" min="0" value="${s.min_advance_hours}"></label></div>
      <label class="fld"><span>Limite de dias futuros para agendar</span><input class="inp" type="number" name="max_days_ahead" min="1" max="365" value="${s.max_days_ahead}"></label>
      <label class="fld"><span>Intervalos sem recebimento (todas as docas)</span><input class="inp" name="breaks" value="${esc(hoursToText(s.breaks))}" placeholder="12:00-13:00"></label>
      <p class="small muted">Mudar a duração da janela afeta apenas novos agendamentos; os existentes continuam com o horário reservado.</p>
    </div>
    <div class="card"><h2>Dias e horários de operação</h2>
      ${[1, 2, 3, 4, 5, 6, 0].map(i => `<div class="wkrow"><span>${WD_LONG[i]}</span><input class="inp" data-wd="${i}" value="${esc(hoursToText(s.week_hours[i]))}" placeholder="Fechado"></div>`).join('')}
      <p class="small muted">Formato 07:00-17:00 (ou várias faixas: 06:00-12:00, 13:00-22:00). Vazio = não opera. Cada doca pode ter calendário próprio em “Docas e bloqueios”.</p>
    </div>
    <div class="card"><h2>Campos do formulário público</h2>
      <p class="small muted">Sempre obrigatórios: nome e telefone do motorista, transportadora ou fornecedor (ao menos um), placa, nota(s) fiscal(is), quantidade e unidade.</p>
      <div class="row2"><label class="fld"><span>CNPJ</span>${sel('f_cnpj', s.fields.cnpj)}</label><label class="fld"><span>E-mail de contato</span>${sel('f_email', s.fields.email)}</label></div>
      <div class="row2"><label class="fld"><span>Placa da carreta</span>${sel('f_trailer_plate', s.fields.trailer_plate)}</label><label class="fld"><span>Observações</span>${sel('f_notes', s.fields.notes)}</label></div>
      <label class="fld"><span>Unidades de volume</span><input class="inp" name="volume_units" value="${esc(s.volume_units.join(', '))}"></label>
    </div>
    <div class="card"><h2>Recebimento e ocorrências</h2>
      <label class="fld"><span>Tolerância para chegada pontual (minutos)</span><input class="inp" type="number" name="late_tolerance_min" min="0" max="240" value="${s.late_tolerance_min}"></label>
      <label class="fld"><span>Tipos de divergência (um por linha)</span><textarea class="inp" name="occurrence_types" rows="9">${esc(s.occurrence_types.join('\n'))}</textarea></label>
      <p class="small muted">Aparecem como opções na barra de divergência ao registrar uma ocorrência. Renomear um tipo não altera ocorrências já registradas.</p>
    </div>
    <div class="card"><h2>Permissões do perfil Operador</h2>
      <p class="small muted">Operadores sempre podem ver a agenda e registrar chegada, início e fim do recebimento. Administradores têm todas as permissões.</p>
      ${Object.entries(permL).map(([k, l]) => `<label class="chk"><input type="checkbox" name="p_${k}" ${s.operator_permissions[k] ? 'checked' : ''}>${l}</label>`).join('')}
    </div>
    <div style="grid-column:1/-1"><div id="cmsg"></div><button class="btn btn-pri btn-lg" style="width:auto">Salvar configurações</button></div>
  </form>`;
  $('#cf').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const week_hours = {}; $$('#cf [data-wd]').forEach(i => { week_hours[i.dataset.wd] = textToHours(i.value); });
    const body = {
      cd_name: f.cd_name.value, timezone: f.timezone.value, public_base_url: f.public_base_url.value,
      slot_minutes: +f.slot_minutes.value, min_advance_hours: +f.min_advance_hours.value, max_days_ahead: +f.max_days_ahead.value,
      breaks: textToHours(f.breaks.value), week_hours,
      fields: { cnpj: f.f_cnpj.value, email: f.f_email.value, trailer_plate: f.f_trailer_plate.value, notes: f.f_notes.value },
      volume_units: f.volume_units.value.split(',').map(x => x.trim()).filter(Boolean),
      late_tolerance_min: +f.late_tolerance_min.value,
      occurrence_types: f.occurrence_types.value.split('\n').map(x => x.trim()).filter(Boolean),
      operator_permissions: Object.fromEntries(Object.keys(permL).map(k => [k, f['p_' + k].checked])),
    };
    try { const r = await api('/api/settings', { method: 'PUT', body }); P.settings = r.settings; $('#cmsg').innerHTML = `<div class="alert alert-ok">Configurações salvas.</div>`; toast('Configurações salvas.'); }
    catch (er) { $('#cmsg').innerHTML = `<div class="alert alert-err">${esc(er.message)}</div>`; }
  };
}

// ================= USUÁRIOS (admin) =================
async function usersTab() {
  const { users } = await api('/api/users');
  $('#main').innerHTML = `<div class="cols">
    <div class="card"><h2 style="font-size:16px">Usuários</h2><table class="list"><thead><tr><th>Nome</th><th>Usuário</th><th>Perfil</th><th>Ativo</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr data-id="${u.id}"><td><input class="inp" style="min-height:34px;padding:5px 8px" name="name" value="${esc(u.name)}"></td><td class="mono">${esc(u.username)}</td>
        <td><select class="inp" style="min-height:34px;padding:5px" name="role"><option value="operador" ${u.role === 'operador' ? 'selected' : ''}>Operador</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Administrador</option></select></td>
        <td><input type="checkbox" name="active" ${u.active ? 'checked' : ''}></td>
        <td><button class="btn btn-sm" data-save>Salvar</button> <button class="btn btn-sm" data-pw>Nova senha</button></td></tr>`).join('')}</tbody></table></div>
    <form class="card" id="uf"><h2 style="font-size:16px">Novo usuário</h2>
      <label class="fld"><span>Nome</span><input class="inp" name="name" required></label>
      <label class="fld"><span>Usuário (login)</span><input class="inp" name="username" required pattern="[a-zA-Z0-9._-]{3,40}"></label>
      <label class="fld"><span>Senha inicial (mín. 8)</span><input class="inp" name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="fld"><span>Perfil</span><select class="inp" name="role"><option value="operador">Operador</option><option value="admin">Administrador</option></select></label>
      <button class="btn btn-pri">Criar usuário</button></form></div>`;
  $$('tr[data-id]').forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector('[data-save]').onclick = async () => {
      try { await api('/api/users/' + id, { method: 'PUT', body: { name: tr.querySelector('[name=name]').value, role: tr.querySelector('[name=role]').value, active: tr.querySelector('[name=active]').checked } }); toast('Usuário salvo.'); }
      catch (e) { toast(e.message, 'err'); usersTab(); }
    };
    tr.querySelector('[data-pw]').onclick = async () => {
      const pw = await askText('Nova senha', 'Nova senha (mínimo 8 caracteres)', { type: 'password', minLength: 8 }); if (!pw) return;
      try { await api('/api/users/' + id, { method: 'PUT', body: { password: pw } }); toast('Senha alterada.'); } catch (e) { toast(e.message, 'err'); }
    };
  });
  $('#uf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    try { await api('/api/users', { method: 'POST', body: { name: f.name.value, username: f.username.value, password: f.password.value, role: f.role.value } }); toast('Usuário criado.'); usersTab(); }
    catch (er) { toast(er.message, 'err'); }
  };
}

boot();
