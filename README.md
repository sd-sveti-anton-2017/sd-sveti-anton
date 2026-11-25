# ŠD Sveti Anton – prijave na termin

Spletna stran za termin **vsak petek ob 19:00** v **Športni hali Radlje ob Dravi**. Prijave se zaprejo **ob 18:00**.

Projekt je razdeljen na dva dela, ki se objavita ločeno:

| Mapa | Kaj je | Kje teče |
|---|---|---|
| `backend/` | strežnik Node.js + Express + MongoDB (mongoose) | **Render.com** |
| `frontend/` | spletna stran (HTML, brez gradnje) | **Vercel** |
| `tools/` | predogled z izmišljenimi podatki (`node tools/build-demo.cjs` → `dist/demo.html`) | samo za ogled |

Navodila za objavo po korakih so v **[NAVODILA.md](NAVODILA.md)**.

## Backend

```
backend/
  server.js            Express: POST /api/<ime>, GET / (preverjanje)
  src/models/          mongoose modeli
    Igralec.js         id, ime, vratar, aktiven
    Termin.js          datum, vrsta, prijave, gostje, ekipe, rezultat, prisotni …
    Sprememba.js       dnevnik za zavihek Spremembe
    Stevec.js          števec za nove številke igralcev/gostov
  src/engine.cjs       vsa pravila (rok, prijave, ekipe, rezultati, lestvica)
  src/mapping.js       pretvorba med modeli in pravili
  src/repo.js          branje in shranjevanje v MongoDB
```

Spremenljivke okolja (glej `backend/.env.example`): `MONGODB_URI`, `ADMIN_PASSWORD`, `FRONTEND_URL`, po želji `MONGODB_DB`.
Ob prvem zagonu se v prazno bazo dodata **Nal Aplinc** in **Žiga Mravljak (vratar)**.

Zahteve, ki jih kliče stran (vse `POST /api/<ime>` z JSON telesom):
`get_state`, `get_history`, `get_stats`, `get_trend`, `get_log`, `set_attendance`, `add_guest`, `remove_guest`,
`admin_set_kind`, `admin_set_cancelled`, `admin_set_teams`, `admin_set_published`, `admin_clear_teams`,
`admin_add_player`, `admin_set_player_active`, `admin_set_player_gk`, `admin_get_session`,
`admin_set_result`, `admin_set_friendly_result`, `admin_set_noresult`, `admin_clear_noresult`.

Preizkusi: `cd backend && npm test`.

## Frontend

Ena datoteka `frontend/index.html` + `logo.png`. Naslov backenda je v **`frontend/config.js`**.

## Sprememba termina
Dan, ura, dvorana in rok so na vrhu `backend/src/engine.cjs` (`CONFIG`). Besedilo v glavi strani je v `frontend/index.html`.
