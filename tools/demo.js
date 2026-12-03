/*
 * Predogled brez strežnika: ista logika (engine.js), podatki samo v tem brskalniku.
 * Izmišljeni igralci in rezultati, samo za ogled. Administratorsko geslo v predogledu: anton
 */
(function () {
  'use strict';
  const E = window.SDSAEngine;
  const DEMO_PW = 'anton';
  const KEY = 'sdsa-demo-v2';

  function buildSeed() {
    let clock = Date.now();
    const eng = E.engine({ adminPassword: DEMO_PW, now: () => clock });
    const db = E.seedDb([
      { name: 'Nal Aplinc' }, { name: 'Žiga Mravljak', gk: true },
      { name: 'Luka K.' }, { name: 'Jan P.' }, { name: 'Matic R.' }, { name: 'Tilen V.' },
      { name: 'Rok Š.' }, { name: 'Gal H.' }, { name: 'Miha Ž.' }, { name: 'Žan B.', gk: true },
      { name: 'Anže L.' }, { name: 'Blaž T.' }
    ]);
    const call = (n, p) => eng.call(db, n, Object.assign({ p_password: DEMO_PW }, p || {}));
    const ids = db.players.map(p => p.id);
    const at = (date, h) => E.startMs(date) + (h - 19) * 3600000;

    // zadnjih 7 petkov pred trenutnim terminom
    const curDate = E.currentDate(db, Date.now());
    const past = [];
    for (let i = 7; i >= 1; i--) past.push(E.addDays(curDate, -7 * i));

    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const scores = [[5, 3], [4, 4], [2, 6], [7, 5], null, [3, 2], [6, 6]];

    past.forEach((d, k) => {
      clock = at(d, 12);
      if (k === 4) {                       // en termin je odpadel
        call('admin_set_cancelled', { p_reason: 'dvorana zasedena' });
        return;
      }
      if (k === 2) {                       // prijateljska tekma
        const allowed = ids.slice(0, 9);
        call('admin_set_kind', { p_kind: 'friendly', p_opponent: 'NK Vuzenica veterani', p_allowed: allowed });
        allowed.forEach(id => { if (rnd() > 0.2) call('set_attendance', { p_player: id, p_status: 1 }); });
        clock = at(d, 21);
        const pres = allowed.filter(() => rnd() > 0.25);
        call('admin_set_friendly_result', { p_date: d, p_us: 6, p_them: 4, p_present: pres.length ? pres : allowed });
        return;
      }
      const going = ids.filter(id => rnd() > 0.22);
      ids.forEach(id => call('set_attendance', { p_player: id, p_status: going.includes(id) ? 1 : (rnd() > 0.5 ? 0 : null) }));
      if (k === 5) call('add_guest', { p_name: 'Marko (Krištofov bratranec)', p_gk: false });
      const s = db.sessions[d];
      const pool = going.concat(s.guests.map(g => g.id));
      const gks = pool.filter(id => (db.players.find(p => p.id === id) || {}).gk);
      const rest = pool.filter(id => !gks.includes(id)).sort(() => rnd() - 0.5);
      const crni = [], beli = [];
      gks.forEach((id, i) => (i % 2 ? beli : crni).push(id));
      rest.forEach(id => (crni.length <= beli.length ? crni : beli).push(id));
      call('admin_set_teams', { p_crni: crni, p_beli: beli });
      call('admin_set_published', { p_published: true });
      clock = at(d, 21);
      const sc = scores[k];
      call('admin_set_result', { p_date: d, p_crni: sc[0], p_beli: sc[1] });
    });

    // trenutni termin: nekaj prijav
    clock = Math.min(Date.now(), E.deadlineMs(curDate) - 3600000);
    const yes = [1, 2, 3, 4, 6, 7, 10], no = [5, 9];
    yes.forEach(i => call('set_attendance', { p_player: ids[i - 1], p_status: 1, p_password: null }));
    no.forEach(i => call('set_attendance', { p_player: ids[i - 1], p_status: 0, p_password: null }));
    call('add_guest', { p_name: 'Peter', p_gk: false, p_password: null });
    // primer predloga ekip
    const coming = yes.map(i => ids[i - 1]);
    call('propose_teams', { p_author: 'Luka K.', p_crni: [coming[0], coming[2], coming[4], coming[6]], p_beli: [coming[1], coming[3], coming[5]], p_password: null });
    call('propose_teams', { p_anonymous: true, p_device: 'demo-anon', p_crni: [coming[1], coming[2], coming[5], coming[6]], p_beli: [coming[0], coming[3], coming[4]], p_password: null });
    return db;
  }

  let db = null;
  try { const raw = localStorage.getItem(KEY); if (raw) db = JSON.parse(raw); } catch (e) { db = null; }
  // shranjen predogled je za drug teden: zgradi novega
  if (db && (!db._built || E.currentDate(db, Date.now()) !== db._built)) db = null;
  if (!db) { db = buildSeed(); db._built = E.currentDate(db, Date.now()); }

  const eng = E.engine({ adminPassword: DEMO_PW });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ni shrambe */ } };

  window.SDSA_DEMO = {
    password: DEMO_PW,
    reset() { try { localStorage.removeItem(KEY); } catch (e) { /* */ } db = buildSeed(); db._built = E.currentDate(db, Date.now()); },
    async rpc(name, params) {
      await new Promise(r => setTimeout(r, 60));
      try {
        const data = eng.call(db, name, JSON.parse(JSON.stringify(params || {})));
        if (!eng.isReadOnly(name)) save();
        return { data: JSON.parse(JSON.stringify(data === undefined ? null : data)), error: null };
      } catch (e) {
        return { data: null, error: { message: e instanceof E.ApiError ? e.message : 'Napaka: ' + e.message } };
      }
    }
  };
})();
