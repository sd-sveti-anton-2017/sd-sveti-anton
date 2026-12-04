// Obvestila na telefon (Web Push). Ključi se ustvarijo sami in shranijo v MongoDB,
// zato jih ni treba ročno nastavljati. Kdaj gre kaj ven, določa push-plan.cjs.
import webpush from "web-push";
import Narocnina from "./models/Narocnina.js";
import Nastavitev from "./models/Nastavitev.js";
import Plan from "./push-plan.cjs";

let keys = null;

export async function init(subject) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    const fresh = webpush.generateVAPIDKeys();
    await Nastavitev.updateOne({ _id: "vapid" }, { $setOnInsert: { vrednost: fresh } }, { upsert: true });
    keys = (await Nastavitev.findById("vapid").lean()).vrednost;
  }
  webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
}

export const publicKey = () => keys && keys.publicKey;

function validSub(s) {
  return s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000 &&
    s.keys && typeof s.keys.p256dh === "string" && typeof s.keys.auth === "string";
}

export async function subscribe(sub, player) {
  if (!validSub(sub)) throw new Error("Neveljavna naročnina.");
  const igralec = Number.isInteger(player) ? player : null;
  await Narocnina.updateOne(
    { endpoint: sub.endpoint },
    { $set: { kljuci: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, igralec, napake: 0, zadnjaNapaka: "" } },
    { upsert: true }
  );
}

export async function unsubscribe(endpoint) {
  if (typeof endpoint === "string") await Narocnina.deleteOne({ endpoint });
}

// vrne true ali opis napake (npr. "403 BadJwtToken")
async function sendOne(n, payload) {
  try {
    await webpush.sendNotification({ endpoint: n.endpoint, keys: n.kljuci }, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "high" });
    if (n.napake || n.zadnjaNapaka) await Narocnina.updateOne({ _id: n._id }, { $set: { napake: 0, zadnjaNapaka: "" } });
    return true;
  } catch (e) {
    const err = ((e.statusCode || "") + " " + (e.body || e.message || "")).trim().slice(0, 200);
    console.error("Obvestilo ni šlo na", n.endpoint.slice(0, 60), err);
    // 404/410 = telefon je obvestila izklopil ali aplikacijo odstranil
    if (e.statusCode === 404 || e.statusCode === 410) await Narocnina.deleteOne({ _id: n._id });
    else await Narocnina.updateOne({ _id: n._id }, { $inc: { napake: 1 }, $set: { zadnjaNapaka: err } });
    return err || "napaka";
  }
}

export async function sendTest(endpoint) {
  const n = await Narocnina.findOne({ endpoint }).lean();
  if (!n) throw new Error("Ta naprava nima vklopljenih obvestil.");
  const r = await sendOne(n, { title: "ŠD Sveti Anton", body: "Obvestila delujejo ✅", url: "/", tag: "test" });
  if (r !== true) throw new Error("Obvestila ni bilo mogoče poslati (" + r + ").");
}

/**
 * Pošlje obvestilo, ki je na vrsti (če je). loadDb = funkcija, ki naloži podatke za engine.
 * Za vsako obvestilo si zapomnimo, katere naprave so ga že dobile. Kdor ga še ni (pošiljanje
 * ni uspelo ali je obvestila vklopil kasneje), ga dobi ob naslednjem preverjanju, dokler
 * traja okno (3 ure). Tako en neuspel poskus ne pomeni, da obvestila ni.
 */
const skip = new Set();   // obvestila, ki jih ta termin ni (odpade, prijateljska)
export async function runDue(loadDb, now = Date.now()) {
  const wk = Plan.windowKey(now);
  if (!wk) return { sent: 0, reason: "nič ni na vrsti" };
  if (skip.has(wk)) return { sent: 0, reason: "termin odpade ali je prijateljska tekma", key: wk };
  const db = await loadDb();
  const d = Plan.due(db, now, { everyone: process.env.OPOMNIKI_SAMO_NEODLOCENI !== "1" });
  if (!d) { skip.add(wk); return { sent: 0, reason: "termin odpade ali je prijateljska tekma", key: wk }; }
  const rec = ((await Nastavitev.findById(d.key).lean()) || {}).vrednost || {};
  const got = new Set(rec.prejeli || []);
  const all = (await Narocnina.find().lean()).filter(n => d.wants(n.igralec));
  const todo = all.filter(n => !got.has(String(n._id)));
  if (!todo.length) return { sent: 0, reason: all.length ? "že poslano" : "ni naprav z vklopljenimi obvestili", key: d.key, prejelo: got.size };
  const payload = { title: d.title, body: d.body, url: d.url, tag: d.key };
  const ok = [], napake = [];
  for (const n of todo) {
    const r = await sendOne(n, payload);
    if (r === true) ok.push(String(n._id)); else napake.push(r);
  }
  await Nastavitev.updateOne({ _id: d.key }, {
    $addToSet: { "vrednost.prejeli": { $each: ok } },
    $set: { "vrednost.zadnjic": new Date(now).toISOString(), "vrednost.napake": napake.slice(0, 5) },
    $setOnInsert: { "vrednost.cas": new Date(now).toISOString() }
  }, { upsert: true });
  console.log("Obvestilo", d.key, "poslano", ok.length + "/" + todo.length, napake.length ? napake : "");
  return { sent: ok.length, of: todo.length, key: d.key, prejelo: got.size + ok.length, napake };
}

/** Koliko naprav ima vklopljena obvestila in kaj je bilo nazadnje poslano (za preverjanje). */
export async function status() {
  const [naprav, zadnja] = await Promise.all([
    Narocnina.countDocuments(),
    Nastavitev.find({ _id: /^push:/ }).sort({ updatedAt: -1 }).limit(5).lean()
  ]);
  const napake = await Narocnina.find({ zadnjaNapaka: { $nin: ["", null] } }).limit(10).lean();
  return {
    kljuc: !!publicKey(), naprav,
    zadnja: zadnja.map(x => { const v = x.vrednost || {}; return { obvestilo: x._id, cas: v.cas, zadnjic: v.zadnjic, prejelo: (v.prejeli || []).length || v.poslano || 0, napake: v.napake || [] }; }),
    naprave_z_napako: napake.map(n => ({ igralec: n.igralec, napaka: n.zadnjaNapaka, poskusov: n.napake }))
  };
}
