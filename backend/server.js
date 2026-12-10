/*
 * ŠD Sveti Anton – backend (Node.js + Express + MongoDB/mongoose). Teče na Render.com.
 *
 *   POST /api/<ime>   telo: JSON s parametri  →  { data } ali { error: { message } }
 *   GET  /            preverjanje, ali strežnik teče
 *   /api/push/...     obvestila na telefon (glej src/push.js); /api/push/cron naj kliče budilka (cron-job.org)
 *
 * Pravila (rok, prijave, ekipe, rezultati, lestvica) so v src/engine.cjs.
 */
import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import E from "./src/engine.cjs";
import * as repo from "./src/repo.js";
import * as push from "./src/push.js";

const PORT = Number(process.env.PORT || 3000);
const { MONGODB_URI, ADMIN_PASSWORD } = process.env;
const FRONTEND_URL = (process.env.FRONTEND_URL || "*").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);

if (!MONGODB_URI) { console.error("Manjka MONGODB_URI (glej .env.example)."); process.exit(1); }
if (!ADMIN_PASSWORD) { console.error("Manjka ADMIN_PASSWORD (glej .env.example)."); process.exit(1); }

// začetni igralci (samo ob prvem zagonu, ko je baza prazna)
const INITIAL_PLAYERS = [
  { name: "Nal Aplinc" },
  { name: "Žiga Mravljak", gk: true }
];

const engine = E.engine({ adminPassword: ADMIN_PASSWORD, logKeep: Infinity });

// spremembe izvajamo eno za drugo, da se dva hkratna klika ne prepišeta
let queue = Promise.resolve();
const serial = fn => { const r = queue.then(fn, fn); queue = r.catch(() => {}); return r; };

async function run(name, params) {
  if (engine.isReadOnly(name)) {
    const db = await repo.load();
    return engine.call(db, name, params);
  }
  return serial(async () => {
    const db = await repo.load();
    const before = repo.snapshot(db);
    const result = engine.call(db, name, params);   // napaka → nič se ne shrani
    await repo.save(db, before);
    return result;
  });
}

// preprosta zavora proti ugibanju gesla
const fails = new Map();
const WINDOW = 10 * 60 * 1000;
const tooMany = ip => { const f = fails.get(ip); return f && f.n >= 10 && Date.now() - f.t < WINDOW; };
function noteFail(ip) {
  const f = fails.get(ip) || { n: 0, t: 0 };
  if (Date.now() - f.t > WINDOW) f.n = 0;
  f.n++; f.t = Date.now(); fails.set(ip, f);
}

const app = express();
app.set("trust proxy", true);
app.use(cors({ origin: FRONTEND_URL.includes("*") ? true : FRONTEND_URL }));
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => res.json({ ok: true, app: "ŠD Sveti Anton", db: mongoose.connection.readyState === 1 }));

// ---------------------------------------------------------------- obvestila (Web Push)
const ok = (res, data) => res.json({ data: data === undefined ? true : data });
const bad = (res, e) => res.status(400).json({ error: { message: e.message || String(e) } });

app.get("/api/push/key", (req, res) => {
  const key = push.publicKey();
  if (!key) return res.status(503).json({ error: { message: "Obvestila še niso pripravljena." } });
  ok(res, { key });
});
app.post("/api/push/subscribe", async (req, res) => {
  try { await push.subscribe(req.body && req.body.subscription, req.body && req.body.player); ok(res); } catch (e) { bad(res, e); }
});
app.post("/api/push/unsubscribe", async (req, res) => {
  try { await push.unsubscribe(req.body && req.body.endpoint); ok(res); } catch (e) { bad(res, e); }
});
app.post("/api/push/test", async (req, res) => {
  try { await push.sendTest(req.body && req.body.endpoint); ok(res); } catch (e) { bad(res, e); }
});
// budilka: kliče jo cron-job.org vsakih 10 minut (tudi zbudi strežnik, ki na brezplačnem Renderju zaspi)
let cronBusy = null;
const checkDue = () => (cronBusy = cronBusy || push.runDue(repo.load).finally(() => { cronBusy = null; }));
// preveri v ozadju (ob zagonu, vsako minuto in ob vsakem obisku strani); brez baze, če nič ni na vrsti
const pokeDue = () => { checkDue().catch(e => console.error("obvestila", e.message)); };
app.get("/api/push/status", async (req, res) => {
  try { ok(res, await push.status()); } catch (e) { bad(res, e); }
});
// budilka dobi samo kratek "ok" (cron-job.org zavrne daljše odgovore); delo teče v ozadju, podrobnosti gredo v dnevnik (Render → Logs)
app.all("/api/push/cron", (req, res) => {
  res.set("Cache-Control", "no-store").type("text/plain").send("ok");
  checkDue().then(r => { if (r && r.sent) console.log("cron", JSON.stringify(r).slice(0, 500)); })
    .catch(e => console.error("cron", e && e.message));
});

app.post("/api/:name", async (req, res) => {
  const name = req.params.name;
  if (name === "get_state") pokeDue();   // obisk zbudi strežnik → takoj pošlje, kar zamuja
  if (!engine.has(name)) return res.status(404).json({ error: { message: "Neznana zahteva." } });
  const params = req.body && typeof req.body === "object" ? req.body : {};
  if (params.p_password && tooMany(req.ip)) {
    return res.status(429).json({ error: { message: "Preveč napačnih gesel. Poskusi čez 10 minut." } });
  }
  try {
    const data = await run(name, params);
    if (params.p_password && name === "get_state" && data && !data.is_admin) noteFail(req.ip);
    res.json({ data });
  } catch (e) {
    if (e instanceof E.ApiError) {
      if (/geslo/.test(e.message)) noteFail(req.ip);
      return res.status(400).json({ error: { message: e.message } });
    }
    console.error(name, e);
    res.status(500).json({ error: { message: "Napaka na strežniku." } });
  }
});

mongoose.connect(MONGODB_URI, { dbName: process.env.MONGODB_DB || "sd_sveti_anton" })
  .then(async () => {
    await repo.ensureSeed(INITIAL_PLAYERS);
    const site = FRONTEND_URL.find(u => /^https:\/\//.test(u)) || "https://sd-sveti-anton-frontend.vercel.app";
    await push.init(process.env.VAPID_SUBJECT || site);
    setInterval(pokeDue, 60 * 1000);
    app.listen(PORT, () => { console.log("ŠD Sveti Anton backend teče na vratih " + PORT); pokeDue(); });
  })
  .catch(e => { console.error("Povezava z MongoDB ni uspela:", e.message); process.exit(1); });
