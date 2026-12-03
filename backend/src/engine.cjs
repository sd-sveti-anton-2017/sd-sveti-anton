/*
 * ŠD Sveti Anton – poslovna logika termina (skupna za strežnik in predogled).
 *
 * Vsa pravila (prijave, rok, ekipe, rezultati, lestvica, dnevnik) so tukaj, na enem mestu.
 * Strežnik (server.js) podatke prebere iz MongoDB, pokliče engine.call(...) in jih shrani nazaj.
 * Predogled (demo) uporabi isto logiko v brskalniku.
 *
 * Podatki (en JS objekt "db"):
 *   { nextId, players: [{id, name, gk, active}], sessions: { 'YYYY-MM-DD': session }, log: [ ... ] }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SDSAEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------ nastavitve termina
  const CONFIG = {
    club: 'ŠD Sveti Anton',
    venue: 'Športna hala Radlje ob Dravi',
    timeZone: 'Europe/Ljubljana',
    weekday: 5,             // 0 = nedelja … 5 = petek
    startHour: 19, startMinute: 0,
    deadlineMinutes: 60,    // prijave se zaprejo 1 uro pred začetkom
    logKeep: 400            // koliko zadnjih sprememb hranimo
  };

  class ApiError extends Error {}
  const fail = msg => { throw new ApiError(msg); };

  // ------------------------------------------------------------------ čas (Europe/Ljubljana)
  const pad = n => String(n).padStart(2, '0');
  let fmt = null;
  function parts(ms) {
    fmt = fmt || new Intl.DateTimeFormat('en-GB', {
      timeZone: CONFIG.timeZone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const o = {};
    fmt.formatToParts(new Date(ms)).forEach(p => { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
  }
  const localDate = ms => { const p = parts(ms); return p.y + '-' + pad(p.m) + '-' + pad(p.d); };
  function tzOffset(ms) {
    const p = parts(ms);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
  }
  function localToUtc(date, h, mi) {
    const [y, m, d] = date.split('-').map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    let t = guess - tzOffset(guess);
    t = guess - tzOffset(t);
    return t;
  }
  function addDays(date, n) {
    const [y, m, d] = date.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  }
  const weekdayOf = date => new Date(date + 'T12:00:00Z').getUTCDay();
  const startMs = date => localToUtc(date, CONFIG.startHour, CONFIG.startMinute);
  const deadlineMs = date => startMs(date) - CONFIG.deadlineMinutes * 60000;
  function hhmm(totalMin) { totalMin = ((totalMin % 1440) + 1440) % 1440; return pad(Math.floor(totalMin / 60)) + ':' + pad(totalMin % 60); }
  const startLabel = () => hhmm(CONFIG.startHour * 60 + CONFIG.startMinute);
  const deadlineLabel = () => hhmm(CONFIG.startHour * 60 + CONFIG.startMinute - CONFIG.deadlineMinutes);

  // ------------------------------------------------------------------ podatki
  function emptyDb() { return { nextId: 1, players: [], sessions: {}, log: [] }; }
  function blankSession(date) {
    return {
      date, kind: 'normal', opponent: '', allowed: [], cancelled: false, cancel_reason: '',
      att: {}, guests: [], teams: { crni: [], beli: [] }, published: false,
      closed: false, closed_at: null, goals_crni: null, goals_beli: null, goals_us: null, goals_them: null,
      no_result: false, reason: '', present: [], proposals: []
    };
  }
  function seedDb(players) {
    const db = emptyDb();
    (players || []).forEach(p => db.players.push({ id: db.nextId++, name: p.name, gk: !!p.gk, active: true }));
    return db;
  }

  // trenutni termin: prvi petek od danes naprej, ki še ni zaključen
  function currentDate(db, now) {
    let d = localDate(now);
    while (weekdayOf(d) !== CONFIG.weekday) d = addDays(d, 1);
    while (db.sessions[d] && db.sessions[d].closed) d = addDays(d, 7);
    return d;
  }

  const collator = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('sl') : null;
  const byName = (a, b) => collator ? collator.compare(a.name, b.name) : a.name.localeCompare(b.name);

  function engine(opts) {
    const now = () => (opts && opts.now ? opts.now() : Date.now());
    const adminPassword = (opts && opts.adminPassword) || '';
    const logKeep = (opts && opts.logKeep) || CONFIG.logKeep;

    const isAdmin = p => !!adminPassword && !!p && p.p_password === adminPassword;
    const requireAdmin = p => { if (!isAdmin(p)) fail('Napačno administratorsko geslo.'); };

    function cur(db) {
      const date = currentDate(db, now());
      return { date, s: db.sessions[date] || blankSession(date) };
    }
    function ensure(db, date) {
      if (!db.sessions[date]) db.sessions[date] = blankSession(date);
      const s = db.sessions[date];
      // starejši zapisi: dopolni manjkajoča polja
      const b = blankSession(date);
      Object.keys(b).forEach(k => { if (s[k] === undefined) s[k] = b[k]; });
      return s;
    }
    function log(db, entry) {
      db.log.push(Object.assign({ changed_at: new Date(now()).toISOString() }, entry));
      if (db.log.length > logKeep) db.log.splice(0, db.log.length - logKeep);
    }
    const player = (db, id) => db.players.find(p => p.id === id);
    function nameOfId(db, s, id) {
      const p = player(db, id);
      if (p) return p.name;
      const g = s && (s.guests || []).find(x => x.id === id);
      return g ? g.name + ' (gost)' : '?';
    }
    const cleanName = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
    const teamOf = (s, id) => s.teams.crni.includes(id) ? 'crni' : s.teams.beli.includes(id) ? 'beli' : null;
    const isLocked = date => now() >= deadlineMs(date);
    function goal(v) {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 99) fail('Število golov mora biti celo število od 0 do 99.');
      return n;
    }

    // seja, ki jo administrator lahko zaključi / ureja za nazaj
    function closable(db, date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) fail('Neveljaven datum termina.');
      const today = localDate(now());
      if (date > today) fail('Termin lahko zaključiš na dan tekme ali kasneje.');
      const s = db.sessions[date];
      if (!s && weekdayOf(date) !== CONFIG.weekday) fail('Tega termina ni.');
      const ss = ensure(db, date);
      if (ss.cancelled) fail('Termin je odpadel, zato ga ne moreš zaključiti.');
      return ss;
    }

    // kdo je bil prisoten (null = ni podatka)
    function participants(s) {
      if (!s.closed || s.cancelled) return null;
      if (s.no_result) return s.present.slice();
      if (s.kind === 'friendly') return s.goals_us != null ? s.present.slice() : null;
      if (s.goals_crni == null) return null;
      return [...s.teams.crni, ...s.teams.beli].filter(id => s.att[id] !== 0);
    }
    const closedSorted = db => Object.values(db.sessions).filter(s => s.closed && !s.cancelled).sort((a, b) => a.date < b.date ? -1 : 1);
    function results(db) {
      // navadni termini z rezultatom, po vrsti; za vsakega igralca Z/R/P
      const hs = closedSorted(db);
      const nrOf = {};
      hs.forEach((s, i) => { nrOf[s.date] = i + 1; });
      return hs.filter(s => s.kind !== 'friendly' && !s.no_result && s.goals_crni != null).map(s => ({ s, nr: nrOf[s.date] }));
    }
    function resFor(s, id) {
      if (s.att[id] === 0) return null;
      const t = teamOf(s, id); if (!t) return null;
      const mine = t === 'crni' ? s.goals_crni : s.goals_beli;
      const theirs = t === 'crni' ? s.goals_beli : s.goals_crni;
      return mine > theirs ? 'Z' : mine < theirs ? 'P' : 'R';
    }

    const api = {
      // -------------------------------------------------------------- branje
      get_state(db, p) {
        const adm = isAdmin(p);
        const { date, s } = cur(db);
        const today = localDate(now());
        const fr = s.kind === 'friendly';
        const regs = db.players.filter(x => x.active).sort(byName).map(x => ({
          id: x.id, name: x.name, gk: x.gk, guest: false,
          status: s.att[x.id] === undefined ? null : s.att[x.id],
          team: teamOf(s, x.id),
          allowed: fr ? s.allowed.includes(x.id) : true
        }));
        const guests = s.guests.map(g => ({ id: g.id, name: g.name, gk: g.gk, guest: true, status: 1, team: teamOf(s, g.id), allowed: true }));
        const out = {
          server_now: new Date(now()).toISOString(),
          club: CONFIG.club, venue: CONFIG.venue,
          start_label: startLabel(), deadline_label: deadlineLabel(),
          session_date: date, session_today: date === today,
          start: new Date(startMs(date)).toISOString(),
          deadline: new Date(deadlineMs(date)).toISOString(),
          locked: isLocked(date),
          kind: s.kind, opponent: s.opponent,
          cancelled: !!s.cancelled, cancel_reason: s.cancel_reason || '',
          teams_published: !!s.published,
          is_admin: adm,
          players: regs.concat(guests),
          // predlogi ekip (igralci predlagajo, administrator potrdi ali zavrne)
          proposals: (s.proposals || []).filter(x => x.status !== 'deleted').slice(-20).reverse()
            .map(x => ({ id: x.id, author: x.author || '', crni: x.crni, beli: x.beli, created_at: x.created_at, status: x.status }))
        };
        if (adm) {
          out.removed = db.players.filter(x => !x.active).sort(byName).map(x => ({ id: x.id, name: x.name, gk: x.gk }));
          // pretekli, nezaključeni termini (če administrator ni vnesel rezultata na dan tekme)
          out.pending = Object.values(db.sessions)
            .filter(x => !x.closed && !x.cancelled && x.date < today &&
              (x.teams.crni.length + x.teams.beli.length > 0 || Object.values(x.att).some(v => v === 1)))
            .sort((a, b) => a.date < b.date ? 1 : -1)
            .map(x => ({ date: x.date, kind: x.kind, opponent: x.opponent }));
        }
        return out;
      },

      get_history(db) {
        const hs = closedSorted(db);
        return hs.map((s, i) => {
          const keep = id => s.att[id] !== 0;
          return {
            nr: i + 1, date: s.date, kind: s.kind, opponent: s.opponent,
            no_result: !!s.no_result, reason: s.reason || '',
            goals_crni: s.goals_crni, goals_beli: s.goals_beli, goals_us: s.goals_us, goals_them: s.goals_them,
            crni: s.teams.crni.filter(keep).map(id => nameOfId(db, s, id)),
            beli: s.teams.beli.filter(keep).map(id => nameOfId(db, s, id)),
            present: s.present.map(id => nameOfId(db, s, id))
          };
        }).reverse();
      },

      get_stats(db) {
        const rs = results(db);
        const all = closedSorted(db).map(participants).filter(Boolean);
        const players = db.players.filter(x => x.active).map(pl => {
          let w = 0, d = 0, l = 0;
          const seq = [];
          rs.forEach(({ s }) => {
            const r = resFor(s, pl.id); if (!r) return;
            seq.push(r);
            if (r === 'Z') w++; else if (r === 'R') d++; else l++;
          });
          let streak_res = null, streak_len = 0;
          for (let i = seq.length - 1; i >= 0; i--) {
            if (streak_res === null) { streak_res = seq[i]; streak_len = 1; }
            else if (seq[i] === streak_res) streak_len++;
            else break;
          }
          const att = all.filter(ids => ids.includes(pl.id)).length;
          return { id: pl.id, name: pl.name, gk: pl.gk, gp: seq.length, w, d, l, att, streak_res, streak_len, form: seq.slice(-5).join('') };
        });
        return { total: rs.length, total_all: all.length, players };
      },

      get_trend(db) {
        const rs = results(db);
        return {
          terms: rs.map(({ s, nr }) => ({ nr, date: s.date })),
          players: db.players.filter(x => x.active).sort(byName).map(pl => ({
            id: pl.id, name: pl.name,
            res: rs.map(({ s, nr }) => ({ nr, r: resFor(s, pl.id) })).filter(x => x.r)
          }))
        };
      },

      get_log(db) { return db.log.slice(-100).reverse(); },

      // -------------------------------------------------------------- prijave
      set_attendance(db, p) {
        const adm = isAdmin(p);
        const { date, s: s0 } = cur(db);
        const pl = player(db, Number(p.p_player));
        if (!pl || !pl.active) fail('Igralca ni na seznamu.');
        if (s0.cancelled && !adm) fail('Termin odpade, prijave so zaklenjene.');
        if (isLocked(date) && !adm) fail('Prijave so zaprte (rok je bil ob ' + deadlineLabel() + ').');
        if (s0.kind === 'friendly' && !s0.allowed.includes(pl.id)) fail(pl.name + ' ni na seznamu za to prijateljsko tekmo.');
        const st = p.p_status === null || p.p_status === undefined || p.p_status === 'x' ? null : Number(p.p_status);
        if (st !== null && st !== 0 && st !== 1) fail('Neveljaven odgovor.');
        const s = ensure(db, date);
        if (st === null) delete s.att[pl.id]; else s.att[pl.id] = st;
        log(db, { kind: 'prijava', name: pl.name, status: st, by_admin: adm, session_date: date });
        return true;
      },

      add_guest(db, p) {
        const adm = isAdmin(p);
        const { date, s: s0 } = cur(db);
        if (s0.cancelled) fail('Termin odpade.');
        if (s0.kind === 'friendly') fail('Pri prijateljski tekmi gostov ne dodajamo.');
        if (isLocked(date) && !adm) fail('Prijave so zaprte.');
        const name = cleanName(p.p_name, 30);
        if (!name) fail('Vpiši ime gosta.');
        const s = ensure(db, date);
        if (s.guests.some(g => g.name.toLowerCase() === name.toLowerCase())) fail('Gost s tem imenom je že dodan.');
        const g = { id: db.nextId++, name, gk: !!p.p_gk };
        s.guests.push(g);
        log(db, { kind: 'gost', detail: 'Dodan gost: ' + name + (g.gk ? ' (vratar)' : ''), by_admin: adm, session_date: date });
        return g.id;
      },

      remove_guest(db, p) {
        const adm = isAdmin(p);
        const { date, s: s0 } = cur(db);
        if (isLocked(date) && !adm) fail('Prijave so zaprte.');
        const id = Number(p.p_guest);
        const g = s0.guests.find(x => x.id === id);
        if (!g) fail('Gosta ni več na seznamu.');
        const s = ensure(db, date);
        s.guests = s.guests.filter(x => x.id !== id);
        s.teams.crni = s.teams.crni.filter(x => x !== id);
        s.teams.beli = s.teams.beli.filter(x => x !== id);
        log(db, { kind: 'gost', detail: 'Odstranjen gost: ' + g.name, by_admin: adm, session_date: date });
        return true;
      },

      // -------------------------------------------------------------- administrator: termin
      admin_set_cancelled(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        const reason = cleanName(p.p_reason, 80);
        const was = s.cancelled;
        s.cancelled = true; s.cancel_reason = reason;
        log(db, { kind: 'termin', detail: (was ? 'Termin odpade – nov razlog' : 'Termin odpade') + (reason ? ': ' + reason : ''), session_date: date });
        return true;
      },

      admin_set_kind(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        const was = s.cancelled;
        if (p.p_kind === 'friendly') {
          const opp = cleanName(p.p_opponent, 40);
          if (!opp) fail('Vpiši ime nasprotnika.');
          const ids = new Set(db.players.filter(x => x.active).map(x => x.id));
          const allowed = [...new Set((p.p_allowed || []).map(Number))].filter(id => ids.has(id));
          if (!allowed.length) fail('Izberi vsaj enega igralca.');
          s.kind = 'friendly'; s.opponent = opp; s.allowed = allowed;
          Object.keys(s.att).forEach(k => { if (!allowed.includes(Number(k))) delete s.att[k]; });
          s.guests = []; s.teams = { crni: [], beli: [] }; s.published = false;
          s.cancelled = false; s.cancel_reason = '';
          log(db, { kind: 'termin', detail: (was ? 'Odpoved preklicana. ' : '') + 'Prijateljska tekma proti ' + opp + ' (' + allowed.length + ' igralcev)', session_date: date });
        } else if (p.p_kind === 'normal') {
          const wasFr = s.kind === 'friendly';
          s.kind = 'normal'; s.opponent = ''; s.allowed = [];
          s.cancelled = false; s.cancel_reason = '';
          log(db, { kind: 'termin', detail: was ? 'Odpoved preklicana, navaden termin' : (wasFr ? 'Termin je spet navaden' : 'Navaden termin'), session_date: date });
        } else fail('Neznana vrsta termina.');
        return true;
      },

      // -------------------------------------------------------------- administrator: ekipe
      admin_set_teams(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        if (s.cancelled) fail('Termin odpade.');
        if (s.kind === 'friendly') fail('Pri prijateljski tekmi ekip ne razporejaš.');
        const valid = new Set([...db.players.filter(x => x.active).map(x => x.id), ...s.guests.map(g => g.id)]);
        const crni = [...new Set((p.p_crni || []).map(Number))].filter(id => valid.has(id));
        const beli = [...new Set((p.p_beli || []).map(Number))].filter(id => valid.has(id) && !crni.includes(id));
        s.teams = { crni, beli };
        log(db, { kind: 'ekipe', detail: 'Ekipe shranjene (Črni ' + crni.length + ', Beli ' + beli.length + ')', session_date: date });
        return true;
      },
      admin_set_published(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        s.published = !!p.p_published;
        log(db, { kind: 'ekipe', detail: s.published ? 'Ekipe objavljene' : 'Ekipe skrite (v nastajanju)', session_date: date });
        return true;
      },
      // -------------------------------------------------------------- predlogi ekip
      propose_teams(db, p) {
        const { date, s: s0 } = cur(db);
        if (s0.cancelled) fail('Termin odpade.');
        if (s0.kind === 'friendly') fail('Pri prijateljski tekmi ekip ne razporejamo.');
        const anon = !!p.p_anonymous;                       // anonimen predlog: ime se ne shrani nikjer
        const author = anon ? '' : cleanName(p.p_author, 40);
        if (!anon && !author) fail('Izberi, kdo predlaga, ali označi Anonimno.');
        const device = typeof p.p_device === 'string' ? p.p_device.replace(/[^\w-]/g, '').slice(0, 64) : '';
        const valid = new Set([
          ...db.players.filter(x => x.active && s0.att[x.id] === 1).map(x => x.id),
          ...s0.guests.map(g => g.id)
        ]);
        const crni = [...new Set((p.p_crni || []).map(Number))].filter(id => valid.has(id));
        const beli = [...new Set((p.p_beli || []).map(Number))].filter(id => valid.has(id) && !crni.includes(id));
        if (!crni.length || !beli.length) fail('V obeh ekipah mora biti vsaj en igralec.');
        const s = ensure(db, date);
        if (!s.proposals) s.proposals = [];
        // isti avtor (ali ista naprava) ima lahko en odprt predlog: novejši zamenja starejšega
        s.proposals.forEach(x => {
          if (x.status !== 'pending') return;
          if ((author && (x.author || '').toLowerCase() === author.toLowerCase()) || (device && x.device === device)) x.status = 'deleted';
        });
        const id = db.nextId++;
        s.proposals.push({ id, author, device, crni, beli, created_at: new Date(now()).toISOString(), status: 'pending' });
        if (s.proposals.length > 40) s.proposals.splice(0, s.proposals.length - 40);
        log(db, { kind: 'ekipe', detail: 'Nov predlog ekip: ' + (author || 'anonimen') + ' (Črni ' + crni.length + ', Beli ' + beli.length + ')', by_admin: false, session_date: date });
        return id;
      },
      admin_decide_proposal(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        const pr = (s.proposals || []).find(x => x.id === Number(p.p_id));
        if (!pr || pr.status === 'deleted') fail('Predloga ni več.');
        if (p.p_accept) {
          if (s.cancelled || s.kind === 'friendly') fail('Za ta termin ekip ne razporejaš.');
          const valid = new Set([...db.players.filter(x => x.active).map(x => x.id), ...s.guests.map(g => g.id)]);
          s.teams = { crni: pr.crni.filter(id => valid.has(id)), beli: pr.beli.filter(id => valid.has(id)) };
          s.proposals.forEach(x => { if (x.status === 'accepted') x.status = 'pending'; });
          pr.status = 'accepted';
          log(db, { kind: 'ekipe', detail: 'Potrjen predlog ekip: ' + (pr.author || 'anonimen'), session_date: date });
        } else {
          pr.status = 'rejected';
          log(db, { kind: 'ekipe', detail: 'Zavrnjen predlog ekip: ' + (pr.author || 'anonimen'), session_date: date });
        }
        return true;
      },

      admin_clear_teams(db, p) {
        requireAdmin(p);
        const { date } = cur(db);
        const s = ensure(db, date);
        s.teams = { crni: [], beli: [] }; s.published = false;
        log(db, { kind: 'ekipe', detail: 'Ekipe pobrisane', session_date: date });
        return true;
      },

      // -------------------------------------------------------------- administrator: igralci
      admin_add_player(db, p) {
        requireAdmin(p);
        const name = cleanName(p.p_name, 40);
        if (!name) fail('Vpiši ime igralca.');
        const same = db.players.find(x => x.name.toLowerCase() === name.toLowerCase());
        if (same && same.active) fail('Igralec ' + same.name + ' je že na seznamu.');
        if (same) fail(same.name + ' je med odstranjenimi igralci. Obnovi ga spodaj.');
        const pl = { id: db.nextId++, name, gk: !!p.p_gk, active: true };
        db.players.push(pl);
        log(db, { kind: 'igralec', detail: 'Dodan igralec: ' + name + (pl.gk ? ' (vratar)' : '') });
        return pl.id;
      },
      admin_set_player_active(db, p) {
        requireAdmin(p);
        const pl = player(db, Number(p.p_player)); if (!pl) fail('Igralca ni.');
        pl.active = !!p.p_active;
        log(db, { kind: 'igralec', detail: (pl.active ? 'Obnovljen igralec: ' : 'Odstranjen igralec: ') + pl.name });
        return true;
      },
      admin_set_player_gk(db, p) {
        requireAdmin(p);
        const pl = player(db, Number(p.p_player)); if (!pl) fail('Igralca ni.');
        pl.gk = !!p.p_gk;
        log(db, { kind: 'igralec', detail: pl.name + (pl.gk ? ' je zdaj vratar' : ' ni več vratar') });
        return true;
      },

      // -------------------------------------------------------------- administrator: zaključek termina
      admin_get_session(db, p) {
        requireAdmin(p);
        const date = String(p.p_date);
        const s = db.sessions[date] || blankSession(date);
        const fr = s.kind === 'friendly';
        const have = new Set(s.present);
        const list = db.players.filter(x => x.active && (!fr || s.allowed.includes(x.id) || have.has(x.id)))
          .sort(byName).map(x => ({ id: x.id, name: x.name, gk: x.gk, guest: false }));
        s.guests.forEach(g => list.push({ id: g.id, name: g.name, gk: g.gk, guest: true }));
        s.present.forEach(id => {
          if (!list.some(x => x.id === id)) { const pl = player(db, id); if (pl) list.push({ id, name: pl.name, gk: pl.gk, guest: false }); }
        });
        const auto = id => s.att[id] === 1 || (s.guests.some(g => g.id === id));
        return { date, players: list.map(x => Object.assign(x, { checked: have.size ? have.has(x.id) : auto(x.id) })) };
      },

      admin_set_result(db, p) {
        requireAdmin(p);
        const s = closable(db, String(p.p_date));
        if (s.kind === 'friendly') fail('To je prijateljska tekma.');
        const c = goal(p.p_crni), b = goal(p.p_beli);
        if ((c === null) !== (b === null)) fail('Vpiši gole obeh ekip.');
        if (c === null) {
          if (!s.closed) fail('Vpiši rezultat obeh ekip.');
          s.goals_crni = null; s.goals_beli = null;
          log(db, { kind: 'rezultat', detail: 'Rezultat izbrisan', session_date: s.date });
          return true;
        }
        if (!s.teams.crni.length || !s.teams.beli.length) fail('Najprej razporedi in shrani ekipe.');
        s.goals_crni = c; s.goals_beli = b;
        s.no_result = false; s.reason = ''; s.present = [];
        if (!s.closed) { s.closed = true; s.closed_at = new Date(now()).toISOString(); }
        log(db, { kind: 'rezultat', detail: 'Rezultat: Črni ' + c + ' : ' + b + ' Beli', session_date: s.date });
        return true;
      },

      admin_set_friendly_result(db, p) {
        requireAdmin(p);
        const s = closable(db, String(p.p_date));
        if (s.kind !== 'friendly') fail('To ni prijateljska tekma.');
        const u = goal(p.p_us), t = goal(p.p_them);
        if ((u === null) !== (t === null)) fail('Vpiši gole obeh ekip.');
        if (u === null) {
          if (!s.closed) fail('Vpiši rezultat.');
          s.goals_us = null; s.goals_them = null; s.present = [];
          log(db, { kind: 'rezultat', detail: 'Rezultat prijateljske tekme izbrisan', session_date: s.date });
          return true;
        }
        const present = [...new Set((p.p_present || []).map(Number))];
        if (!present.length) fail('Označi vsaj enega igralca, ki je prišel.');
        s.goals_us = u; s.goals_them = t; s.present = present;
        s.no_result = false; s.reason = '';
        if (!s.closed) { s.closed = true; s.closed_at = new Date(now()).toISOString(); }
        log(db, { kind: 'rezultat', detail: 'Prijateljska tekma: Mi ' + u + ' : ' + t + ' ' + s.opponent, session_date: s.date });
        return true;
      },

      admin_set_noresult(db, p) {
        requireAdmin(p);
        const s = closable(db, String(p.p_date));
        const present = [...new Set((p.p_present || []).map(Number))];
        if (!present.length) fail('Označi vsaj enega igralca, ki je prišel.');
        s.no_result = true; s.reason = cleanName(p.p_reason, 80); s.present = present;
        s.goals_crni = s.goals_beli = s.goals_us = s.goals_them = null;
        if (!s.closed) { s.closed = true; s.closed_at = new Date(now()).toISOString(); }
        log(db, { kind: 'rezultat', detail: 'Termin brez rezultata (prisotnih ' + present.length + ')' + (s.reason ? ': ' + s.reason : ''), session_date: s.date });
        return true;
      },

      admin_clear_noresult(db, p) {
        requireAdmin(p);
        const s = closable(db, String(p.p_date));
        s.no_result = false; s.reason = ''; s.present = [];
        log(db, { kind: 'rezultat', detail: 'Odstranjena oznaka brez rezultata', session_date: s.date });
        return true;
      },

      // -------------------------------------------------------------- administrator: vpis preteklega termina
      // Za termine, ki so bili odigrani, preden je bila stran v uporabi (ali pozabljen vpis).
      // Gostje: v p_guests pridejo z začasnimi negativnimi id-ji (-1, -2 …), ki jih uporabljajo tudi p_crni/p_beli/p_present.
      admin_add_past_session(db, p) {
        requireAdmin(p);
        const date = String(p.p_date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T12:00:00Z'))) fail('Neveljaven datum termina.');
        if (date >= localDate(now())) fail('Pretekli termin mora imeti datum pred današnjim dnem. Današnji termin zaključiš v razdelku Zaključek termina.');
        const old = db.sessions[date];
        const hasData = old && (old.closed || old.cancelled || Object.keys(old.att).length || old.guests.length ||
          old.teams.crni.length || old.teams.beli.length);
        if (hasData && !p.p_replace) fail('Za ' + date + ' je termin že shranjen. Potrdi, da ga prepišeš.');

        const kind = p.p_kind === 'friendly' ? 'friendly' : p.p_kind === 'normal' || p.p_kind == null ? 'normal' : fail('Neznana vrsta termina.');
        const noResult = !!p.p_no_result;
        const s = blankSession(date);
        s.kind = kind;
        if (kind === 'friendly') {
          s.opponent = cleanName(p.p_opponent, 40);
          if (!s.opponent) fail('Vpiši ime nasprotnika.');
        }

        // gostje
        const tmp = new Map();
        const guestsIn = Array.isArray(p.p_guests) ? p.p_guests : [];
        if (guestsIn.length > 30) fail('Preveč gostov.');
        guestsIn.forEach(g => {
          const key = Number(g && g.id);
          const name = cleanName(g && g.name, 30);
          if (!name) fail('Vpiši ime gosta.');
          if (!(key < 0) || tmp.has(key)) fail('Neveljaven gost.');
          if (s.guests.some(x => x.name.toLowerCase() === name.toLowerCase())) fail('Gost ' + name + ' je vpisan dvakrat.');
          const ng = { id: db.nextId++, name, gk: !!g.gk };
          s.guests.push(ng); tmp.set(key, ng.id);
        });
        const known = new Set(db.players.map(x => x.id));
        const ids = list => [...new Set((Array.isArray(list) ? list : []).map(Number))].map(id => {
          if (id < 0) { if (!tmp.has(id)) fail('Neveljaven gost.'); return tmp.get(id); }
          if (!known.has(id)) fail('Igralca ni na seznamu.');
          return id;
        });

        const crni = ids(p.p_crni), beli = ids(p.p_beli);
        if (crni.some(id => beli.includes(id))) fail('Igralec ne more biti v obeh ekipah.');
        let present = [...new Set([...ids(p.p_present), ...crni, ...beli])];
        // gost, ki ni nikjer označen, ne spada v ta termin
        s.guests = s.guests.filter(g => present.includes(g.id));

        if (kind === 'normal' && !noResult) {
          const c = goal(p.p_goals_crni), b = goal(p.p_goals_beli);
          if (c === null || b === null) fail('Vpiši gole obeh ekip.');
          if (!crni.length || !beli.length) fail('V vsaki ekipi mora biti vsaj en igralec.');
          s.teams = { crni, beli };
          s.goals_crni = c; s.goals_beli = b;
          present = [];
        } else if (kind === 'friendly' && !noResult) {
          const u = goal(p.p_goals_us), t = goal(p.p_goals_them);
          if (u === null || t === null) fail('Vpiši gole obeh ekip.');
          if (!present.length) fail('Označi vsaj enega igralca, ki je igral.');
          s.goals_us = u; s.goals_them = t;
        } else {
          if (!present.length) fail('Označi vsaj enega igralca, ki je prišel.');
          s.no_result = true; s.reason = cleanName(p.p_reason, 80);
          if (kind === 'normal') s.teams = { crni, beli };
        }
        if (kind === 'friendly') s.allowed = present.filter(id => known.has(id));
        s.present = present;
        [...crni, ...beli, ...present].forEach(id => { if (known.has(id)) s.att[id] = 1; });
        s.published = kind === 'normal' && (crni.length + beli.length > 0);
        s.closed = true; s.closed_at = new Date(now()).toISOString();
        db.sessions[date] = s;

        const n = new Set([...crni, ...beli, ...present]).size;
        const what = s.no_result ? 'brez rezultata' + (s.reason ? ' (' + s.reason + ')' : '')
          : kind === 'friendly' ? 'Mi ' + s.goals_us + ' : ' + s.goals_them + ' ' + s.opponent
          : 'Črni ' + s.goals_crni + ' : ' + s.goals_beli + ' Beli';
        log(db, { kind: 'rezultat', detail: (hasData ? 'Popravljen pretekli termin: ' : 'Vpisan pretekli termin: ') + what + ' (igralcev ' + n + ')', session_date: date });
        return true;
      }
    };

    const READ_ONLY = new Set(['get_state', 'get_history', 'get_stats', 'get_trend', 'get_log', 'admin_get_session']);

    return {
      names: Object.keys(api),
      isReadOnly: name => READ_ONLY.has(name),
      has: name => Object.prototype.hasOwnProperty.call(api, name),
      // vrne { data } ali vrže ApiError; db se spremeni na mestu
      call(db, name, params) {
        if (!Object.prototype.hasOwnProperty.call(api, name)) fail('Neznana zahteva: ' + name);
        return api[name](db, params || {});
      }
    };
  }

  return { CONFIG, ApiError, engine, emptyDb, seedDb, localDate, addDays, currentDate, startMs, deadlineMs, localToUtc, weekdayOf };
});
