// Pretvorba med MongoDB modeli (slovenska polja) in obliko, ki jo uporablja engine.cjs.
const n = v => (v === undefined ? null : v);

export function igralecToEngine(d) {
  return { id: d.id, name: d.ime, gk: !!d.vratar, active: d.aktiven !== false };
}
export function igralecFromEngine(p) {
  return { id: p.id, ime: p.name, vratar: !!p.gk, aktiven: !!p.active };
}

export function terminToEngine(d) {
  const att = {};
  const pr = d.prijave instanceof Map ? Object.fromEntries(d.prijave) : (d.prijave || {});
  Object.keys(pr).forEach(k => { att[k] = pr[k]; });
  return {
    date: d.datum, kind: d.vrsta === "prijateljska" ? "friendly" : "normal",
    opponent: d.nasprotnik || "", allowed: [...(d.dovoljeni || [])],
    cancelled: !!d.odpade, cancel_reason: d.razlogOdpovedi || "",
    att, guests: (d.gostje || []).map(g => ({ id: g.id, name: g.ime, gk: !!g.vratar })),
    teams: { crni: [...(d.ekipaCrni || [])], beli: [...(d.ekipaBeli || [])] },
    published: !!d.ekipeObjavljene,
    closed: !!d.zakljucen, closed_at: d.zakljucenOb ? new Date(d.zakljucenOb).toISOString() : null,
    goals_crni: n(d.goliCrni), goals_beli: n(d.goliBeli), goals_us: n(d.goliMi), goals_them: n(d.goliOni),
    no_result: !!d.brezRezultata, reason: d.razlog || "", present: [...(d.prisotni || [])],
    proposals: (d.predlogi || []).map(x => ({ id: x.id, author: x.avtor || "", device: x.naprava || "", crni: [...(x.crni || [])], beli: [...(x.beli || [])],
      created_at: x.cas ? new Date(x.cas).toISOString() : null, status: x.status || "pending" }))
  };
}
export function terminFromEngine(s) {
  return {
    datum: s.date, vrsta: s.kind === "friendly" ? "prijateljska" : "navaden",
    nasprotnik: s.opponent || "", dovoljeni: s.allowed || [],
    odpade: !!s.cancelled, razlogOdpovedi: s.cancel_reason || "",
    prijave: Object.fromEntries(Object.entries(s.att || {}).map(([k, v]) => [String(k), v])),
    gostje: (s.guests || []).map(g => ({ id: g.id, ime: g.name, vratar: !!g.gk })),
    ekipaCrni: s.teams.crni, ekipaBeli: s.teams.beli, ekipeObjavljene: !!s.published,
    zakljucen: !!s.closed, zakljucenOb: s.closed_at ? new Date(s.closed_at) : null,
    goliCrni: n(s.goals_crni), goliBeli: n(s.goals_beli), goliMi: n(s.goals_us), goliOni: n(s.goals_them),
    brezRezultata: !!s.no_result, razlog: s.reason || "", prisotni: s.present || [],
    predlogi: (s.proposals || []).map(x => ({ id: x.id, avtor: x.author || "", naprava: x.device || "", crni: x.crni, beli: x.beli,
      cas: x.created_at ? new Date(x.created_at) : null, status: x.status }))
  };
}

export function spremembaToEngine(d) {
  return {
    changed_at: new Date(d.cas).toISOString(), kind: d.vrsta, name: n(d.ime), status: n(d.status),
    by_admin: !!d.admin, session_date: n(d.datumTermina), detail: d.opis || ""
  };
}
export function spremembaFromEngine(l) {
  return {
    cas: new Date(l.changed_at), vrsta: l.kind, ime: n(l.name), status: l.status === undefined ? null : l.status,
    admin: !!l.by_admin, datumTermina: n(l.session_date), opis: l.detail || ""
  };
}
