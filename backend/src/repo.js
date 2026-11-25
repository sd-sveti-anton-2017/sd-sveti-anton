// Branje in shranjevanje podatkov: naloži vse iz MongoDB v obliko za engine,
// po spremembi pa shrani nazaj samo tisto, kar se je spremenilo.
import Igralec from "./models/Igralec.js";
import Termin from "./models/Termin.js";
import Sprememba from "./models/Sprememba.js";
import Stevec from "./models/Stevec.js";
import * as M from "./mapping.js";

const LOG_LOAD = 100;   // zavihek Spremembe kaže zadnjih 100

export async function ensureSeed(initialPlayers) {
  if (await Igralec.estimatedDocumentCount() > 0) return;
  let id = 1;
  for (const p of initialPlayers) await Igralec.create({ id: id++, ime: p.name, vratar: !!p.gk });
  await Stevec.updateOne({ _id: "id" }, { $max: { vrednost: id } }, { upsert: true });
  console.log("Ustvarjeni začetni igralci:", initialPlayers.map(p => p.name).join(", "));
}

export async function load() {
  const [igralci, termini, spremembe, stevec] = await Promise.all([
    Igralec.find().lean(),
    Termin.find().lean(),
    Sprememba.find().sort({ cas: -1 }).limit(LOG_LOAD).lean(),
    Stevec.findById("id").lean()
  ]);
  const players = igralci.map(M.igralecToEngine);
  const maxId = Math.max(0, ...players.map(p => p.id), ...termini.flatMap(t => (t.gostje || []).map(g => g.id)));
  const sessions = {};
  termini.forEach(t => { sessions[t.datum] = M.terminToEngine(t); });
  return {
    nextId: Math.max(stevec ? stevec.vrednost : 1, maxId + 1),
    players, sessions,
    log: spremembe.reverse().map(M.spremembaToEngine)
  };
}

const snap = db => ({
  nextId: db.nextId,
  logLen: db.log.length,
  players: new Map(db.players.map(p => [p.id, JSON.stringify(p)])),
  sessions: new Map(Object.values(db.sessions).map(s => [s.date, JSON.stringify(s)]))
});
export const snapshot = snap;

export async function save(db, before) {
  const ops = [];
  for (const p of db.players) {
    if (before.players.get(p.id) !== JSON.stringify(p)) {
      ops.push(Igralec.updateOne({ id: p.id }, { $set: M.igralecFromEngine(p) }, { upsert: true }));
    }
  }
  for (const s of Object.values(db.sessions)) {
    if (before.sessions.get(s.date) !== JSON.stringify(s)) {
      ops.push(Termin.updateOne({ datum: s.date }, { $set: M.terminFromEngine(s) }, { upsert: true }));
    }
  }
  const novi = db.log.slice(before.logLen);
  if (novi.length) ops.push(Sprememba.insertMany(novi.map(M.spremembaFromEngine)));
  if (db.nextId !== before.nextId) ops.push(Stevec.updateOne({ _id: "id" }, { $max: { vrednost: db.nextId } }, { upsert: true }));
  await Promise.all(ops);
}
