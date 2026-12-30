/* Intrus : écrans et jeu en ligne. Chaque téléphone écrit ses choix ; celui de l'hôte fait avancer la partie
   (et s'il se met en veille, un autre téléphone prend le relais au bout de quelques secondes). */
const $ = (s, r = document) => r.querySelector(s), app = $("#app"), barre = $("#barre"), dlg = $("#dlg");
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem("intrus." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem("intrus." + k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem("intrus." + k); } catch (e) {} } };
let tt; const toast = m => { const e = $("#toast"); e.textContent = m; e.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("on"), 2600); };
const COUL = ["#FFD23F", "#8FD3FF", "#FFA9C6", "#B9E769", "#C9B6FF", "#FFB26B", "#7FE0C3", "#F2A6F0", "#E6E07A", "#A9C1FF", "#FF9E8C", "#D3D9D5"];
const av = p => `<span class="av" style="background:${COUL[(p.av || 0) % 12]}" aria-hidden="true">${esc((p.name || "?").trim()[0].toUpperCase())}</span>`;

/* ---------- Firebase, sans librairie ---------- */
const FB = Object.assign({ authURL: "https://identitytoolkit.googleapis.com", tokenURL: "https://securetoken.googleapis.com" }, FIREBASE);
if (location.hostname === "localhost") Object.assign(FB, store.get("fbtest", {}));
let uid = null, authP = null, jeton = store.get("auth", null);
async function auth() { if (jeton && jeton.exp > Date.now() + 120000) { uid = jeton.uid; return jeton.id; } if (!authP) authP = connecter().finally(() => { authP = null; }); return authP; }
async function connecter() {
  let j = null;
  if (jeton && jeton.ref) { const r = await fetch(`${FB.tokenURL}/v1/token?key=${FB.apiKey}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(jeton.ref) }); if (r.ok) { const k = await r.json(); j = { id: k.id_token, ref: k.refresh_token, uid: k.user_id, exp: Date.now() + k.expires_in * 1000 }; } }
  if (!j) { const r = await fetch(`${FB.authURL}/v1/accounts:signUp?key=${FB.apiKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"returnSecureToken":true}' }); if (!r.ok) throw new Error("auth " + r.status); const k = await r.json(); j = { id: k.idToken, ref: k.refreshToken, uid: k.localId, exp: Date.now() + k.expiresIn * 1000 }; }
  jeton = j; store.set("auth", j); uid = j.uid; return j.id;
}
const base = () => FB.databaseURL.replace(/\/$/, "");
async function db(method, path, body) { const t = await auth(), r = await fetch(`${base()}/rooms/${path}.json?auth=${encodeURIComponent(t)}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }); if (!r.ok) throw new Error("db " + r.status); return r.json(); }
let flux = null;
function ecouter(code) {
  fermer(); const h = flux = { ok: true, es: null, last: Date.now() };
  const ouvrir = async () => {
    if (!h.ok) return; let t; try { t = await auth(); } catch (e) { setTimeout(ouvrir, 3000); return; } if (!h.ok) return;
    const es = h.es = new EventSource(`${base()}/rooms/${code}.json?auth=${encodeURIComponent(t)}`);
    for (const k of ["put", "patch"]) es.addEventListener(k, e => { if (h.ok) { h.last = Date.now(); const d = JSON.parse(e.data); if (d) recu(k, d.path, d.data); } });
    es.addEventListener("keep-alive", () => { h.last = Date.now(); });
    es.addEventListener("auth_revoked", () => { es.close(); if (jeton) jeton.exp = 0; ouvrir(); });
    es.addEventListener("cancel", () => { es.close(); setTimeout(ouvrir, 2500); });
    es.onerror = () => { if (es.readyState === 2) setTimeout(ouvrir, 2500); };
  }; ouvrir();
}
function fermer() { if (flux) { flux.ok = false; if (flux.es) flux.es.close(); flux = null; } }
/* retour sur l'appli après une mise en veille : on rouvre le flux, qui renvoie tout l'état */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.code) { ecouter(S.code); veille(); } });
setInterval(() => { if (flux && Date.now() - flux.last > 75000 && document.visibilityState === "visible") ecouter(S.code); }, 15000);
let wl = null; async function veille() { try { if ("wakeLock" in navigator && (!wl || wl.released)) wl = await navigator.wakeLock.request("screen"); } catch (e) {} }

/* ---------- état de la salle ---------- */
const S = { code: null, room: null, g: null, sel: null, ph: "" };
const REGL0 = { intrus: 0, themes: [], roles: { love: true, venge: true, ghost: true, just: true }, ecrit: false, sait: false };
const lire = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const pl = () => (S.room && S.room.players) || {};
const hote = () => S.room && S.room.meta && S.room.meta.host === uid;
const regl = () => ({ ...REGL0, ...(lire(S.room && S.room.set) || {}) });
const votes = () => (S.g && S.room.v && S.room.v[cle(S.g)]) || {};
const force = () => !!(S.g && S.room.f && S.room.f[cle(S.g)]);
function poser(o, path, data) { const p = path.split("/").filter(Boolean); if (!p.length) return data; o = o && typeof o === "object" ? o : {}; let x = o; for (const k of p.slice(0, -1)) { if (!x[k] || typeof x[k] !== "object") x[k] = {}; x = x[k]; } const l = p[p.length - 1]; if (data == null) delete x[l]; else x[l] = data; return o; }
function recu(k, path, data) {
  if (k === "patch") for (const c in data || {}) S.room = poser(S.room, path + "/" + c, data[c]); else S.room = poser(S.room, path, data);
  if (!S.room || !S.room.meta) return sortie("La partie est terminée.");
  if (!pl()[uid]) return sortie("Tu n'es plus dans la partie.");
  S.g = lire(S.room.g); const ph = S.g ? cle(S.g) : "lobby";
  if (ph !== S.ph) { if (S.ph && navigator.vibrate) try { navigator.vibrate(60); } catch (e) {} S.ph = ph; S.sel = null; if (S.g && S.g.phase !== "end") veille(); window.scrollTo(0, 0); if (dlg.open) dlg.close(); }
  rendre(); arbitrer();
}
let relais, ecrit = "";
function arbitrer() {
  clearTimeout(relais); if (!S.g) return;
  const calc = () => avancer(S.g, pl(), votes(), force()), x = calc(); if (!x) return;
  const envoyer = async secours => {
    const n = S.g && calc(); if (!n) return; const s = JSON.stringify(n); if (s === ecrit && !secours) return; ecrit = s;
    try { if (secours && (await db("GET", S.code + "/g")) !== S.room.g) return; await db("PUT", S.code + "/g", s); } catch (e) { ecrit = ""; relais = setTimeout(arbitrer, 2000); }
  };
  if (hote()) { envoyer(false); relais = setTimeout(() => envoyer(true), 4000); }
  else relais = setTimeout(() => envoyer(true), 4500 + 1500 * Object.keys(pl()).sort().indexOf(uid));
}
const agir = async (champ, val) => { const k = cle(S.g); try { await db("PUT", `${S.code}/v/${k}/${uid}/${champ}`, val); } catch (e) { rate(); } };
const rate = () => { toast("Pas de connexion. Réessaie."); jeu.vu = ""; if (S.code) rendre(); };
const forcer = () => db("PUT", `${S.code}/f/${cle(S.g)}`, true).catch(rate);
function sortie(msg) { fermer(); clearTimeout(relais); S.code = S.room = S.g = S.prev = null; S.ph = ""; store.del("salle"); if (dlg.open) dlg.close(); if (msg) toast(msg); accueil(); }

/* ---------- créer / rejoindre ---------- */
const nouveauCode = () => Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const TS = { ".sv": "timestamp" };
async function creer(nom) {
  await auth(); let code; for (let i = 0; i < 6; i++) { code = nouveauCode(); if (!(await db("GET", code + "/meta"))) break; }
  const old = store.get("mienne", null); if (old) db("DELETE", old).catch(() => {});
  await db("PUT", code, { meta: { host: uid, t: TS }, set: JSON.stringify(store.get("regl", REGL0)), players: { [uid]: { name: nom, av: Math.floor(Math.random() * 12), t: TS } } });
  store.set("mienne", code); entrer(code);
}
async function rejoindre(nom, code) {
  await auth(); const r = await db("GET", code); if (!r || !r.meta) throw new Error("Aucune partie avec ce code.");
  const p = r.players || {};
  if (!p[uid]) {
    if (Object.keys(p).length >= MAX) throw new Error("La partie est complète (12 joueurs).");
    if (Object.values(p).some(x => x.name.toLowerCase() === nom.toLowerCase())) throw new Error("Ce prénom est déjà pris dans la partie.");
    const pris = Object.values(p).map(x => x.av); let a = 0; while (pris.includes(a)) a++;
    await db("PUT", `${code}/players/${uid}`, { name: nom, av: a, t: TS });
  } entrer(code);
}
function entrer(code) { S.code = code; S.ph = ""; store.set("salle", code); history.replaceState(null, "", location.pathname); app.innerHTML = `<p class="sous">Connexion à la partie…</p>`; ecouter(code); }
async function quitter() {
  const c = S.code, autres = Object.keys(pl()).filter(u => u !== uid), h = hote();
  try { if (!autres.length) await db("DELETE", c); else { if (h) await db("PUT", c + "/meta/host", autres[0]); await db("DELETE", `${c}/players/${uid}`); } } catch (e) {}
  sortie();
}
const lien = () => location.origin + location.pathname + "?c=" + S.code;

/* ---------- écrans ---------- */
const LOGO = `<h1 class="logo" aria-label="Intrus">${[..."INTRUS"].map((l, i) => `<span aria-hidden="true"${i === 3 ? ' class="x"' : ""}>${l}</span>`).join("")}</h1>`;
function accueil() {
  document.body.classList.remove("jeu"); barre.hidden = true;
  const inv = (new URLSearchParams(location.search).get("c") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  app.innerHTML = `${LOGO}<p class="sous" style="text-align:center">Tout le monde a le même mot. Sauf un. Et il ne le sait pas forcément.</p>
  ${FB.apiKey ? "" : `<div class="carte"><h2>Base en ligne à brancher</h2><p>Remplis config.js avec les deux valeurs de Firebase, en suivant le README.</p></div>`}
  <form class="carte" id="f"><label>Ton prénom<input type="text" id="nom" maxlength="16" autocomplete="given-name" value="${esc(store.get("nom", ""))}"></label>
  ${inv ? `<button class="btn" id="join">Rejoindre la partie ${inv}</button>` : `<button type="button" class="btn" id="new">Créer une partie</button>
  <label>Code de la partie<span class="duo"><input type="text" class="code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn sec" id="join">Rejoindre</button></span></label>`}
  <p class="err" id="err" role="alert"></p></form>
  ${inv ? `<button class="lien" id="autre">Créer ma propre partie</button>` : ""}<button class="lien" id="aide">Comment on joue</button>`;
  $("#aide").onclick = regles;
  const go = async (b, fn) => { const nom = $("#nom").value.trim(), err = $("#err"); err.textContent = ""; if (!nom) { err.textContent = "Écris ton prénom."; $("#nom").focus(); return; }
    store.set("nom", nom); b.disabled = true; try { await fn(nom); } catch (e) { b.disabled = false; err.textContent = /^(auth|db) |fetch|Load failed|NetworkError/i.test(e.message) ? "Connexion impossible. Vérifie ton réseau et réessaie." : e.message; } };
  if ($("#new")) $("#new").onclick = e => go(e.target, creer);
  if ($("#autre")) $("#autre").onclick = () => { history.replaceState(null, "", location.pathname); accueil(); };
  $("#f").onsubmit = e => { e.preventDefault(); const c = inv || $("#code").value.toUpperCase().trim(); if (!/^[A-Z]{4}$/.test(c)) { $("#err").textContent = "Le code fait 4 lettres."; return; } go($("#join"), n => rejoindre(n, c)); };
}
function regles() {
  dlg.innerHTML = `<h2>Comment on joue</h2><p>Chacun reçoit un mot en secret sur son téléphone. L'intrus a un mot proche, mais différent : pomme pour les uns, poire pour lui.</p>
  <p>À tour de rôle, chacun décrit son mot sans le dire. Trop vague, tu parais suspect. Trop précis, tu donnes le mot à l'intrus.</p><p>Ensuite, tout le monde vote. Le plus désigné est éliminé et son camp est révélé.</p>
  <p><b>Les civils gagnent</b> quand il n'y a plus d'intrus. <b>L'intrus gagne</b> s'il ne reste qu'un civil.</p>
  <p><b>Les points.</b> Victoire des civils : +2 pour chaque civil. Victoire de l'intrus : +5 pour lui. Un civil dont le vote fait éliminer un autre civil : −${MALUS}. L'intrus, lui, ne perd jamais de points. Le calcul s'affiche à la fin de la partie.</p>
  <h2>Les rôles</h2>${Object.values(ROLES).map(r => `<p><b>${r.nom}.</b> ${r.txt}</p>`).join("")}<p>Un rôle peut tomber sur un civil comme sur un intrus.</p><button class="btn">Fermer</button>`;
  $(".btn", dlg).onclick = () => dlg.close(); dlg.showModal();
}
function menu() {
  const l = Object.keys(pl()), h = hote();
  dlg.innerHTML = `<h2>Partie ${S.code}</h2><ul class="liste">${l.map(u => `<li>${av(pl()[u])}<span class="n">${esc(pl()[u].name)}${u === uid ? " (toi)" : ""}</span>${S.room.meta.host === u ? `<span class="note">hôte</span>` : h ? `<button class="puce" data-k="${esc(u)}">Retirer</button>` : ""}</li>`).join("")}</ul>
  <button class="btn sec" data-a="r">Comment on joue</button>${h ? "" : `<button class="btn vide" data-a="h">Devenir l'hôte</button><p class="sous" style="color:var(--doux)">À utiliser si l'hôte n'est plus là.</p>`}
  <button class="btn vide" data-a="q">Quitter la partie</button><button class="btn" data-a="f">Fermer</button>`;
  dlg.onclick = e => { const k = e.target.dataset.k, a = e.target.dataset.a; if (k) { db("DELETE", `${S.code}/players/${k}`); dlg.close(); } if (!a) return; dlg.close(); dlg.onclick = null; if (a === "r") regles(); if (a === "h") db("PUT", S.code + "/meta/host", uid); if (a === "q") quitter(); };
  dlg.showModal();
}
function rendre() { const y = window.scrollY; S.g ? jeu() : salon(); window.scrollTo(0, y); }

function salon() {
  document.body.classList.remove("jeu"); barre.hidden = true;
  const P = pl(), l = Object.keys(P).sort((a, b) => P[a].t - P[b].t), n = l.length, r = regl(), h = hote(), mx = maxIntrus(n), nb = Math.min(r.intrus || autoIntrus(n), mx);
  let q = ""; try { const c = qrcode(0, "M"); c.addData(lien()); c.make(); q = c.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) {}
  const sw = (k, on, t, d) => `<div class="regl"><div><b>${t}</b><small>${d}</small></div><button class="sw" role="switch" aria-checked="${on}" aria-label="${t}" data-s="${k}"></button></div>`;
  app.innerHTML = `<div class="haut"><span>Salle d'attente</span><button id="menu">Menu</button></div>
  <section class="carte"><p class="codeg" aria-label="Code ${[...S.code].join(" ")}">${S.code}</p><div class="qr">${q}</div><button class="btn sec" id="part">Inviter par lien</button></section>
  <section class="carte"><h2>${n} joueur${n > 1 ? "s" : ""}</h2><ul class="liste">${l.map(u => `<li>${av(P[u])}<span class="n">${esc(P[u].name)}${u === uid ? " (toi)" : ""}</span>${S.room.meta.host === u ? `<span class="note">hôte</span>` : ""}</li>`).join("")}</ul></section>
  ${h ? `<section class="carte"><h2>Combien d'intrus ?</h2><div class="nbs" role="group" aria-label="Nombre d'intrus">${Array.from({ length: mx }, (_, k) => `<button class="nb" data-i="${k + 1}" aria-pressed="${nb === k + 1}">${k + 1}</button>`).join("")}</div><p class="sous">${mx < 2 ? "Dès 5 joueurs, tu pourras en mettre 2." : nb > 1 ? "Les intrus ont tous le même mot, mais ne se connaissent pas." : "Un seul joueur aura un mot différent."}</p></section>
  <button class="btn" id="go" ${n < MIN ? "disabled" : ""}>${n < MIN ? `Il manque ${MIN - n} joueur${MIN - n > 1 ? "s" : ""}` : "Distribuer les mots"}</button>
  <section class="carte"><h2>Réglages</h2>
  ${sw("sait", r.sait, "L'intrus sait qui il est", "Sinon, chacun découvre son camp en jouant")}
  ${sw("ecrit", r.ecrit, "Indices écrits", "Pour jouer à distance : chacun tape son indice à son tour")}
  <h2>Rôles</h2>${sw("love", r.roles.love, "Amoureux", n < LOVE_MIN ? "À partir de 5 joueurs" : "Si l'un part, l'autre aussi")}${sw("venge", r.roles.venge, "Vengeresse", "Éliminée, elle emporte quelqu'un")}${sw("ghost", r.roles.ghost, "Fantôme", "Éliminé, il vote encore")}${sw("just", r.roles.just, "Déesse de la justice", "Elle tranche les égalités")}
  <h2>Thèmes</h2><div class="puces"><button class="puce" data-t="" aria-pressed="${!r.themes.length}">Tous</button>${Object.keys(THEMES).map(t => `<button class="puce" data-t="${t}" aria-pressed="${r.themes.includes(t)}">${THEMES[t].nom}</button>`).join("")}</div></section>`
  : `<p class="sous" style="text-align:center">${esc((P[S.room.meta.host] || {}).name || "L'hôte")} lance la partie quand tout le monde est là. ${nb > 1 ? `Il y aura ${nb} intrus.` : "Il y aura un seul intrus."}</p>`}`;
  $("#menu").onclick = menu;
  $("#part").onclick = async () => { const d = { title: "Intrus", text: `Rejoins ma partie d'Intrus, code ${S.code}`, url: lien() }; try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(lien()); toast("Lien copié"); } } catch (e) {} };
  if (!h) return;
  const maj = x => { store.set("regl", x); S.room.set = JSON.stringify(x); rendre(); db("PUT", S.code + "/set", S.room.set).catch(() => toast("Réglage non enregistré.")); };
  $("#go").onclick = e => { e.target.disabled = true; lancer(S.prev); };
  app.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { const v = +b.dataset.i; maj({ ...r, intrus: v === autoIntrus(n) ? 0 : v }); });
  app.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { const k = b.dataset.s; maj(k in ROLES ? { ...r, roles: { ...r.roles, [k]: !r.roles[k] } } : { ...r, [k]: !r[k] }); });
  app.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { const t = b.dataset.t; maj({ ...r, themes: !t ? [] : r.themes.includes(t) ? r.themes.filter(x => x !== t) : [...r.themes, t] }); });
}
async function lancer(prev) {
  const p = prev || { used: store.get("used", []), scores: {} }, g = distribuer(pl(), regl(), p, THEMES); store.set("used", g.used);
  try { await db("PATCH", S.code, { v: null, f: null, g: JSON.stringify(g) }); } catch (e) { rate(); }
}

/* le mot, caché tant qu'on n'appuie pas */
function carteMot(b, gros) {
  const g = S.g, me = g.P[uid]; if (!me) return;
  const off = () => { b.classList.remove("vu"); b.innerHTML = `<b>${gros ? "Reste appuyé pour voir ton mot" : "Revoir mon mot"}</b><small>${gros ? "Cache ton écran aux autres" : "Reste appuyé"}</small>`; };
  const on = () => { const r = me.role && ROLES[me.role], a = partenaire(g, uid); b.classList.add("vu"); b.dataset.lu = 1;
    b.innerHTML = `<span class="le" style="display:block;font-weight:800">${esc(g.mots[me.camp])}</span>${g.sait ? `<small><strong>${me.camp === "i" ? "Tu es l'intrus" : "Tu es civil"}</strong></small>` : ""}${r ? `<small><strong>${r.nom}${a ? " avec " + esc(g.P[a].name) : ""}</strong></small>${gros ? `<small>${r.txt}</small>` : ""}` : ""}`; if (gros && $("#lu")) $("#lu").disabled = false; };
  b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} on(); }; b.onpointerup = b.onpointercancel = off; b.oncontextmenu = e => e.preventDefault();
  b.onkeydown = e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); on(); } }; b.onkeyup = b.onblur = off; off();
}
function jeu() {
  const g = S.g, P = pl(), me = g.P[uid], st = votes(), h = hote(), att = attendus(g, P), mien = att.includes(uid), nom = u => esc(g.P[u] ? g.P[u].name : "?");
  /* on garde l'écran en place si on est en train de lire son mot ou d'écrire */
  const avant = $("#ind") ? { v: $("#ind").value, f: document.activeElement === $("#ind") } : null, lu = $("#gros") && $("#gros").dataset.lu;
  document.body.classList.toggle("jeu", !!me && g.phase !== "end" && g.phase !== "reveal");
  const tour = `<div class="haut"><span>${g.phase === "end" ? "Fin de partie" : "Tour " + g.turn}</span><button id="menu">Menu</button></div>`;
  const fait = u => g.phase === "vote" || g.phase === "just" || g.phase === "avenge" ? !!(st[u] && st[u].t && cibles(g, u).includes(st[u].t)) : !!(st[u] && st[u].r);
  const manque = att.filter(u => !fait(u));
  const attente = v => manque.length ? `<p class="sous">${v} ${manque.map(nom).join(", ")}</p>` : `<p class="sous">C'est parti…</p>`;
  const debloquer = t => h && manque.length ? `<button class="lien" id="force">${t}</button>` : "";
  const choix = (l, pub) => `<div class="liste">${l.map(u => `<button class="cible" data-c="${esc(u)}" aria-pressed="${(S.sel || (st[uid] || {}).t) === u}">${av(g.P[u])}<span class="n">${nom(u)}</span></button>`).join("")}</div>`;
  const morts = () => g.deaths.map(d => { const p = g.P[d.u], c = { vote: "désigné par le vote", just: "condamné par la Déesse", love: "suit son amoureux", venge: "emporté par la Vengeresse", parti: "a quitté la partie" }[d.cause];
    return `<section class="verdict ${p.camp}">${av(p)}<b>${esc(p.name)} : ${p.camp === "i" ? "intrus !" : "civil"}</b><p>${p.role ? ROLES[p.role].nom + ", " : ""}${c}</p></section>`; }).join("");
  const ni = g.order.filter(u => g.P[u].camp === "i").length, combien = `<p class="sous">${ni > 1 ? `Il y a ${ni} intrus dans cette partie.` : "Il y a un seul intrus dans cette partie."}</p>`;
  let html = "";
  if (!me && g.phase !== "end") html = `<h1>Partie en cours</h1><p class="sous">Tu joueras à la prochaine. Il reste ${vivants(g).length} joueurs.</p>`;
  else if (g.phase === "reveal") html = `<h1>Découvre ton mot</h1>${combien}<button class="mot gros" id="gros"></button><button class="btn" id="lu" ${fait(uid) || !lu ? "disabled" : ""}>${fait(uid) ? "C'est noté" : "J'ai retenu mon mot"}</button>${attente("On attend")}${debloquer("Commencer sans attendre")}`;
  else if (g.phase === "talk") {
    const v = vivants(g), qui = parleur(g, P, st), vieux = u => g.hist.map(x => x.c && x.c[u]).filter(Boolean);
    html = `<h1>${g.ecrit ? (qui ? (qui === uid ? "À toi : ton indice" : `${nom(qui)} écrit…`) : "Discutez, puis votez") : "Décrivez votre mot"}</h1>${g.ecrit ? "" : `<p class="sous">Un indice chacun, dans cet ordre, sans dire le mot.</p>`}
    ${qui === uid ? `<form class="carte" id="fi"><label>Un mot ou une courte expression<input type="text" id="ind" maxlength="40" autocomplete="off"></label><button class="btn">Envoyer</button><p class="err" id="ei" role="alert"></p></form>` : ""}
    <section class="carte"><ol class="liste">${v.map((u, i) => `<li>${av(g.P[u])}<span class="n">${g.ecrit ? "" : i + 1 + ". "}${nom(u)}${vieux(u).length ? `<small class="sous" style="display:block;font-weight:400">${vieux(u).map(esc).join(", ")}</small>` : ""}</span>${g.ecrit ? (st[u] && st[u].c ? `<span class="indice">${esc(st[u].c)}</span>` : "") : fait(u) ? `<span class="note">prêt</span>` : ""}</li>`).join("")}</ol></section>
    ${qui ? "" : (mien ? `<button class="btn" id="pret" ${fait(uid) ? "disabled" : ""}>${fait(uid) ? "Tu es prêt à voter" : "Passer au vote"}</button>` : `<p class="sous">Tu es éliminé. Tu regardes la suite.</p>`) + attente("On attend")}${debloquer("Voter maintenant")}`;
  } else if (g.phase === "vote") {
    html = `<h1>${g.revote ? "Égalité ! On revote" : "Qui est l'intrus ?"}</h1>${mien ? `${!me.alive ? `<p class="sous">Fantôme, ta voix compte encore.</p>` : ""}${cibles(g, uid).length ? `<section class="carte">${choix(cibles(g, uid))}<button class="btn" id="vote" ${S.sel ? "" : "disabled"}>${fait(uid) ? (S.sel && S.sel !== st[uid].t ? "Changer mon vote" : "Vote enregistré") : "Voter"}</button></section>` : ""}` : `<p class="sous">Tu es éliminé, tu ne votes plus.</p>`}${attente("On attend le vote de")}${debloquer("Clore le vote")}`;
  } else if (g.phase === "just") html = `<h1>Égalité parfaite</h1>${mien ? `<p class="sous">Déesse de la justice, à toi de trancher. Personne ne saura que c'est toi.</p><section class="carte">${choix(cibles(g, uid))}<button class="btn" id="vote" ${S.sel ? "" : "disabled"}>Éliminer</button></section>` : `<p class="sous">La Déesse de la justice tranche entre ${g.tied.map(nom).join(" et ")}.</p>`}${h ? `<button class="lien" id="force">N'éliminer personne</button>` : ""}`;
  else if (g.phase === "avenge") html = `${morts()}<h1>La Vengeresse frappe</h1>${mien ? `<p class="sous">Tu pars, mais pas sans quelqu'un. Qui emportes-tu ?</p><section class="carte">${choix(cibles(g, uid))}<button class="btn" id="vote" ${S.sel ? "" : "disabled"}>L'emporter avec moi</button></section>` : `<p class="sous">${nom(g.avenger)} choisit qui l'accompagne.</p>`}${debloquer("Passer sa vengeance")}`;
  else if (g.phase === "result") {
    const n = {}; Object.values(g.votes).forEach(t => { n[t] = (n[t] || 0) + 1; });
    html = `${g.deaths.length ? morts() : `<h1>Personne n'est éliminé</h1><p class="sous">Les votes n'ont pas pu départager.</p>`}
    ${Object.keys(g.votes).length ? `<section class="carte"><h2>Les votes</h2><ul class="liste">${Object.keys(n).sort((a, b) => n[b] - n[a]).map(t => `<li>${av(g.P[t])}<span class="n">${nom(t)}<small class="sous" style="display:block;font-weight:400">Vote de ${Object.keys(g.votes).filter(u => g.votes[u] === t).map(nom).join(", ")}</small></span><b>${n[t]}</b></li>`).join("")}</ul></section>` : ""}
    ${h ? `<button class="btn" id="force">${g.win ? "Voir qui a gagné" : "Tour suivant"}</button>` : `<p class="sous">${esc((P[S.room.meta.host] || {}).name || "L'hôte")} lance la suite.</p>`}`;
  } else if (g.phase === "end") {
    const plusieurs = g.order.filter(u => g.P[u].camp === "i").length > 1;
    html = `<h1>${g.win === "c" ? "Les civils ont gagné" : g.win === "i" ? (plusieurs ? "Les intrus ont gagné" : "L'intrus a gagné") : "Tout le monde est éliminé"}</h1>
    <div class="deuxmots"><div><b>${esc(g.mots.c)}</b>Civils</div><div class="i"><b>${esc(g.mots.i)}</b>${plusieurs ? "Intrus" : "L'intrus"}</div></div>
    <section class="carte"><h2>Classement</h2><ul class="liste">${g.order.slice().sort((a, b) => g.scores[b] - g.scores[a]).map(u => { const d = (g.detail || {})[u] || { v: 0, f: 0 }, c = [d.v ? `victoire +${d.v}` : "défaite 0", d.f ? `${d.f} mauvais vote${d.f > 1 ? "s" : ""} −${d.f * MALUS}` : ""].filter(Boolean).join(", ");
      return `<li>${av(g.P[u])}<span class="n">${nom(u)}<small class="sous" style="display:block;font-weight:400">${g.P[u].camp === "i" ? "Intrus" : "Civil"}${g.P[u].role ? ", " + ROLES[g.P[u].role].nom : ""}<br>${c}</small></span><span class="note"><b class="tot">${String(g.scores[u]).replace("-", "−")}</b><br>total</span></li>`; }).join("")}</ul></section>
    ${h ? `<button class="btn" id="re" ${Object.keys(P).length < MIN ? "disabled" : ""}>Rejouer</button><button class="btn vide" id="sal">Changer les réglages</button>` : `<p class="sous">${esc((P[S.room.meta.host] || {}).name || "L'hôte")} peut relancer une partie.</p>`}`;
  }
  /* l'écran du mot ne se redessine pas sous le doigt */
  if ($("#gros.vu") && g.phase === "reveal") { clearTimeout(jeu.t); jeu.t = setTimeout(() => S.g && rendre(), 700); return; }
  const mk = S.ph + html; if (jeu.vu === mk && $("#menu")) return; const meme = jeu.ph === S.ph && !!$("#menu"); jeu.vu = mk; jeu.ph = S.ph;
  app.innerHTML = tour + html; if (meme) app.querySelectorAll(".verdict").forEach(e => { e.style.animation = "none"; });
  $("#menu").onclick = menu;
  if ($("#gros")) { if (lu) $("#gros").dataset.lu = 1; carteMot($("#gros"), true); }
  if ($("#lu")) $("#lu").onclick = e => { e.target.disabled = true; agir("r", true); };
  if ($("#pret")) $("#pret").onclick = e => { e.target.disabled = true; agir("r", true); };
  if ($("#force")) $("#force").onclick = e => { e.target.disabled = true; forcer(); };
  if ($("#vote")) $("#vote").onclick = e => { e.target.disabled = true; const s = S.sel; if (s) agir("t", s); };
  app.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { S.sel = b.dataset.c; rendre(); });
  if ($("#re")) $("#re").onclick = e => { e.target.disabled = true; lancer(g); };
  if ($("#sal")) $("#sal").onclick = () => { S.prev = g; db("DELETE", S.code + "/g").catch(rate); };
  if ($("#fi")) { const i = $("#ind"); if (avant) i.value = avant.v; if (!avant || avant.f) i.focus({ preventScroll: true });
    $("#fi").onsubmit = e => { e.preventDefault(); const v = i.value.trim(), x = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); if (!v) return; if (x(v).includes(x(g.mots[me.camp]))) { $("#ei").textContent = "Tu ne peux pas donner ton propre mot."; return; } agir("c", v); }; }
  const bar = !!me && g.phase !== "end" && g.phase !== "reveal"; barre.hidden = !bar;
  if (bar && barre.dataset.g !== g.id) { barre.dataset.g = g.id; barre.innerHTML = `<button class="mot"></button>`; carteMot($(".mot", barre), false); }
}

/* ---------- départ ---------- */
(async () => {
  accueil(); if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  const inv = new URLSearchParams(location.search).get("c"), code = store.get("salle", null);
  if (code && FB.apiKey && (!inv || inv.toUpperCase() === code)) { try { await auth(); const p = await db("GET", `${code}/players/${uid}`); if (p) entrer(code); else store.del("salle"); } catch (e) {} }
})();
