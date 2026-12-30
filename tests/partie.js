/* Parties complètes avec plusieurs navigateurs et une fausse base Firebase locale. node tests/partie.js */
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const { chromium } = require(process.env.PW || "playwright"), ROOT = path.join(__dirname, ".."), OUT = process.env.SHOTS;
let D = {}, nu = 0; const subs = [];
const get = p => p.reduce((o, k) => o == null ? null : o[k], D) ?? null;
const clean = v => { if (v && typeof v === "object") { if (v[".sv"]) return Date.now() + Math.random(); const o = {}; for (const k in v) { const c = clean(v[k]); if (c != null) o[k] = c; } return Object.keys(o).length ? o : null; } return v; };
function put(p, v) { v = clean(v); const l = p.at(-1); let o = D; for (const k of p.slice(0, -1)) o = o[k] && typeof o[k] === "object" ? o[k] : (o[k] = {}); if (v == null) delete o[l]; else o[l] = v; return v; }
const note = p => { for (const s of subs) if (s.p.every((k, i) => p[i] === k)) s.w("put", { path: "/" + p.slice(s.p.length).join("/"), data: get(p) }); };
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"); let b = ""; q.on("data", d => b += d).on("end", () => {
  if (u.pathname.includes("accounts:signUp")) { const id = "user" + (++nu); return r.end(JSON.stringify({ idToken: id, refreshToken: id, localId: id, expiresIn: "3600" })); }
  if (u.pathname.startsWith("/db/")) { const p = u.pathname.slice(4).replace(/\.json$/, "").split("/").map(decodeURIComponent);
    if ((q.headers.accept || "").includes("event-stream")) { r.writeHead(200, { "Content-Type": "text/event-stream" }); const s = { p, w: (e, d) => r.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`) }; s.w("put", { path: "/", data: get(p) }); subs.push(s); r.on("close", () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); }); return; }
    if (q.method === "PUT") { put(p, JSON.parse(b)); note(p); } if (q.method === "DELETE") { put(p, null); note(p); }
    if (q.method === "PATCH") { const j = JSON.parse(b); for (const k in j) put([...p, k], j[k]); for (const s of subs) if (s.p.join() === p.join()) s.w("patch", { path: "/", data: Object.fromEntries(Object.keys(j).map(k => [k, get([...p, k])])) }); }
    return r.end(JSON.stringify(get(p))); }
  const f = path.join(ROOT, u.pathname === "/" ? "index.html" : u.pathname); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" }[path.extname(f)] || "text/plain" }); r.end(fs.readFileSync(f)); }); });
(async () => {
  await new Promise(k => srv.listen(8123, k)); const B = "http://localhost:8123", br = await chromium.launch(), errs = [];
  const shot = async (p, n) => { if (OUT) { await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${n}.png` }); } };
  if (OUT && fs.existsSync(ROOT + "/icone.html")) { const p = await br.newPage({ viewport: { width: 512, height: 512 } }); await p.goto(B + "/icone.html"); await p.screenshot({ path: OUT + "/icone.png" }); await p.close(); }
  const N = ["Salim", "Lina", "Karim", "Inès", "Yanis", "Marie-Christine"], P = [];
  const ouvrir = async (nom, url) => { const c = await br.newContext({ viewport: { width: 375, height: 700 }, deviceScaleFactor: 2, reducedMotion: "reduce" }); await c.route(/fonts\./, x => x.abort());
    await c.addInitScript(() => { if (!localStorage["intrus.fbtest"]) localStorage["intrus.fbtest"] = JSON.stringify({ apiKey: "x", databaseURL: "http://localhost:8123/db", authURL: "http://localhost:8123", tokenURL: "http://localhost:8123" }); });
    const p = await c.newPage(); p.on("pageerror", e => /localStorage/.test(e.message) || errs.push(nom + " " + e.message)); p.on("console", m => { if (m.type() === "error" && !/ERR_FAILED|404/.test(m.text())) errs.push(nom + " " + m.text()); }); await p.goto(url); await p.fill("#nom", nom); return p; };
  const h = await ouvrir(N[0], B); await shot(h, "1-accueil"); await h.click("#new"); await h.waitForSelector(".codeg"); P.push(h);
  const code = (await h.textContent(".codeg")).trim(); assert(await h.isDisabled("#go"));
  for (const n of N.slice(1)) { const p = await ouvrir(n, n === "Lina" ? B : B + "/?c=" + code); if (n === "Lina") await p.fill("#code", code.toLowerCase()); await p.click("#join"); await p.waitForSelector(".codeg"); P.push(p); }
  const dup = await ouvrir("salim", B + "/?c=" + code); await dup.click("#join"); await dup.waitForFunction(() => document.querySelector("#err").textContent.includes("déjà pris")); await dup.context().close();
  await h.waitForFunction(() => document.querySelectorAll(".liste li").length === 6); if (OUT) await h.screenshot({ path: OUT + "/2-salon.png", fullPage: true });
  await h.click('[data-i="2"]'); await h.waitForSelector('[data-i="2"][aria-pressed=true]'); await P[1].waitForFunction(() => document.body.innerText.includes("Il y aura 2 intrus")); await shot(h, "2-choix");
  const G = () => JSON.parse(D.rooms[code].g), vu = {};
  const attendre = async (fn, t = 9000) => { const f = Date.now() + t; while (!fn()) { if (Date.now() > f) throw new Error("délai dépassé en phase " + (D.rooms[code].g ? G().phase : "salon") + " " + fn); await new Promise(k => setTimeout(k, 25)); } };
  for (let partie = 0; partie < +(process.env.N || 8); partie++) {
    if (partie === 0) await h.click("#go");
    else if (partie === 1) { await h.click("#sal"); await h.click("[data-s=ecrit]"); await h.click("[data-s=sait]"); await h.click("[data-s=just]"); await h.click("#go"); }
    else { await h.click("#re"); }
    await attendre(() => D.rooms[code].g && G().phase === "reveal");
    assert.equal(Object.values(G().P).filter(p => p.camp === "i").length, 2); const ids = {}; for (const p of P) ids[await p.evaluate(() => uid)] = p; const U = Object.keys(ids);
    for (const u of U) { const p = ids[u], g = G(), m = p.locator("#gros"); await m.waitFor(); assert(!(await m.textContent()).includes(g.mots[g.P[u].camp])); const b = await m.boundingBox(); await p.mouse.move(b.x + 50, b.y + 50); await p.mouse.down();
      const t = await m.textContent(); assert(t.includes(g.mots[g.P[u].camp]), t); if (g.P[u].role && !vu["r" + g.P[u].role]) { vu["r" + g.P[u].role] = 1; await shot(p, "3-mot-" + g.P[u].role); } await p.mouse.up(); await p.waitForTimeout(partie ? 0 : 50); await p.click("#lu", { timeout: 4000 }); }
    let s = 0;
    for (;;) {
      assert(s++ < 60); await attendre(() => G().phase !== "reveal"); const g = G(), key = g.id + "-" + g.seq, chg = () => G().id + "-" + G().seq !== key; if (g.phase === "end") break;
      for (const u of U) await ids[u].waitForFunction(k => S.ph === k, key);
      const cap = g.phase + (g.phase === "talk" && g.ecrit ? "-ecrit" : "") + (g.revote ? "-revote" : "");
      const acteurs = g.phase === "vote" ? g.order.filter(u => g.P[u].alive || g.P[u].role === "ghost") : g.phase === "just" ? g.order.filter(u => g.P[u].role === "just") : g.phase === "avenge" ? [g.avenger] : g.order.filter(u => g.P[u].alive);
      if (!vu[cap]) { vu[cap] = 1; await shot(ids[acteurs[0]], "4-" + cap); }
      if (g.phase === "talk") { if (g.ecrit) for (const u of acteurs) { await ids[u].fill("#ind", "indice " + s); await ids[u].click("#fi .btn"); await ids[u].waitForSelector("#fi", { state: "detached" }); } for (const u of acteurs) await ids[u].click("#pret"); }
      else if (g.phase === "result") { assert(!/pioche|points|mauvais vote/i.test(await h.textContent("#app")), "indice de points pendant la partie"); await h.click("#force"); }
      else for (const u of acteurs) { const c = ids[u].locator("[data-c]"), n = await c.count(); assert(n > 0 || g.revote); if (!n) continue; await c.nth(Math.floor(Math.random() * n)).click(); if (!vu[cap + "s"]) { vu[cap + "s"] = 1; await shot(ids[u], "5-" + cap); } await ids[u].click("#vote"); }
      await attendre(chg);
    }
    for (const u of U) await ids[u].waitForSelector(".deuxmots"); { const g = G(); for (const u of U) { const d = g.detail[u]; assert(g.P[u].camp === "c" || d.f === 0); } if (Object.values(g.detail).some(d => d.f && d.v) && !vu.calcul) { vu.calcul = 1; if (OUT) await h.screenshot({ path: OUT + "/6-fin.png", fullPage: true }); } }
    for (const p of P) assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "déborde");
  }
  /* l'hôte ferme son téléphone en plein jeu : un autre prend le relais ; puis rechargement */
  await h.click("#re"); await attendre(() => G().phase === "reveal"); await h.click("#gros"); await h.click("#lu"); await h.waitForTimeout(150); await h.goto("about:blank");
  for (const p of P.slice(1)) { await p.click("#gros"); await p.click("#lu"); } await attendre(() => G().phase === "talk", 20000);
  await h.goto(B); await h.waitForFunction(() => S.g && S.g.phase === "talk"); console.log("relais et retour OK");
  await P[1].click("#menu"); await P[1].click("[data-a=q]"); await P[1].waitForSelector("#new"); await attendre(() => !G().P[Object.keys(G().P).find(u => G().P[u].name === "Lina")].alive); console.log("départ d'un joueur OK");
  console.log("écrans vus :", Object.keys(vu).filter(k => !/^r|s$/.test(k)).join(", ")); console.log("erreurs :", errs); assert(!errs.length); await br.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
