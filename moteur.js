/* Intrus : les règles. Fonctions pures, sans écran ni réseau : le même état et les mêmes votes donnent toujours le même résultat. */
const ROLES = {
  love: { nom: "Amoureux", txt: "Tu es lié à ton amoureux. Si l'un de vous est éliminé, l'autre part aussi." },
  venge: { nom: "La Vengeresse", txt: "Si tu es éliminée, tu emportes quelqu'un avec toi." },
  ghost: { nom: "Le Fantôme", txt: "Une fois éliminé, tu continues à voter." },
  just: { nom: "La Déesse de la justice", txt: "En cas d'égalité des votes, c'est toi qui tranches, même éliminée." }
};
const MALUS = 2; /* points perdus par un civil quand son vote fait éliminer un autre civil */
const MIN = 3, MAX = 12, LOVE_MIN = 5;
const autoIntrus = () => 1; /* un seul intrus, sauf si l'hôte en ajoute */
const maxIntrus = n => Math.max(1, Math.ceil(n / 2) - 1);
function melange(a, r = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* players : {uid:{name,av}} ; set : {intrus:0=auto, themes:[], roles:{love,venge,ghost,just}, ecrit, sait} */
function distribuer(players, set, prev, themes, r = Math.random) {
  const ids = melange(Object.keys(players), r), n = ids.length;
  const ths = (set.themes || []).filter(t => themes[t]); const cles = ths.length ? ths : Object.keys(themes);
  let used = (prev && prev.used) || [], dispo = [];
  const lister = () => { dispo = []; for (const t of cles) themes[t].paires.forEach((p, i) => { if (!used.includes(t + i)) dispo.push([t, i]); }); };
  lister(); if (!dispo.length) { used = []; lister(); }
  const [t, i] = dispo[Math.floor(r() * dispo.length)], p = melange(themes[t].paires[i], r);
  const nb = Math.min(set.intrus || autoIntrus(n), maxIntrus(n)), intrus = new Set(melange(ids, r).slice(0, nb));
  const P = {}; ids.forEach(u => { P[u] = { name: players[u].name, av: players[u].av || 0, camp: intrus.has(u) ? "i" : "c", role: null, alive: true }; });
  let libres = melange(ids, r);
  for (const k of melange(Object.keys(ROLES).filter(k => set.roles && set.roles[k]), r)) {
    const c = k === "love" ? 2 : 1; if (k === "love" && n < LOVE_MIN) continue; if (libres.length < c) continue;
    libres.splice(0, c).forEach(u => { P[u].role = k; });
  }
  const scores = {}; ids.forEach(u => { scores[u] = ((prev && prev.scores) || {})[u] || 0; });
  return { id: Math.floor(r() * 1e9).toString(36), seq: 0, phase: "reveal", turn: 1, order: ids, P, mots: { c: p[0], i: p[1] }, theme: t,
    ecrit: !!set.ecrit, sait: !!set.sait, tied: [], revote: false, votes: {}, deaths: [], hist: [], win: null, scores, used: used.concat(t + i) };
}
const cle = g => g.id + "-" + g.seq;
const vivants = g => g.order.filter(u => g.P[u].alive);
const partenaire = (g, u) => g.P[u].role === "love" ? g.order.find(x => x !== u && g.P[x].role === "love") : null;
const deesse = (g, pl) => g.order.find(u => g.P[u].role === "just" && pl[u]);
/* qui doit agir pour que la phase avance */
function attendus(g, pl) {
  const v = vivants(g).filter(u => pl[u]);
  if (g.phase === "vote") return g.order.filter(u => pl[u] && (g.P[u].alive || g.P[u].role === "ghost"));
  if (g.phase === "just") return [deesse(g, pl)].filter(Boolean);
  if (g.phase === "avenge") return [g.avenger].filter(u => pl[u]);
  if (g.phase === "end") return [];
  return v;
}
function cibles(g, u) {
  if (g.phase === "just") return g.tied.filter(x => g.P[x].alive);
  let l = vivants(g).filter(x => x !== u); if (g.phase === "vote" && g.tied.length) l = l.filter(x => g.tied.includes(x));
  return l;
}
/* il ne reste personne à désigner pour ce joueur (ex : revote) : il ne bloque pas */
const valide = (g, u, st) => { const t = st[u] && st[u].t; return t && cibles(g, u).includes(t) ? t : null; };
const pret = (g, u, st) => !!(st[u] && st[u].r);
/* tour écrit : le prochain qui doit donner son indice */
const parleur = (g, pl, st) => g.ecrit ? vivants(g).find(u => pl[u] && !(st[u] && st[u].c)) || null : null;

/* Fait avancer la partie d'un cran si tout le monde a agi. Rend le nouvel état, ou null s'il faut attendre. */
function avancer(g0, pl, st, force) {
  if (!g0 || g0.phase === "end") return null;
  st = st || {}; const g = JSON.parse(JSON.stringify(g0));
  const phase = (p, o) => { g.seq++; g.phase = p; Object.assign(g, o || {}); return g; };
  const tuer = (u, cause) => { if (!g.P[u].alive) return; g.P[u].alive = false; g.deaths.push({ u, cause }); const a = partenaire(g, u); if (a && cause !== "parti") tuer(a, "love"); };
  /* le vote a fait tomber un civil : on note l'erreur des civils qui l'ont désigné (jamais celle de l'intrus). Rien n'est montré avant la fin. */
  const punir = t => { if (g.P[t].camp !== "c") return; g.fautes = g.fautes || {}; g.order.forEach(u => { if (g.votes[u] === t && g.P[u].camp === "c") g.fautes[u] = (g.fautes[u] || 0) + 1; }); };
  const reste = c => vivants(g).filter(u => g.P[u].camp === c).length;
  const gagnant = () => !vivants(g).length ? "n" : !reste("i") ? "c" : reste("c") <= 1 ? "i" : null;
  const bilan = () => phase("result", { tied: [], revote: false, win: gagnant() });
  const apres = () => { const v = g.deaths.find(d => g.P[d.u].role === "venge" && pl[d.u]); if (v && reste("i") && vivants(g).length) return phase("avenge", { avenger: v.u }); return bilan(); };
  const fin = () => { g.detail = {}; for (const u of g.order) { const v = g.P[u].camp !== g.win ? 0 : g.win === "c" ? 2 : 5, f = (g.fautes || {})[u] || 0; g.detail[u] = { v, f }; g.scores[u] = (g.scores[u] || 0) + v - f * MALUS; } return phase("end"); };

  /* joueurs partis ou retirés */
  const partis = vivants(g).filter(u => !pl[u]);
  if (partis.length) {
    partis.forEach(u => tuer(u, "parti"));
    const w = gagnant(); if (w && g.phase !== "result") { g.win = w; return bilan(); }
    if (g.phase === "result") g.win = w; if (g.phase === "avenge" && !pl[g.avenger]) return bilan();
    g.tied = g.tied.filter(u => g.P[u].alive); return g;
  }
  const att = attendus(g, pl);
  if (g.phase === "reveal") return force || att.every(u => pret(g, u, st)) ? phase("talk") : null;
  if (g.phase === "talk") {
    if (!force && (parleur(g, pl, st) || !att.every(u => pret(g, u, st)))) return null;
    if (g.ecrit) { const c = {}; vivants(g).forEach(u => { if (st[u] && st[u].c) c[u] = String(st[u].c).slice(0, 40); }); g.hist.push({ turn: g.turn, c }); }
    return phase("vote", { tied: [], revote: false, votes: {}, deaths: [] });
  }
  if (g.phase === "vote") {
    if (!force && !att.every(u => valide(g, u, st) || !cibles(g, u).length)) return null;
    const votes = {}, n = {}; att.forEach(u => { const t = valide(g, u, st); if (t) { votes[u] = t; n[t] = (n[t] || 0) + 1; } });
    g.votes = votes; const max = Math.max(0, ...Object.values(n)), top = g.order.filter(u => n[u] === max && max > 0);
    if (!top.length) return bilan();
    if (top.length === 1) { punir(top[0]); tuer(top[0], "vote"); return apres(); }
    if (deesse(g, pl)) return phase("just", { tied: top });
    if (!g.revote) return phase("vote", { tied: top, revote: true });
    return bilan();
  }
  if (g.phase === "just") {
    const d = deesse(g, pl), t = d && valide(g, d, st); if (t) { punir(t); tuer(t, "just"); return apres(); }
    return force || !d || !g.tied.length ? bilan() : null;
  }
  if (g.phase === "avenge") { const t = valide(g, g.avenger, st); if (t) { tuer(t, "venge"); return bilan(); } return force || !pl[g.avenger] ? bilan() : null; }
  if (g.phase === "result") {
    if (!force && !att.every(u => pret(g, u, st))) return null;
    if (g.win) return fin();
    g.order.push(g.order.shift()); while (!g.P[g.order[0]].alive) g.order.push(g.order.shift());
    return phase("talk", { turn: g.turn + 1, deaths: [], votes: {} });
  }
  return null;
}
if (typeof module !== "undefined") module.exports = { ROLES, MALUS, MIN, MAX, LOVE_MIN, autoIntrus, maxIntrus, distribuer, avancer, attendus, cibles, parleur, partenaire, vivants, cle, deesse };
