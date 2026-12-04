# Objava strani po korakih

Potrebuješ štiri brezplačne račune. Najlažje je, da se v Render in Vercel prijaviš kar z GitHub računom.

| Račun | Za kaj |
|---|---|
| GitHub (github.com) | tja naložiš kodo; Render in Vercel jo vzameta od tam |
| MongoDB Atlas (mongodb.com/atlas) | baza (igralci, termini, rezultati) |
| Render (render.com) | backend |
| Vercel (vercel.com) | spletna stran |

Vse skupaj traja približno 30 minut.

---

## 1. Koda na GitHub

1. Razpakiraj `sd-sveti-anton.zip`.
2. Na github.com se registriraj in desno zgoraj klikni **+ → New repository**.
   Ime: `sd-sveti-anton`, izberi **Private**, klikni **Create repository**.
3. Na strani novega repozitorija klikni povezavo **uploading an existing file**.
4. Odpri razpakirano mapo `sd-sveti-anton` in **vsebino** (mape `backend`, `frontend`, `tools` in datoteke `README.md`, `NAVODILA.md`, `.gitignore`) povleci v okno brskalnika. Klikni **Commit changes**.

> Mape `node_modules` in datoteke `.env` ne nalagaj na GitHub (v zipu ju ni).

## 2. Baza na MongoDB Atlas

1. Na mongodb.com/atlas se registriraj.
2. **Create cluster** → izberi **M0 (Free)**, ponudnik AWS, regija **Frankfurt (eu-central-1)** → **Create**.
3. Atlas te vpraša za uporabnika baze: vpiši uporabniško ime (npr. `anton`) in klikni **Autogenerate password**. **Geslo si shrani.** Klikni **Create Database User**.
4. Levo v meniju **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`) → **Confirm**.
   (Brezplačni Render nima stalnega IP naslova, zato je to potrebno. Bazo še vedno ščiti geslo.)
5. Levo **Database → Connect → Drivers**. Kopiraj povezavo, ki izgleda tako:
   `mongodb+srv://anton:<db_password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority`
   Namesto `<db_password>` vpiši geslo iz koraka 3. To je tvoj **MONGODB_URI**.

## 3. Backend na Render

1. Na render.com se prijavi z GitHub računom.
2. **New → Web Service** → izberi repozitorij `sd-sveti-anton` (če ga ne vidiš, klikni **Configure account** in Renderju dovoli dostop).
3. Izpolni:
   - **Name:** `sd-sveti-anton-api`
   - **Region:** Frankfurt
   - **Root Directory:** `backend`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Pod **Environment Variables** dodaj:
   - `MONGODB_URI` = povezava iz koraka 2.5
   - `ADMIN_PASSWORD` = administratorsko geslo, ki ga boš dal tistim, ki razporejajo ekipe
   - `FRONTEND_URL` = `*` (zaenkrat; v koraku 5 ga zamenjaš)
5. Klikni **Deploy Web Service**. Po nekaj minutah se pojavi **Live**.
6. Zgoraj je naslov, npr. `https://sd-sveti-anton-api.onrender.com`. Odpri ga: videti moraš `{"ok":true,"app":"ŠD Sveti Anton","db":true}`.

## 4. Spletna stran na Vercel

1. Če tvoj Render naslov ni točno `https://sd-sveti-anton-api.onrender.com`, na GitHubu odpri `frontend/config.js`, klikni svinčnik (✏️), vpiši svoj naslov in **Commit changes**.
2. Na vercel.com se prijavi z GitHub računom.
3. **Add New → Project** → pri `sd-sveti-anton` klikni **Import**.
4. **Root Directory:** klikni **Edit** in izberi `frontend`. **Framework Preset:** Other. Ostalo pusti prazno.
5. Klikni **Deploy**. Dobiš naslov, npr. `https://sd-sveti-anton.vercel.app`. To je stran, ki jo pošlješ igralcem.

## 5. Zakleni backend na svojo stran

V Renderju odpri `sd-sveti-anton-api` → **Environment** → `FRONTEND_URL` spremeni v naslov z Vercela (npr. `https://sd-sveti-anton.vercel.app`) → **Save Changes**.
Zdaj lahko backend kliče samo tvoja stran.

## 6. Preizkus

1. Odpri stran z Vercela. Videti moraš Nal Aplinc in Žiga Mravljak.
2. Desno zgoraj klikni **Administrator**, vpiši geslo in v zavihku Ekipe dodaj ostale igralce.

---

## Dobro je vedeti

- **Prvo odpiranje je počasno.** Brezplačni Render po 15 minutah mirovanja zaspi in se ob prvem obisku zbuja do 1 minute. Stran takrat napiše "Strežnik se zbuja". Če te to moti, na cron-job.org (brezplačno) nastavi, da vsakih 10 minut odpre tvoj Render naslov, pa bo vedno buden.
- **Posodobitve:** ko na GitHubu spremeniš datoteko, Render in Vercel sama objavita novo različico.
- **Pogled v bazo:** v Atlasu klikni **Browse Collections**. Tam so zbirke `igralci`, `termini`, `spremembe` in `stevci`.

## Zagon na svojem računalniku (neobvezno, Windows)

Potrebuješ Node.js 18 ali novejšega.

```
cd sd-sveti-anton\backend
npm install
copy .env.example .env
notepad .env          (vpiši MONGODB_URI in ADMIN_PASSWORD, shrani)
npm start
```

Backend teče na `http://localhost:3000`. Za stran v `frontend\config.js` začasno vpiši `http://localhost:3000`, nato v drugem oknu:

```
cd sd-sveti-anton
npx serve frontend -l 5000
```

in odpri `http://localhost:5000`.

## Obvestila na telefon

Aplikacija pošilja tri obvestila (čas v Sloveniji):

- **torek ob 18:00**: »Se še nisi vpisal za termin? Prijavi se zdaj😄 Petek, 5. 12. · termin telovadnica Radlje ob 19:00.«
- **četrtek ob 17:00**: enako, le da namesto datuma piše »Jutri«,
- **petek ob 18:00**: »Predlagaj ekipo za termin«. Klik odpre zavihek Ekipe pri Predlogih ekip.

Vsa obvestila dobijo vsi, ki imajo obvestila vklopljena (imena ni treba izbirati). Če termin odpade, se ne pošlje nič. Če bi želel, da opomnik v torek in četrtek dobijo samo tisti, ki se še niso vpisali, na Renderju dodaj spremenljivko `OPOMNIKI_SAMO_NEODLOCENI` = `1`.

Vsak igralec obvestila vklopi sam: zvonček desno zgoraj → izbere svoje ime → **Vklopi obvestila**. Na Androidu deluje v Chromu ali v nameščeni aplikaciji. Na iPhonu (iOS 16.4 ali novejši) deluje samo v aplikaciji, dodani na začetni zaslon.

Ključi za obvestila se ustvarijo sami ob prvem zagonu strežnika in so shranjeni v MongoDB (zbirka `nastavitve`), zato jih ni treba nastavljati.

### Budilka (enkrat nastaviš, potem dela sama)

Brezplačni Render po 15 minutah mirovanja zaspi in takrat ne more poslati obvestila. Zato ga budi brezplačna storitev cron-job.org:

1. Odpri https://cron-job.org in ustvari brezplačen račun (Sign up).
2. Klikni **Create cronjob**.
3. Title: `SD Sveti Anton obvestila`.
4. URL: `https://sd-sveti-anton-api-u7aa.onrender.com/api/push/cron`
5. Execution schedule: **Every 10 minutes**.
6. Klikni **Create**.

Budilka vsakih 10 minut vpraša strežnik, ali je kakšno obvestilo na vrsti. Vsako obvestilo gre ven samo enkrat, zato večkratni klici ne škodijo. Hkrati strežnik ostane buden, zato se tudi stran odpre hitreje.
