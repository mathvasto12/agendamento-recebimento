// Utilitários de data/hora no fuso horário configurado do CD.
// Datas de agenda são guardadas como "AAAA-MM-DD" + minutos do dia no fuso do CD.
// Carimbos de evento (chegada, início, fim) são guardados em ISO UTC.

function partsInTz(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

function nowLocal(tz, ms = Date.now()) {
  const p = partsInTz(ms, tz);
  return { date: ymd(p.y, p.mo, p.d), minutes: p.h * 60 + p.mi };
}

function ymd(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Converte (data local, minutos) no fuso tz para epoch ms UTC.
function zonedToUtc(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const offsetAt = (ms) => {
    const p = partsInTz(ms, tz);
    return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - ms;
  };
  let res = guess - offsetAt(guess);
  const off2 = offsetAt(res);
  if (guess - off2 !== res) res = guess - off2;
  return res;
}

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

function weekday(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function hm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function parseHm(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const v = +m[1] * 60 + +m[2];
  return v >= 0 && v <= 1440 && +m[2] < 60 ? v : null;
}

function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function brDate(date) {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

function brDateTime(iso, tz) {
  if (!iso) return '';
  const p = partsInTz(Date.parse(iso), tz);
  return `${String(p.d).padStart(2, '0')}/${String(p.mo).padStart(2, '0')}/${p.y} ${hm(p.h * 60 + p.mi)}`;
}

module.exports = { nowLocal, zonedToUtc, addDays, weekday, hm, parseHm, isDate, brDate, brDateTime, partsInTz };
