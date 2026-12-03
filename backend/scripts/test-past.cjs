// Preizkus vpisa preteklega termina: node scripts/test-past.cjs
const assert = require('assert');
const E = require('../src/engine.cjs');
let clock = Date.parse('2026-11-25T20:00:00Z');           // sreda
const eng = E.engine({ adminPassword: 'pw', now: () => clock });
const db = E.seedDb([{ name: 'Nal Aplinc' }, { name: 'Žiga Mravljak', gk: true }, { name: 'Ana' }, { name: 'Bor' }]);
const call = (n, p) => eng.call(db, n, p);
const A = p => Object.assign({ p_password: 'pw' }, p);

assert.throws(() => call('admin_add_past_session', { p_date: '2026-11-20' }), /geslo/);
assert.throws(() => call('admin_add_past_session', A({ p_date: '2026-11-25', p_crni: [1], p_beli: [2], p_goals_crni: 1, p_goals_beli: 0 })), /pred današnjim/);
assert.throws(() => call('admin_add_past_session', A({ p_date: '2026-11-20', p_crni: [1], p_beli: [], p_goals_crni: 1, p_goals_beli: 0 })), /vsaj en/);
assert.throws(() => call('admin_add_past_session', A({ p_date: '2026-11-20', p_crni: [1], p_beli: [2] })), /golov|gole/);
assert.throws(() => call('admin_add_past_session', A({ p_date: '2026-11-20', p_crni: [1], p_beli: [1], p_goals_crni: 1, p_goals_beli: 0 })), /obeh ekipah/);

call('admin_add_past_session', A({
  p_date: '2026-11-20', p_kind: 'normal',
  p_crni: [1, 2], p_beli: [3, -1], p_guests: [{ id: -1, name: 'Peter', gk: false }, { id: -2, name: 'Nihče' }],
  p_goals_crni: 7, p_goals_beli: 5
}));
let h = call('get_history', {});
assert.equal(h.length, 1);
assert.equal(h[0].nr, 1);
assert.deepEqual(h[0].crni, ['Nal Aplinc', 'Žiga Mravljak']);
assert.deepEqual(h[0].beli, ['Ana', 'Peter (gost)']);
assert.equal(db.sessions['2026-11-20'].guests.length, 1);   // neoznačen gost ni shranjen
let st = call('get_stats', {});
const nal = st.players.find(p => p.id === 1), bor = st.players.find(p => p.id === 4), ana = st.players.find(p => p.id === 3);
assert.equal(nal.w, 1); assert.equal(nal.att, 1);
assert.equal(ana.l, 1); assert.equal(bor.gp, 0); assert.equal(bor.att, 0);
assert.equal(call('get_trend', {}).terms.length, 1);
// trenutni termin ostane petek 27. 11., brez prijav
st = call('get_state', A({}));
assert.equal(st.session_date, '2026-11-27');
assert.equal(st.players.every(p => p.status === null), true);
assert.equal(st.pending.length, 0);

// ponovni vpis brez potrditve → napaka; s potrditvijo prepiše
assert.throws(() => call('admin_add_past_session', A({ p_date: '2026-11-20', p_crni: [1], p_beli: [2], p_goals_crni: 1, p_goals_beli: 1 })), /prepišeš/);
call('admin_add_past_session', A({ p_date: '2026-11-20', p_crni: [1, 4], p_beli: [2, 3], p_goals_crni: 2, p_goals_beli: 2, p_replace: true }));
h = call('get_history', {});
assert.equal(h.length, 1);
assert.deepEqual(h[0].crni, ['Nal Aplinc', 'Bor']);
assert.equal(call('get_stats', {}).players.find(p => p.id === 4).d, 1);
// popravek rezultata prek obstoječega obrazca še vedno deluje
call('admin_set_result', A({ p_date: '2026-11-20', p_crni: 3, p_beli: 2 }));
assert.equal(call('get_history', {})[0].goals_crni, 3);

// prijateljska + brez rezultata
call('admin_add_past_session', A({ p_date: '2026-11-13', p_kind: 'friendly', p_opponent: 'NK Radlje', p_present: [1, 2, 3], p_goals_us: 4, p_goals_them: 6 }));
call('admin_add_past_session', A({ p_date: '2026-11-06', p_no_result: true, p_present: [1, 4], p_reason: 'menjave' }));
h = call('get_history', {});
assert.deepEqual(h.map(x => x.nr + ' ' + x.date), ['3 2026-11-20', '2 2026-11-13', '1 2026-11-06']);
assert.equal(h[1].opponent, 'NK Radlje');
assert.deepEqual(h[2].present, ['Nal Aplinc', 'Bor']);
st = call('get_stats', {});
assert.equal(st.total_all, 3);
assert.equal(st.players.find(p => p.id === 1).att, 3);
assert.equal(st.total, 1);
assert.equal(call('get_log', {})[0].detail.startsWith('Vpisan pretekli termin'), true);

// normalni potek naprej
clock = Date.parse('2026-11-27T15:00:00Z');
call('set_attendance', { p_player: 1, p_status: 1 });
assert.equal(call('get_state', {}).session_date, '2026-11-27');
console.log('Pretekli termin: vsi preizkusi OK');
