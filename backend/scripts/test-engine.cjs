// Hiter preizkus poslovne logike: node scripts/test-engine.js
const assert = require('assert');
const E = require('../src/engine.cjs');
let clock = Date.parse('2026-11-25T15:00:00Z');           // sreda
const eng = E.engine({ adminPassword: 'pw', now: () => clock });
const db = E.seedDb([{ name: 'Nal Aplinc' }, { name: 'Žiga Mravljak', gk: true }]);
const call = (n, p) => eng.call(db, n, p);
const A = p => Object.assign({ p_password: 'pw' }, p);

let st = call('get_state', {});
assert.equal(st.session_date, '2026-11-27');
assert.equal(st.deadline, '2026-11-27T17:00:00.000Z');    // 18:00 v Ljubljani (CET)
assert.equal(st.start, '2026-11-27T18:00:00.000Z');
assert.equal(st.deadline_label, '18:00');
assert.equal(st.players.length, 2);
assert.equal(st.is_admin, false);

call('set_attendance', { p_player: 1, p_status: 1 });
call('set_attendance', { p_player: 2, p_status: 1 });
call('add_guest', { p_name: 'Peter', p_gk: false });
st = call('get_state', {});
assert.equal(st.players.filter(p => p.status === 1).length, 3);

// rok: petek 18:00
clock = Date.parse('2026-11-27T17:00:01Z');
assert.throws(() => call('set_attendance', { p_player: 1, p_status: 0 }), /zaprte/);
call('set_attendance', A({ p_player: 1, p_status: 1 }));   // admin lahko
assert.equal(call('get_state', {}).locked, true);

assert.throws(() => call('admin_set_teams', { p_crni: [1], p_beli: [2] }), /geslo/);
call('admin_set_teams', A({ p_crni: [1], p_beli: [2, 3] }));
call('admin_set_published', A({ p_published: true }));
clock = Date.parse('2026-11-27T20:30:00Z');
call('admin_set_result', A({ p_date: '2026-11-27', p_crni: 5, p_beli: 3 }));
st = call('get_state', {});
assert.equal(st.session_date, '2026-12-04');               // samodejno naslednji petek
assert.equal(st.players.every(p => p.status === null), true);

const h = call('get_history', {});
assert.equal(h.length, 1);
assert.deepEqual(h[0].beli, ['Žiga Mravljak', 'Peter (gost)']);
const s = call('get_stats', {});
const nal = s.players.find(p => p.id === 1);
assert.equal(nal.w, 1); assert.equal(nal.form, 'Z'); assert.equal(s.total, 1);

// odpade + prijateljska
clock = Date.parse('2026-12-01T10:00:00Z');
call('admin_set_cancelled', A({ p_reason: 'dvorana zasedena' }));
assert.throws(() => call('set_attendance', { p_player: 1, p_status: 1 }), /odpade/);
call('admin_set_kind', A({ p_kind: 'friendly', p_opponent: 'NK Test', p_allowed: [2] }));
assert.throws(() => call('set_attendance', { p_player: 1, p_status: 1 }), /ni na seznamu/);
call('set_attendance', { p_player: 2, p_status: 1 });
clock = Date.parse('2026-12-04T20:00:00Z');
call('admin_set_friendly_result', A({ p_date: '2026-12-04', p_us: 2, p_them: 1, p_present: [2] }));
assert.equal(call('get_stats', {}).total_all, 2);
assert.equal(call('get_state', {}).session_date, '2026-12-11');
// poletni čas: 19:00 CEST = 17:00 UTC
const eng2 = E.engine({ adminPassword: 'x', now: () => Date.parse('2027-06-01T10:00:00Z') });
assert.equal(eng2.call(E.seedDb([]), 'get_state', {}).start, '2027-06-04T17:00:00.000Z');
console.log('OK – vsi preizkusi uspešni. Dnevnik:', call('get_log', {}).length, 'vnosov');

// predlogi ekip
{
  let clock = Date.parse('2026-11-25T15:00:00Z');
  const eng = E.engine({ adminPassword: 'pw', now: () => clock });
  const db = E.seedDb([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]);
  const call = (n, p) => eng.call(db, n, p);
  [1, 2, 3].forEach(id => call('set_attendance', { p_player: id, p_status: 1 }));
  assert.throws(() => call('propose_teams', { p_author: 'A', p_crni: [1], p_beli: [] }), /vsaj en/);
  const id1 = call('propose_teams', { p_author: 'A', p_crni: [1, 4], p_beli: [2, 3] });   // 4 ne pride → izpuščen
  let st = call('get_state', {});
  assert.deepEqual(st.proposals[0].crni, [1]);
  const id2 = call('propose_teams', { p_author: 'a', p_crni: [2], p_beli: [1, 3] });      // zamenja prejšnjega
  st = call('get_state', {});
  assert.equal(st.proposals.length, 1); assert.equal(st.proposals[0].id, id2);
  assert.throws(() => call('admin_decide_proposal', { p_id: id2, p_accept: true }), /geslo/);
  call('admin_decide_proposal', { p_password: 'pw', p_id: id2, p_accept: true });
  st = call('get_state', {});
  assert.equal(st.players.find(p => p.id === 2).team, 'crni');
  assert.equal(st.proposals[0].status, 'accepted');
  const id3 = call('propose_teams', { p_author: 'C', p_crni: [3], p_beli: [1, 2] });
  call('admin_decide_proposal', { p_password: 'pw', p_id: id3, p_accept: false });
  assert.equal(call('get_state', {}).proposals.find(x => x.id === id3).status, 'rejected');
  assert.ok(id1 > 0);
  // anonimni predlogi: brez imena, nihče (niti administrator) ne vidi avtorja ali naprave
  assert.throws(() => call('propose_teams', { p_crni: [3], p_beli: [1] }), /Anonimno/);
  const a1 = call('propose_teams', { p_anonymous: true, p_author: 'B', p_device: 'dev-1', p_crni: [3], p_beli: [1] });
  const a2 = call('propose_teams', { p_anonymous: true, p_device: 'dev-2', p_crni: [1], p_beli: [3] });
  let ps = call('get_state', { p_password: 'pw' }).proposals;
  const pa1 = ps.find(x => x.id === a1);
  assert.equal(pa1.author, ''); assert.equal(pa1.device, undefined);
  assert.ok(ps.find(x => x.id === a2));
  const a3 = call('propose_teams', { p_anonymous: true, p_device: 'dev-1', p_crni: [1, 2], p_beli: [3] });   // ista naprava → zamenja a1
  ps = call('get_state', {}).proposals;
  assert.ok(!ps.find(x => x.id === a1)); assert.ok(ps.find(x => x.id === a3)); assert.ok(ps.find(x => x.id === a2));
  assert.ok(!JSON.stringify(call('get_log', {})).includes('predlog ekip: B'));
  call('admin_decide_proposal', { p_password: 'pw', p_id: a3, p_accept: true });
  console.log('OK – predlogi ekip.');
}
