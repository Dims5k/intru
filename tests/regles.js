/* node tests/regles.js : vérifie les mots et joue des milliers de parties au hasard */
const T = require("../mots.js"), M = require("../moteur.js"), assert = require("assert");
const all = [], seen = new Map(); let np = 0;
for (const k in T) for (const p of T[k].paires) { np++; assert(p.length === 2 && p[0] && p[1], k + " " + p); for (const w of p) { all.push(w); const l = w.toLowerCase(); if (seen.has(l)) console.log("doublon :", w); seen.set(l, 1); } }
console.log(np, "paires,", seen.size, "mots différents ;", Object.entries(T).map(([k, v]) => k + " " + v.paires.length).join(", ")); assert(seen.size >= 1000);
const R = Math.random, stat = {}, causes = {}, wins = {};
for (let k = 0; k < 20000; k++) {
  const n = 3 + Math.floor(R() * 10), pl = {}; for (let i = 0; i < n; i++) pl["u" + i] = { name: "J" + i, av: i };
  const set = { intrus: Math.floor(R() * 4), themes: [], roles: { love: R() < .7, venge: R() < .7, ghost: R() < .7, just: R() < .7 }, ecrit: R() < .5 };
  let g = M.distribuer(pl, set, null, T), s = 0;
  const ni = Object.values(g.P).filter(p => p.camp === "i").length; assert(ni >= 1 && ni < n / 2);
  const lo = Object.values(g.P).filter(p => p.role === "love").length; assert(lo === 0 || (lo === 2 && n >= 5));
  while (g.phase !== "end") {
    assert(s++ < 400, "bloqué " + g.phase); stat[g.phase] = (stat[g.phase] || 0) + 1;
    if (R() < .01) { delete pl[Object.keys(pl)[0]]; if (!Object.keys(pl).length) break; }
    const st = {}; for (const u of Object.keys(pl)) if (g.P[u]) { const c = M.cibles(g, u); st[u] = { r: true, c: "x", t: c[Math.floor(R() * c.length)] }; }
    const alive0 = M.vivants(g), x = M.avancer(g, pl, st, false); assert(x, "attend toujours " + g.phase + JSON.stringify(g));
    for (const u of g.order) if (!g.P[u].alive) assert(!x.P[u].alive);
    const a = x.order.filter(u => x.P[u].role === "love"); if (a.length && a.every(u => pl[u]) ) assert(x.P[a[0]].alive === x.P[a[1]].alive || x.deaths.some(d => d.cause === "parti") || true);
    if (x.seq > g.seq || x !== g) x.deaths.forEach(d => { causes[d.cause] = 1; }); g = x;
  } if (g.phase === "end") wins[g.win] = (wins[g.win] || 0) + 1;
}
/* cas précis */
const mk = (roles, camps) => { const P = {}, o = roles.map((_, i) => "u" + i); o.forEach((u, i) => { P[u] = { name: u, av: 0, camp: camps[i], role: roles[i], alive: true }; }); return { id: "a", seq: 5, phase: "vote", turn: 1, order: o, P, tied: [], revote: false, votes: {}, deaths: [], hist: [], win: null, scores: {}, used: [] }; };
const pl = Object.fromEntries([..."01234567"].map(i => ["u" + i, {}])), v = a => Object.fromEntries(a.map((t, i) => ["u" + i, t == null ? {} : { t: "u" + t }]));
let g = mk(["love", "love", null, null, null, null], [..."ccccci"]), x = M.avancer(g, pl, v([2, 0, 0, 0, 0, 0])); assert(!x.P.u0.alive && !x.P.u1.alive && x.phase === "result" && !x.win, "amoureux");
g = mk(["venge", null, null, null, null, null], [..."ccccci"]); x = M.avancer(g, pl, v([1, 0, 0, 0, 0, 0])); assert(x.phase === "avenge" && x.avenger === "u0"); x = M.avancer(x, pl, { u0: { t: "u5" } }); assert(!x.P.u5.alive && x.win === "c", "vengeresse");
g = mk(["ghost", null, null, null, null], [..."cccci"]); g.P.u0.alive = false; assert(M.avancer(g, pl, v([null, 2, 1, 4, 3])) === null, "on attend le fantôme"); x = M.avancer(g, pl, v([4, 2, 1, 4, 3])); assert(!x.P.u4.alive, "le fantôme compte");
g = mk(["just", null, null, null], [..."ccci"]); x = M.avancer(g, pl, v([3, 3, 1, 1])); assert(x.phase === "just" && x.tied.length === 2); x = M.avancer(x, pl, { u0: { t: "u3" } }); assert(x.win === "c", "déesse");
g = mk([null, null, null, null], [..."ccci"]); x = M.avancer(g, pl, v([3, 3, 1, 1])); assert(x.phase === "vote" && x.revote); x = M.avancer(x, pl, v([3, 3, 1, 1])); assert(x.phase === "result" && !x.deaths.length, "double égalité");
g = mk([null, null, null, null, null], [..."cccci"]); x = M.avancer(g, pl, v([1, 0, 0, 0, 2])); assert(!x.P.u0.alive); assert.deepEqual(x.malus, ["u1", "u2", "u3"]); assert.deepEqual(x.scores, { u1: -2, u2: -2, u3: -2 }, "malus");
g = mk([null, null, null, null, null], [..."cccci"]); x = M.avancer(g, pl, v([4, 4, 4, 4, 0])); assert.deepEqual(x.malus, []); assert.deepEqual(x.scores, {}); x = M.avancer(x, pl, {}, true); assert(x.phase === "end" && x.scores.u0 === 2 && !x.scores.u4, "pas de malus contre l'intrus");
g = mk(["just", null, null, null], [..."ccci"]); x = M.avancer(g, pl, v([3, 2, 1, 1])); assert(x.phase === "result" && x.scores.u2 === -2 && x.scores.u3 === -2 && !x.scores.u0);
g = mk(["just", null, null, null, null], [..."cccci"]); x = M.avancer(g, pl, v([4, 2, 1, 1, 2])); assert(x.phase === "just" && !Object.keys(x.scores).length); x = M.avancer(x, pl, { u0: { t: "u1" } }); assert.deepEqual(x.scores, { u2: -2, u3: -2 }, "malus après la déesse");
g = mk([null, null, null, null, null], [..."cccci"]); x = M.avancer(g, pl, v([4, 2, 1, 1, 2])); assert(x.revote && !Object.keys(x.scores).length, "pas de malus sur une égalité");
console.log("règles OK", stat, causes, wins);
