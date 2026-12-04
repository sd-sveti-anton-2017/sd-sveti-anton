/*
 * Kdaj in komu pošljemo obvestilo (brez povezave z bazo, da se da preizkusiti).
 *
 *   torek   18:00  »Se še nisi vpisal …? Petek, 5. 12. · termin …«   vsem
 *   četrtek 17:00  »Se še nisi vpisal …? Jutri · termin …«            vsem
 *   petek   18:00  »Predlagaj ekipo za termin«   vsem (klik odpre Ekipe → Predlogi ekip)
 *
 * Obvestilo gre ven, ko strežnik po tisti uri prvič preveri (vsakih nekaj minut),
 * a največ 3 ure po tem; vsako obvestilo se za posamezen petek pošlje samo enkrat.
 * Če termin odpade, se ne pošlje nič. Ob prijateljski tekmi petkovega obvestila ni.
 */
const E = require('./engine.cjs');

const WINDOW_MS = 3 * 3600 * 1000;
const PLACE = 'termin telovadnica Radlje ob 19:00.';
const ASK = 'Se še nisi vpisal za termin? Prijavi se zdaj😄';

const SCHEDULE = [
  { type: 'torek',   weekday: 2, h: 18, mi: 0, daysToFriday: 3 },
  { type: 'cetrtek', weekday: 4, h: 17, mi: 0, daysToFriday: 1 },
  { type: 'petek',   weekday: 5, h: 18, mi: 0, daysToFriday: 0 }
];

const dm = date => { const [, m, d] = date.split('-').map(Number); return d + '. ' + m + '.'; };

function message(type, friday) {
  if (type === 'torek')   return { title: ASK, body: 'Petek, ' + dm(friday) + ' · ' + PLACE, url: '/#prijave' };
  if (type === 'cetrtek') return { title: ASK, body: 'Jutri · ' + PLACE, url: '/#prijave' };
  return { title: 'Predlagaj ekipo za termin', body: 'Prijave so zaprte. Klikni in predlagaj, kako razdeliti ekipe.', url: '/#predlogi' };
}

/** Hitro preverjanje brez baze: oznaka obvestila, ki bi bilo zdaj na vrsti, ali null. */
function windowKey(nowMs) {
  const today = E.localDate(nowMs);
  const wd = E.weekdayOf(today);
  for (const r of SCHEDULE) {
    if (r.weekday !== wd) continue;
    const at = E.localToUtc(today, r.h, r.mi);
    if (nowMs >= at && nowMs < at + WINDOW_MS) return 'push:' + E.addDays(today, r.daysToFriday) + ':' + r.type;
  }
  return null;
}

/**
 * Vrne obvestilo, ki je zdaj na vrsti, ali null.
 * opts.everyone = true → tudi torek/četrtek gre vsem, ne samo tistim brez odgovora.
 * Rezultat: { key, type, friday, title, body, url, wants(playerId|null) → bool }
 */
function due(db, nowMs, opts) {
  const everyone = !!(opts && opts.everyone);
  const today = E.localDate(nowMs);
  const wd = E.weekdayOf(today);
  for (const r of SCHEDULE) {
    if (r.weekday !== wd) continue;
    const at = E.localToUtc(today, r.h, r.mi);
    if (nowMs < at || nowMs >= at + WINDOW_MS) continue;
    const friday = E.addDays(today, r.daysToFriday);
    const s = db.sessions[friday];
    if (s && (s.cancelled || s.closed)) return null;
    const kind = (s && s.kind) || 'normal';
    if (r.type === 'petek' && kind === 'friendly') return null;

    const active = new Set(db.players.filter(p => p.active).map(p => p.id));
    const allowed = kind === 'friendly' ? new Set((s && s.allowed) || []) : null;
    const att = (s && s.att) || {};
    const wants = playerId => {
      if (playerId == null || !active.has(playerId)) return true;      // ime ni izbrano → dobi vse
      if (allowed && !allowed.has(playerId)) return false;              // ni na seznamu za prijateljsko
      if (r.type === 'petek' || everyone) return true;
      return att[playerId] === undefined || att[playerId] === null;     // še ni odgovoril
    };
    return Object.assign({ key: 'push:' + friday + ':' + r.type, type: r.type, friday, wants }, message(r.type, friday));
  }
  return null;
}

module.exports = { due, windowKey, message, SCHEDULE, WINDOW_MS };
