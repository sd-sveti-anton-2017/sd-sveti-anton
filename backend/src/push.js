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
    { $set: { kljuci: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, igralec, napake: 0 } },
    { upsert: true }
  );
}

export async function unsubscribe(endpoint) {
  if (typeof endpoint === "string") await Narocnina.deleteOne({ endpoint });
}

async function sendOne(n, payload) {
  try {
    await webpush.sendNotification({ endpoint: n.endpoint, keys: n.kljuci }, JSON.stringify(payload), { TTL: 6 * 3600 });
    if (n.napake) await Narocnina.updateOne({ _id: n._id }, { $set: { napake: 0 } });
    return true;
  } catch (e) {
    // 404/410 = telefon je obvestila izklopil ali aplikacijo odstranil
    if (e.statusCode === 404 || e.statusCode === 410 || (n.napake || 0) >= 9) await Narocnina.deleteOne({ _id: n._id });
    else await Narocnina.updateOne({ _id: n._id }, { $inc: { napake: 1 } });
    return false;
  }
}

export async function sendTest(endpoint) {
  const n = await Narocnina.findOne({ endpoint }).lean();
  if (!n) throw new Error("Ta naprava nima vklopljenih obvestil.");
  const ok = await sendOne(n, { title: "ŠD Sveti Anton", body: "Obvestila delujejo ✅", url: "/", tag: "test" });
  if (!ok) throw new Error("Obvestila ni bilo mogoče poslati.");
}

/** Pošlje obvestilo, ki je na vrsti (če je). loadDb = funkcija, ki naloži podatke za engine. */
export async function runDue(loadDb, now = Date.now()) {
  const db = await loadDb();
  const d = Plan.due(db, now, { everyone: process.env.OPOMNIKI_VSEM === "1" });
  if (!d) return { sent: 0, reason: "nič ni na vrsti" };
  // zapis "poslano" naredimo pred pošiljanjem, da dva hkratna klica ne pošljeta dvakrat
  const r = await Nastavitev.updateOne({ _id: d.key }, { $setOnInsert: { vrednost: { cas: new Date(now).toISOString() } } }, { upsert: true });
  if (!r.upsertedCount) return { sent: 0, reason: "že poslano", key: d.key };
  const subs = (await Narocnina.find().lean()).filter(n => d.wants(n.igralec));
  const payload = { title: d.title, body: d.body, url: d.url, tag: d.key };
  let sent = 0;
  for (const n of subs) if (await sendOne(n, payload)) sent++;
  await Nastavitev.updateOne({ _id: d.key }, { $set: { "vrednost.poslano": sent, "vrednost.prejemnikov": subs.length } });
  console.log("Obvestilo", d.key, "poslano", sent + "/" + subs.length);
  return { sent, of: subs.length, key: d.key };
}
