// Painel: confirmação do recebimento, ocorrências com fotos, desempenho e notificações por e-mail.

// ---------- utilidades ----------
function nowLocalInput(tz) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function fmtMin(m) { if (m == null) return '—'; const a = Math.abs(m); return a < 60 ? `${m} min` : `${m < 0 ? '-' : ''}${Math.floor(a / 60)} h ${String(a % 60).padStart(2, '0')}`; }
function fmtPct(v) { return v == null ? '—' : fmtNum(v) + '%'; }

// Reduz a foto no navegador (máx. 1600 px, JPEG) antes de enviar — economiza dados móveis e espaço.
async function shrinkImage(file, max = 1600, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não foi possível ler a imagem ' + file.name)); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

function lightbox(src) {
  const ov = openLayer(`<div class="dh"><h2>Foto da ocorrência</h2><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db" style="text-align:center"><img src="${src}" alt="Foto da ocorrência" style="max-width:100%;max-height:75vh;border-radius:8px"></div>
    <div class="df"><a class="btn" href="${src}" download>Baixar</a><button class="btn btn-pri" data-close>Fechar</button></div>`);
  ov.querySelector('.modal').style.width = 'min(1000px,100%)';
}

// ---------- editor de ocorrência (tipo + descrição + fotos) ----------
function occurrenceEditor(container, idx, onRemove) {
  const st = { type: '', photos: [] };
  const types = P.settings.occurrence_types;
  container.innerHTML = `
    <div class="occ-ed">
      <div class="occ-h"><b>Ocorrência ${idx}</b>${onRemove ? '<button type="button" class="btn-link" data-rm>remover</button>' : ''}</div>
      <div class="fld"><span>Tipo de divergência</span>
        <div class="typebar" role="radiogroup" aria-label="Tipo de divergência">${types.map(t => `<button type="button" role="radio" aria-checked="false" class="tchip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <small class="err-msg hidden" data-terr>Escolha o tipo de divergência.</small></div>
      <label class="fld"><span>Detalhe o problema</span><textarea rows="3" class="inp" data-desc placeholder="Ex.: 3 caixas do palete 2 amassadas, produto vazando; NF 123456 indica 40 cx, recebidas 36."></textarea>
        <small class="err-msg hidden" data-derr>Descreva o problema (mínimo 5 caracteres).</small></label>
      <div class="fld"><span>Fotos <span class="opt">(até 10)</span></span>
        <div class="toolbar">
          <label class="btn"><input type="file" accept="image/*" capture="environment" class="sr" data-cam>📷 Tirar foto</label>
          <label class="btn"><input type="file" accept="image/*" multiple class="sr" data-gal>🖼️ Adicionar da galeria</label>
        </div>
        <div class="thumbs" data-thumbs></div></div>
    </div>`;
  const q = (s) => container.querySelector(s);
  container.querySelectorAll('.tchip').forEach(b => b.onclick = () => {
    container.querySelectorAll('.tchip').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
    b.classList.add('on'); b.setAttribute('aria-checked', 'true'); st.type = b.dataset.t; q('[data-terr]').classList.add('hidden');
  });
  const drawThumbs = () => {
    q('[data-thumbs]').innerHTML = st.photos.map((p, i) => `<div class="thumb"><img src="${p}" alt="Foto ${i + 1}"><button type="button" aria-label="Remover foto ${i + 1}" data-i="${i}">×</button></div>`).join('');
    q('[data-thumbs]').querySelectorAll('button').forEach(b => b.onclick = () => { st.photos.splice(+b.dataset.i, 1); drawThumbs(); });
    q('[data-thumbs]').querySelectorAll('img').forEach(i => i.onclick = () => lightbox(i.src));
  };
  const addFiles = async (input) => {
    const files = [...input.files]; input.value = '';
    for (const f of files) {
      if (st.photos.length >= 10) { toast('Máximo de 10 fotos por ocorrência.', 'err'); break; }
      try { st.photos.push(await shrinkImage(f)); drawThumbs(); } catch (e) { toast(e.message, 'err'); }
    }
  };
  q('[data-cam]').onchange = (e) => addFiles(e.target);
  q('[data-gal]').onchange = (e) => addFiles(e.target);
  if (onRemove) q('[data-rm]').onclick = onRemove;
  return {
    read() {
      const description = q('[data-desc]').value.trim();
      let ok = true;
      if (!st.type) { q('[data-terr]').classList.remove('hidden'); ok = false; }
      if (description.length < 5) { q('[data-derr]').classList.remove('hidden'); ok = false; } else q('[data-derr]').classList.add('hidden');
      return ok ? { type: st.type, description, photos: st.photos } : null;
    },
  };
}

// ---------- confirmação do recebimento ----------
function confirmModal(b, done) {
  const tz = P.settings.timezone;
  const correcting = b.status === 'Concluído';
  const now = nowLocalInput(tz);
  const ov = openLayer(`<div class="dh"><div><div class="small muted">${esc(b.protocol)} · ${dockLabel(b.dock_number)} · ${esc(b.company)}</div><h2>${correcting ? 'Corrigir confirmação do recebimento' : 'Confirmar recebimento'}</h2></div><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db"><div id="cfm"></div>
      <p class="small muted">Agendado para ${fmtDate(b.date)} às ${b.start}. Informe os horários reais (fuso do CD).</p>
      <div class="times3">
        ${[['arrived_at', 'Chegada ao CD', b.arrived_local], ['receiving_start_at', 'Início do descarregamento', b.receiving_start_local], ['receiving_end_at', 'Fim do descarregamento', b.receiving_end_local || (correcting ? '' : now)]]
          .map(([k, l, v]) => `<label class="fld"><span>${l}</span><div class="nowrow"><input type="datetime-local" class="inp" name="${k}" value="${v || ''}" max="${now}" required><button type="button" class="btn btn-sm" data-now="${k}">Agora</button></div></label>`).join('')}
      </div>
      <label class="fld"><span>Seu nome (conferente responsável)</span><input class="inp" name="received_by" autocomplete="name" placeholder="Nome e sobrenome" required></label>
      ${correcting ? `<label class="fld"><span>Motivo da correção</span><input class="inp" name="reason" required></label>` : ''}
      <fieldset class="fs"><legend>Houve ocorrência no recebimento?</legend>
        <div class="seg" role="radiogroup"><button type="button" class="on" data-occ="0" role="radio" aria-checked="true">Não, recebido sem ocorrência</button><button type="button" data-occ="1" role="radio" aria-checked="false">Sim, registrar ocorrência</button></div>
      </fieldset>
      <div id="occs" class="hidden"><div id="occlist"></div><button type="button" class="btn" id="addocc">+ Adicionar outra ocorrência</button></div>
      ${correcting ? '<p class="small muted">Ocorrências registradas aqui são somadas às já existentes.</p>' : ''}
    </div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="cfok">${correcting ? 'Salvar correção' : 'Confirmar recebimento'}</button></div>`);
  ov.querySelector('.modal').style.width = 'min(860px,100%)';
  const editors = [];
  let hasOcc = false;
  const addEditor = () => {
    const box = document.createElement('div');
    ov.querySelector('#occlist').appendChild(box);
    const ed = occurrenceEditor(box, editors.length + 1, editors.length ? () => { box.remove(); editors.splice(editors.indexOf(ed), 1); } : null);
    editors.push(ed);
  };
  ov.querySelectorAll('[data-now]').forEach(btn => btn.onclick = () => { ov.querySelector(`[name=${btn.dataset.now}]`).value = nowLocalInput(tz); });
  ov.querySelectorAll('[data-occ]').forEach(btn => btn.onclick = () => {
    hasOcc = btn.dataset.occ === '1';
    ov.querySelectorAll('[data-occ]').forEach(x => { x.classList.toggle('on', x === btn); x.setAttribute('aria-checked', String(x === btn)); });
    ov.querySelector('#occs').classList.toggle('hidden', !hasOcc);
    if (hasOcc && !editors.length) addEditor();
  });
  ov.querySelector('#addocc').onclick = addEditor;
  ov.querySelector('#cfok').onclick = async () => {
    const v = (n) => (ov.querySelector(`[name=${n}]`) || {}).value || '';
    const errs = {};
    for (const [k, l] of [['arrived_at', 'Informe a chegada.'], ['receiving_start_at', 'Informe o início.'], ['receiving_end_at', 'Informe o fim.']]) if (!v(k)) errs[k] = l;
    if (v('arrived_at') && v('receiving_start_at') && v('receiving_start_at') < v('arrived_at')) errs.receiving_start_at = 'O início não pode ser antes da chegada.';
    if (v('receiving_start_at') && v('receiving_end_at') && v('receiving_end_at') < v('receiving_start_at')) errs.receiving_end_at = 'O fim não pode ser antes do início.';
    if (v('received_by').trim().length < 3) errs.received_by = 'Preencha seu nome — é obrigatório para confirmar o recebimento.';
    if (correcting && !v('reason').trim()) errs.reason = 'Informe o motivo da correção.';
    const occs = hasOcc ? editors.map(e => e.read()) : [];
    if (!showFieldErrors(ov.querySelector('.db'), errs) || occs.some(o => !o)) return;
    const btn = ov.querySelector('#cfok'); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const r = await api(`/api/bookings/${b.id}/confirm`, { method: 'POST', body: {
        arrived_at: v('arrived_at'), receiving_start_at: v('receiving_start_at'), receiving_end_at: v('receiving_end_at'),
        received_by: v('received_by'), reason: v('reason'), has_occurrence: hasOcc, occurrences: occs } });
      closeLayer(ov);
      toast(correcting ? 'Correção salva.' : `Recebimento confirmado${r.occurrences.length ? ` com ${r.occurrences.length} ocorrência(s)` : ''}.`);
      done();
    } catch (e) {
      if (e.fields) showFieldErrors(ov.querySelector('.db'), e.fields);
      ov.querySelector('#cfm').innerHTML = `<div class="alert alert-err" role="alert">${esc(e.message)}</div>`;
      ov.querySelector('.dh').scrollIntoView();
      btn.disabled = false; btn.textContent = correcting ? 'Salvar correção' : 'Confirmar recebimento';
    }
  };
}

function addOccurrenceModal(b, done) {
  const ov = openLayer(`<div class="dh"><div><div class="small muted">${esc(b.protocol)} · ${esc(b.company)}</div><h2>Registrar ocorrência</h2></div><button class="x" data-close aria-label="Fechar">×</button></div>
    <div class="db"><div id="aom"></div><div id="aoed"></div>
      <label class="fld"><span>Seu nome (quem está registrando)</span><input class="inp" name="reported_by" autocomplete="name" placeholder="Nome e sobrenome" required></label></div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="aook">Registrar ocorrência</button></div>`);
  ov.querySelector('.modal').style.width = 'min(820px,100%)';
  const ed = occurrenceEditor(ov.querySelector('#aoed'), 1, null);
  ov.querySelector('#aook').onclick = async () => {
    const o = ed.read();
    const name = ov.querySelector('[name=reported_by]').value.trim();
    if (!showFieldErrors(ov.querySelector('.db'), name.length < 3 ? { reported_by: 'Preencha seu nome.' } : {}) || !o) return;
    const btn = ov.querySelector('#aook'); btn.disabled = true;
    try { await api(`/api/bookings/${b.id}/occurrences`, { method: 'POST', body: { ...o, reported_by: name } }); closeLayer(ov); toast('Ocorrência registrada.'); done(); }
    catch (e) { ov.querySelector('#aom').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; btn.disabled = false; }
  };
}

function resolveModal(o, done) {
  const ov = openLayer(`<div class="dh"><h2>Tratar ocorrência</h2><button class="x" data-close>×</button></div>
    <div class="db"><p><b>${esc(o.type)}</b><br>${esc(o.description)}</p><div id="rm"></div>
    <label class="fld"><span>Como foi tratada</span><textarea class="inp" rows="3" name="resolution" placeholder="Ex.: fornecedor emitirá NF de devolução; reposição na próxima entrega."></textarea></label>
    <label class="fld"><span>Seu nome</span><input class="inp" name="resolved_by" value="${esc(P.me.name)}"></label></div>
    <div class="df"><button class="btn" data-close>Voltar</button><button class="btn btn-pri" id="rok">Marcar como tratada</button></div>`);
  ov.querySelector('#rok').onclick = async () => {
    try { await api(`/api/occurrences/${o.id}/resolve`, { method: 'POST', body: { resolution: ov.querySelector('[name=resolution]').value, resolved_by: ov.querySelector('[name=resolved_by]').value } }); closeLayer(ov); toast('Ocorrência tratada.'); done(); }
    catch (e) { ov.querySelector('#rm').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; }
  };
}

function occurrencesHtml(list) {
  if (!list.length) return '<p class="small muted">Nenhuma ocorrência registrada.</p>';
  return list.map(o => `<div class="occ ${o.status === 'Aberta' ? 'open' : ''}">
    <div class="occ-h"><b>${esc(o.type)}</b><span class="badge ${o.status === 'Aberta' ? 'st-chegou' : 'st-concl'}">${o.status}</span></div>
    <div>${esc(o.description)}</div>
    ${o.photos.length ? `<div class="thumbs">${o.photos.map(p => `<div class="thumb"><img src="/api/photos/${p.id}" alt="Foto da ocorrência" loading="lazy" data-photo="${p.id}"></div>`).join('')}</div>` : ''}
    <div class="small muted">Registrada por ${esc(o.reported_by)} em ${esc(o.created_br)}</div>
    ${o.status === 'Tratada' ? `<div class="small"><b>Tratativa:</b> ${esc(o.resolution)} — ${esc(o.resolved_by)} em ${esc(o.resolved_br)}</div>` : `<button class="btn btn-sm" data-resolve="${o.id}">Marcar como tratada</button>`}
  </div>`).join('');
}
function wireOccurrences(root, list, done) {
  root.querySelectorAll('[data-photo]').forEach(i => i.onclick = () => lightbox(i.src));
  root.querySelectorAll('[data-resolve]').forEach(btn => btn.onclick = () => resolveModal(list.find(o => o.id === +btn.dataset.resolve), done));
}

// ---------- aba Desempenho ----------
const PERF = { from: null, to: null, dock: '', company: '', occType: '', occStatus: '' };

function tipLayer() {
  let t = $('#tip');
  if (!t) { t = document.createElement('div'); t.id = 'tip'; t.setAttribute('role', 'tooltip'); document.body.appendChild(t); }
  return t;
}
function wireTips(root) {
  const t = tipLayer();
  root.querySelectorAll('[data-tip]').forEach(el => {
    el.addEventListener('mousemove', e => { t.textContent = el.dataset.tip; t.style.display = 'block'; t.style.left = Math.min(e.clientX + 14, innerWidth - 260) + 'px'; t.style.top = (e.clientY + 14) + 'px'; });
    el.addEventListener('mouseleave', () => { t.style.display = 'none'; });
  });
}

function hbars(rows, labelKey, valKey, fmt = fmtNum, unit = '') {
  const max = Math.max(1, ...rows.map(r => r[valKey] || 0));
  return `<div class="hbars">${rows.map(r => `<div class="hb" data-tip="${esc(r[labelKey])}: ${fmt(r[valKey] || 0)}${unit}">
    <span class="hb-l">${esc(r[labelKey])}</span><span class="hb-t"><i style="width:${((r[valKey] || 0) / max) * 100}%"></i></span><span class="hb-v">${fmt(r[valKey] || 0)}${unit}</span></div>`).join('')}</div>`;
}
function columns(rows, valKey, title) {
  const max = Math.max(1, ...rows.map(r => r[valKey]));
  const every = Math.ceil(rows.length / 10);
  return `<div class="cols-chart" role="img" aria-label="${esc(title)}">${rows.map((r, i) => `<div class="cc" data-tip="${fmtDateShort(r.date)}: ${r[valKey]}">
    <span class="cc-b" style="height:${(r[valKey] / max) * 100}%"></span><span class="cc-x">${i % every === 0 ? fmtDate(r.date).slice(0, 5) : ''}</span></div>`).join('')}</div>`;
}

async function perfTab() {
  PERF.to = PERF.to || P.today; PERF.from = PERF.from || addDays(P.today, -30);
  $('#main').innerHTML = `
    <div class="toolbar">
      <h1 style="font-size:20px;margin:0 12px 0 0">Desempenho do recebimento</h1>
      <label class="small muted">De <input type="date" id="pf_from" class="inp" style="width:auto;min-height:36px;padding:5px 8px" value="${PERF.from}"></label>
      <label class="small muted">até <input type="date" id="pf_to" class="inp" style="width:auto;min-height:36px;padding:5px 8px" value="${PERF.to}"></label>
      <select id="pf_dock" class="inp" style="width:auto;min-height:36px;padding:5px 8px"><option value="">Todas as docas</option>${Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}" ${+PERF.dock === i + 1 ? 'selected' : ''}>${dockLabel(i + 1)}</option>`).join('')}</select>
      <input id="pf_company" class="inp" style="width:220px;min-height:36px;padding:5px 8px" placeholder="Fornecedor ou transportadora" value="${esc(PERF.company)}">
      <span class="grow"></span>
      ${[7, 30, 90].map(n => `<button class="btn btn-sm" data-last="${n}">Últimos ${n} dias</button>`).join('')}
    </div>
    <div id="perf"><div class="empty">Carregando…</div></div>`;
  const reload = debounce(() => { PERF.from = $('#pf_from').value; PERF.to = $('#pf_to').value; PERF.dock = $('#pf_dock').value; PERF.company = $('#pf_company').value.trim(); perfContent(); }, 300);
  ['#pf_from', '#pf_to', '#pf_dock'].forEach(s => $(s).onchange = reload);
  $('#pf_company').oninput = reload;
  $$('[data-last]').forEach(b => b.onclick = () => { PERF.to = P.today; PERF.from = addDays(P.today, -(+b.dataset.last)); perfTab(); });
  perfContent();
}

async function perfContent() {
  const base = { date_from: PERF.from, date_to: PERF.to, dock: PERF.dock, company: PERF.company };
  let d, occ;
  try { [d, occ] = await Promise.all([api('/api/performance?' + qs(base)), api('/api/occurrences?' + qs({ ...base, type: PERF.occType, status: PERF.occStatus }))]); }
  catch (e) { if ($('#perf')) $('#perf').innerHTML = `<div class="alert alert-err">${esc(e.message)}</div>`; return; }
  if (!$('#perf')) return;
  const k = (label, val, sub) => `<div class="kpi"><small>${label}</small><b>${val}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  const t = d.totals, r = d.rates, tm = d.times;
  const vol = Object.entries(d.volume_received).map(([u, q]) => `${fmtNum(q)} ${esc(u)}`).join(' · ') || '—';
  const typesWith = d.by_type.filter(x => x.count);
  $('#perf').innerHTML = `
    <div class="kpis">
      ${k('Recebimentos concluídos', t.done, `de ${t.scheduled} agendados`)}
      ${k('Pontualidade na chegada', fmtPct(r.on_time_pct), `tolerância de ${d.tolerance_min} min`)}
      ${k('Atraso médio (atrasados)', fmtMin(tm.avg_delay_min))}
      ${k('Espera até descarregar', fmtMin(tm.avg_wait_min), 'média')}
      ${k('Tempo de descarga', fmtMin(tm.avg_receiving_min), 'média')}
      ${k('Permanência no CD', fmtMin(tm.avg_total_min), 'chegada → fim, média')}
      ${k('Não comparecimento', fmtPct(r.no_show_pct), `${t.no_show} entrega(s)`)}
      ${k('Cancelamentos', fmtPct(r.cancel_pct), `${t.canceled} entrega(s)`)}
      ${k('Entregas com ocorrência', fmtPct(r.occ_pct), `${t.occurrences} ocorrência(s) · ${t.open_occurrences} em aberto`)}
      <div class="kpi wide"><small>Volume recebido</small><b style="font-size:17px">${vol}</b></div>
    </div>
    <div class="cols" style="margin-bottom:14px">
      <div class="card"><h2 style="font-size:15px">Ocorrências por tipo de divergência</h2>${typesWith.length ? hbars(typesWith, 'type', 'count') : '<p class="muted small">Nenhuma ocorrência no período.</p>'}</div>
      <div class="card"><h2 style="font-size:15px">Recebimentos concluídos por dia</h2>${d.by_day.length ? columns(d.by_day, 'done', 'Recebimentos concluídos por dia') : '<p class="muted small">Sem dados.</p>'}
        <h2 style="font-size:15px;margin-top:16px">Ocorrências por dia</h2>${d.by_day.length ? columns(d.by_day, 'occurrences', 'Ocorrências por dia') : '<p class="muted small">Sem dados.</p>'}</div>
      <div class="card"><h2 style="font-size:15px">Tempo médio de descarga por doca</h2>${d.by_dock.length ? hbars(d.by_dock.map(x => ({ ...x, label: dockLabel(x.dock) + ` (${x.done})` })), 'label', 'avg_receiving_min', fmtNum, ' min') : '<p class="muted small">Sem recebimentos concluídos.</p>'}</div>
    </div>
    <div class="card" style="margin-bottom:14px"><h2 style="font-size:15px">Desempenho por fornecedor / transportadora</h2>
      ${d.by_company.length ? `<div style="overflow:auto"><table class="list"><thead><tr><th>Empresa</th><th class="num">Entregas</th><th class="num">Concluídas</th><th class="num">Pontualidade</th><th class="num">Não compareceu</th><th class="num">Ocorrências</th><th class="num">% com ocorrência</th><th class="num">Descarga média</th></tr></thead><tbody>
      ${d.by_company.map(c => `<tr><td>${esc(c.company)}</td><td class="num">${c.deliveries}</td><td class="num">${c.done}</td><td class="num">${fmtPct(c.on_time_pct)}</td><td class="num">${c.no_show}</td><td class="num">${c.occurrences}</td><td class="num">${fmtPct(c.occ_pct)}</td><td class="num">${fmtMin(c.avg_receiving_min)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small">Sem dados no período.</p>'}</div>
    <div class="card"><div class="toolbar"><h2 style="font-size:15px;margin:0">Base de ocorrências</h2><span class="grow"></span>
      <select id="po_type" class="inp" style="width:auto;min-height:34px;padding:4px 8px"><option value="">Todos os tipos</option>${P.settings.occurrence_types.map(x => `<option ${PERF.occType === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <select id="po_status" class="inp" style="width:auto;min-height:34px;padding:4px 8px"><option value="">Abertas e tratadas</option><option ${PERF.occStatus === 'Aberta' ? 'selected' : ''}>Aberta</option><option ${PERF.occStatus === 'Tratada' ? 'selected' : ''}>Tratada</option></select>
      ${P.perms.exportar ? `<a class="btn btn-sm" href="/api/occurrences.csv?${qs({ ...base, type: PERF.occType, status: PERF.occStatus })}">Exportar ocorrências (CSV)</a>` : ''}</div>
      ${occ.occurrences.length ? `<p class="small muted">${occ.occurrences.length} ocorrência(s) — clique para abrir a entrega.</p><div style="overflow:auto;max-height:560px"><table class="list"><thead><tr><th>Entrega</th><th>Doca</th><th>Empresa</th><th>Tipo</th><th>Descrição</th><th>Fotos</th><th>Registrado por</th><th>Status</th></tr></thead><tbody>
        ${occ.occurrences.map(o => `<tr data-bid="${o.booking_id}"><td>${fmtDateShort(o.date)} ${o.start}<br><span class="mono small">${esc(o.protocol)}</span></td><td>${String(o.dock_number).padStart(2, '0')}</td><td>${esc(o.company)}</td>
          <td>${esc(o.type)}</td><td style="max-width:320px">${esc(o.description)}</td><td>${o.photos.slice(0, 3).map(id => `<img src="/api/photos/${id}" alt="" loading="lazy" class="mini">`).join('')}${o.photos.length > 3 ? ` +${o.photos.length - 3}` : ''}</td>
          <td>${esc(o.reported_by)}<br><span class="small muted">${esc(o.created_br)}</span></td><td><span class="badge ${o.status === 'Aberta' ? 'st-chegou' : 'st-concl'}">${o.status}</span></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small">Nenhuma ocorrência com esses filtros.</p>'}</div>`;
  $('#po_type').onchange = (e) => { PERF.occType = e.target.value; perfContent(); };
  $('#po_status').onchange = (e) => { PERF.occStatus = e.target.value; perfContent(); };
  $$('#perf tr[data-bid]').forEach(tr => tr.onclick = async () => { const ov = await openBooking(+tr.dataset.bid); if (ov) ov._after = perfContent; });
  wireTips($('#perf'));
}

// ---------- aba Notificações (administrador) ----------
async function notifTab() {
  const [{ recipients }, log] = await Promise.all([api('/api/recipients'), api('/api/email-log')]);
  const s = P.settings.smtp || {};
  const evL = { agendamento: 'Novo agendamento', cancelamento: 'Cancelamento', confirmacao: 'Confirmação do recebimento' };
  $('#main').innerHTML = `<div class="cols">
    <div class="card"><h2 style="font-size:16px">Destinatários dos e-mails automáticos</h2>
      <p class="small muted">Cada pessoa recebe apenas os avisos marcados. Inclua, altere ou desative quando precisar.</p>
      <div style="overflow:auto"><table class="list"><thead><tr><th>Nome</th><th>E-mail</th><th title="Novo agendamento">Agend.</th><th title="Cancelamento">Cancel.</th><th title="Confirmação do recebimento">Confirm.</th><th>Ativo</th><th></th></tr></thead><tbody>
        ${recipients.map(r => `<tr data-id="${r.id}"><td><input class="inp sm" name="name" value="${esc(r.name)}"></td><td><input class="inp sm" name="email" value="${esc(r.email)}"></td>
          ${['on_booking', 'on_cancel', 'on_confirm', 'active'].map(k => `<td style="text-align:center"><input type="checkbox" name="${k}" ${r[k] ? 'checked' : ''} aria-label="${k}"></td>`).join('')}
          <td style="white-space:nowrap"><button class="btn btn-sm" data-save>Salvar</button> <button class="btn btn-sm btn-danger" data-del>Excluir</button></td></tr>`).join('')}
        <tr id="newr"><td><input class="inp sm" name="name" placeholder="Nome"></td><td><input class="inp sm" name="email" placeholder="email@empresa.com.br"></td>
          ${['on_booking', 'on_cancel', 'on_confirm'].map(k => `<td style="text-align:center"><input type="checkbox" name="${k}" checked></td>`).join('')}<td></td><td><button class="btn btn-sm btn-pri" id="addr">Incluir</button></td></tr>
      </tbody></table></div>
      ${recipients.length ? '' : '<p class="alert alert-warn small" style="margin-top:10px">Nenhum destinatário cadastrado — nenhum e-mail será enviado.</p>'}
    </div>
    <form class="card" id="smtpf"><h2 style="font-size:16px">Servidor de e-mail (SMTP)</h2>
      ${P.settings.smtp_from_env ? '<div class="alert alert-ok small">Configurado pelas variáveis de ambiente do servidor (SMTP_*). Os campos abaixo são ignorados.</div>' : ''}
      <p class="small muted">Use os dados do seu provedor (Microsoft 365, Google Workspace, SendGrid, Amazon SES, etc.).</p>
      <div class="row2"><label class="fld"><span>Servidor</span><input class="inp" name="host" value="${esc(s.host)}" placeholder="smtp.office365.com"></label>
        <label class="fld"><span>Porta</span><input class="inp" name="port" type="number" value="${esc(s.port || 587)}"></label></div>
      <label class="chk"><input type="checkbox" name="secure" ${s.secure ? 'checked' : ''}> Conexão SSL direta (porta 465). Desmarcado = STARTTLS (porta 587).</label>
      <div class="row2"><label class="fld"><span>Usuário</span><input class="inp" name="user" value="${esc(s.user)}" autocomplete="off"></label>
        <label class="fld"><span>Senha</span><input class="inp" name="pass" type="password" value="${esc(s.pass)}" autocomplete="new-password"></label></div>
      <label class="fld"><span>Remetente</span><input class="inp" name="from" value="${esc(s.from)}" placeholder="Agenda CD <agenda@seucd.com.br>"></label>
      <div class="toolbar"><button class="btn btn-pri">Salvar servidor</button><span class="grow"></span>
        <input class="inp" id="testto" style="width:220px" placeholder="enviar teste para…" value="${esc(P.me.username.includes('@') ? P.me.username : '')}"><button type="button" class="btn" id="testb">Enviar teste</button></div>
      <div id="smsg"></div>
    </form></div>
    <div class="card" style="margin-top:14px"><div class="toolbar"><h2 style="font-size:16px;margin:0">Últimos e-mails</h2><span class="grow"></span>
      <span class="small ${log.smtp_configured ? 'muted' : ''}">${log.smtp_configured ? 'Servidor configurado' : '⚠ Servidor de e-mail não configurado: os e-mails ficam na fila e serão enviados quando for configurado.'}</span>
      <button class="btn btn-sm" id="logr">Atualizar</button></div>
      ${log.emails.length ? `<div style="overflow:auto"><table class="list"><thead><tr><th>Quando</th><th>Evento</th><th>Assunto</th><th>Para</th><th>Situação</th><th></th></tr></thead><tbody>
        ${log.emails.map(e => `<tr><td>${esc(e.created_br)}</td><td>${evL[e.event] || e.event}</td><td>${esc(e.subject)}</td><td class="small">${e.to_list.map(t => esc(t.email)).join(', ')}</td>
          <td>${e.status === 'enviado' ? `<span class="badge st-concl">Enviado</span> <span class="small muted">${esc(e.sent_br.slice(11))}</span>` : `<span class="badge ${e.status === 'falhou' ? 'st-noshow' : 'st-chegou'}">${e.status === 'falhou' ? 'Falhou' : 'Na fila'}</span><div class="small muted">${esc(e.last_error || '')}${e.attempts ? ` · ${e.attempts} tentativa(s)` : ''}</div>`}</td>
          <td style="white-space:nowrap"><button class="btn btn-sm" data-mail="${e.id}">Ver</button> ${e.status !== 'enviado' ? `<button class="btn btn-sm" data-retry="${e.id}">Reenviar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Nenhum e-mail gerado ainda.</p>'}
    </div>`;
  const rowBody = (tr) => {
    const o = {}; tr.querySelectorAll('input').forEach(i => { o[i.name] = i.type === 'checkbox' ? i.checked : i.value; }); return o;
  };
  $$('tr[data-id]').forEach(tr => {
    tr.querySelector('[data-save]').onclick = async () => { try { await api('/api/recipients/' + tr.dataset.id, { method: 'PUT', body: rowBody(tr) }); toast('Destinatário salvo.'); } catch (e) { toast(e.message, 'err'); } };
    tr.querySelector('[data-del]').onclick = async () => { if (!(await askConfirm('Excluir este destinatário da lista de e-mails?', 'Excluir', true))) return; await api('/api/recipients/' + tr.dataset.id, { method: 'DELETE' }); notifTab(); };
  });
  $('#addr').onclick = async () => { try { await api('/api/recipients', { method: 'POST', body: { ...rowBody($('#newr')), active: true } }); toast('Destinatário incluído.'); notifTab(); } catch (e) { toast(e.message, 'err'); } };
  $('#smtpf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    try {
      const r = await api('/api/settings', { method: 'PUT', body: { smtp: { host: f.host.value, port: +f.port.value, secure: f.secure.checked, user: f.user.value, pass: f.pass.value, from: f.from.value } } });
      P.settings = r.settings; $('#smsg').innerHTML = '<div class="alert alert-ok small">Servidor salvo.</div>';
    } catch (er) { $('#smsg').innerHTML = `<div class="alert alert-err small">${esc(er.message)}</div>`; }
  };
  $('#testb').onclick = async () => {
    $('#smsg').innerHTML = '<p class="small muted">Enviando…</p>';
    try { await api('/api/email-test', { method: 'POST', body: { to: $('#testto').value } }); $('#smsg').innerHTML = '<div class="alert alert-ok small">E-mail de teste enviado. Confira a caixa de entrada (e o spam).</div>'; }
    catch (er) { $('#smsg').innerHTML = `<div class="alert alert-err small">${esc(er.message)}</div>`; }
  };
  $('#logr').onclick = notifTab;
  $$('[data-mail]').forEach(b => b.onclick = async () => {
    const r = await api('/api/email-log/' + b.dataset.mail);
    const ov = openLayer(`<div class="dh"><div><div class="small muted">Para: ${r.email.to_list.map(t => esc(t.email)).join(', ')}</div><h2 style="font-size:16px">${esc(r.email.subject)}</h2></div><button class="x" data-close aria-label="Fechar">×</button></div>
      <div class="db"><iframe title="Conteúdo do e-mail" sandbox="" style="width:100%;height:65vh;border:1px solid var(--line);border-radius:8px"></iframe>${r.email.photo_count ? `<p class="small muted">${r.email.photo_count} foto(s) em anexo.</p>` : ''}</div>`);
    ov.querySelector('.modal').style.width = 'min(760px,100%)';
    ov.querySelector('iframe').srcdoc = r.email.html;
  });
  $$('[data-retry]').forEach(b => b.onclick = async () => { await api(`/api/email-log/${b.dataset.retry}/retry`, { method: 'POST' }); toast('Reenvio solicitado.'); setTimeout(notifTab, 800); });
}
