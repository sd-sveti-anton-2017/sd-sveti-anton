// Preizkus pretvorbe in shranjevanja brez prave baze: modeli so zamenjani s pomnilnikom.
import assert from "assert";
import E from "../src/engine.cjs";
import * as M from "../src/mapping.js";
import Igralec from "../src/models/Igralec.js";
import Termin from "../src/models/Termin.js";
import Sprememba from "../src/models/Sprememba.js";
import Stevec from "../src/models/Stevec.js";
import * as repo from "../src/repo.js";

// --- "baza" v pomnilniku (dokumenti gredo skozi mongoose sheme, kot v pravi bazi)
const mem = { igralci: [], termini: [], spremembe: [], stevci: [] };
const norm = (Model, d) => { const x = new Model(d).toObject(); delete x._id; return x; };
const lean = arr => ({ lean: async () => structuredClone(arr) });
const fakeModel = (Model, coll, key) => {
  Model.find = () => ({ ...lean(mem[coll]), sort: () => ({ limit: n => lean(mem[coll].slice().sort((a, b) => b.cas - a.cas).slice(0, n)) }) });
  Model.findById = id => lean(mem[coll].find(x => x._id === id) || null);
  Model.estimatedDocumentCount = async () => mem[coll].length;
  Model.create = async d => { mem[coll].push(norm(Model, d)); };
  Model.insertMany = async ds => { ds.forEach(d => mem[coll].push(norm(Model, d))); };
  Model.updateOne = async (q, u) => {
    const k = Object.keys(q)[0];
    let doc = mem[coll].find(x => x[k] === q[k]);
    if (u.$max) {
      if (!doc) { doc = { [k]: q[k], ...u.$max }; mem[coll].push(doc); }
      else Object.keys(u.$max).forEach(f => { doc[f] = Math.max(doc[f], u.$max[f]); });
      return;
    }
    const merged = norm(Model, { ...(doc || {}), ...u.$set });
    if (doc) Object.assign(doc, merged); else mem[coll].push(merged);
  };
};
fakeModel(Igralec, "igralci"); fakeModel(Termin, "termini"); fakeModel(Sprememba, "spremembe"); fakeModel(Stevec, "stevci");
// Map v lean() je v pravi bazi navaden objekt
const fixMaps = () => mem.termini.forEach(t => { if (t.prijave instanceof Map) t.prijave = Object.fromEntries(t.prijave); });

let clock = Date.parse("2026-11-25T15:00:00Z");
const eng = E.engine({ adminPassword: "pw", now: () => clock, logKeep: Infinity });
async function call(name, p) {
  fixMaps();
  const db = await repo.load();
  const before = repo.snapshot(db);
  const r = eng.call(db, name, p);
  if (!eng.isReadOnly(name)) await repo.save(db, before);
  fixMaps();
  return r;
}
const A = p => ({ p_password: "pw", ...p });

await repo.ensureSeed([{ name: "Nal Aplinc" }, { name: "Žiga Mravljak", gk: true }]);
await call("set_attendance", { p_player: 1, p_status: 1 });
await call("set_attendance", { p_player: 2, p_status: 1 });
const gid = await call("add_guest", { p_name: "Peter", p_gk: true });
assert.equal(gid, 3);
const pid = await call("admin_add_player", A({ p_name: "Luka", p_gk: false }));
assert.equal(pid, 4);
await call("set_attendance", { p_player: 4, p_status: 0 });
await call("propose_teams", { p_author: "Nal Aplinc", p_crni: [1], p_beli: [2, 3] });
assert.equal(mem.termini[0].predlogi.length, 1);
await call("admin_set_teams", A({ p_crni: [1, 4], p_beli: [2, 3] }));
await call("admin_set_published", A({ p_published: true }));
clock = Date.parse("2026-11-27T20:00:00Z");
await call("admin_set_result", A({ p_date: "2026-11-27", p_crni: 4, p_beli: 2 }));

const st = await call("get_state", {});
assert.equal(st.session_date, "2026-12-04");
const h = await call("get_history", {});
assert.deepEqual(h[0].crni, ["Nal Aplinc"]);              // Luka je bil odjavljen
assert.deepEqual(h[0].beli, ["Žiga Mravljak", "Peter (gost)"]);
const s = await call("get_stats", {});
assert.equal(s.players.find(p => p.id === 1).w, 1);
assert.equal(s.players.find(p => p.id === 2).l, 1);
assert.equal((await call("get_log", {})).length, 9);
assert.equal(mem.termini.length, 1);
assert.equal(mem.termini[0].goliCrni, 4);
assert.equal(mem.igralci.length, 3);
assert.equal(mem.stevci[0].vrednost, 6);

// pretvorba tja in nazaj ne izgubi ničesar
const t0 = M.terminToEngine(mem.termini[0]);
assert.deepEqual(M.terminToEngine(norm(Termin, M.terminFromEngine(t0))), t0);
console.log("OK – shranjevanje in pretvorba delujeta. Primer termina v bazi:");
console.log(JSON.stringify({ ...mem.termini[0], prijave: mem.termini[0].prijave }, null, 0).slice(0, 400) + " …");
