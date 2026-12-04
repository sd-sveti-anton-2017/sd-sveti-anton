// Preizkus urnika obvestil: node scripts/test-push.cjs
const assert = require('assert');
const E = require('../src/engine.cjs');
const P = require('../src/push-plan.cjs');

const db = E.seedDb([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }]);
const at = (date, h, mi) => E.localToUtc(date, h, mi || 0);
const fri = '2026-12-11';
db.sessions[fri] = Object.assign({}, { date: fri, kind: 'normal', cancelled: false, closed: false, att: { 1: 1, 2: 0 }, allowed: [] });

// torek
assert.strictEqual(P.due(db, at('2026-12-08', 17, 59)), null, 'pred 18:00 nič');
let d = P.due(db, at('2026-12-08', 18, 5));
assert.strictEqual(d.type, 'torek');
assert.strictEqual(d.key, 'push:2026-12-11:torek');
assert.ok(d.body.startsWith('Petek, 11. 12. · termin telovadnica Radlje ob 19:00'), d.body);
assert.strictEqual(d.title, 'Se še nisi vpisal za termin? Prijavi se zdaj😄');
assert.deepStrictEqual([1, 2, 3, null, 99].map(d.wants), [false, false, true, true, true], 'samo brez odgovora');
assert.deepStrictEqual([1, 2, 3].map(P.due(db, at('2026-12-08', 18, 5), { everyone: true }).wants), [true, true, true]);
assert.strictEqual(P.due(db, at('2026-12-08', 21, 0)), null, 'po 3 urah nič');
assert.strictEqual(P.due(db, at('2026-12-09', 18, 5)), null, 'sreda nič');

// četrtek
d = P.due(db, at('2026-12-10', 17, 1));
assert.strictEqual(d.type, 'cetrtek');
assert.ok(d.body.startsWith('Jutri · '), d.body);
assert.strictEqual(P.due(db, at('2026-12-10', 16, 59)), null);

// petek
d = P.due(db, at('2026-12-11', 18, 0));
assert.strictEqual(d.type, 'petek');
assert.strictEqual(d.title, 'Predlagaj ekipo za termin');
assert.strictEqual(d.url, '/#predlogi');
assert.deepStrictEqual([1, 2, 3].map(d.wants), [true, true, true], 'petek vsem');

// poletni čas (CEST) – torek 18:00 je 16:00 UTC
d = P.due(db, Date.UTC(2026, 5, 9, 16, 1));
assert.strictEqual(d && d.type, 'torek');
assert.strictEqual(P.due(db, Date.UTC(2026, 5, 9, 15, 59)), null);

// termin brez zapisa v bazi (nihče se še ni prijavil) → vsi brez odgovora
d = P.due(db, at('2026-12-15', 18, 10));
assert.strictEqual(d.friday, '2026-12-18');
assert.deepStrictEqual([1, 2].map(d.wants), [true, true]);

// odpovedan termin → nič
db.sessions[fri].cancelled = true;
assert.strictEqual(P.due(db, at('2026-12-08', 18, 5)), null);
db.sessions[fri].cancelled = false;

// prijateljska: samo igralci s seznama, petek nič
Object.assign(db.sessions[fri], { kind: 'friendly', allowed: [1, 3] });
d = P.due(db, at('2026-12-08', 18, 5));
assert.deepStrictEqual([1, 2, 3, 4].map(d.wants), [false, false, true, false]);
assert.strictEqual(P.due(db, at('2026-12-11', 18, 5)), null);

console.log('test-push: vse v redu');
