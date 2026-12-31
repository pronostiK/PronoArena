// ============================================================
// DUEL PRONO — Site (Duels, Analyse, Verdict, Arène, Compte)
// Toutes les données viennent du moteur. Seuls le compte et les pronostics du joueur sont envoyés.
// ============================================================
(() => {
  "use strict";

  // Une seule adresse officielle : www.duelprono.com et duelprono.fr renvoient vers duelprono.com
  // (sinon la connexion du joueur, rangée par adresse, ne suivrait pas)
  if (/^(www\.duelprono\.com|(www\.)?duelprono\.fr)$/.test(location.hostname)) location.replace("https://duelprono.com" + location.pathname + location.search + location.hash);
  const API = window.PRONO_API || (location.hostname === "duelprono.com" ? "https://api.duelprono.com" : "https://prono-arena-worker.hitch-legende.workers.dev");
  const view = document.getElementById("view");
  // « Défie un pote » (15/12/2026) : l'ami arrive par duelprono.com/defi/… → /?defi=<pseudo>&c=<1|N|2>#/duel/<ligue>/<match>
  let defi = null;
  try {
    const q = new URLSearchParams(location.search), de = q.get("defi") || "", c = q.get("c") || "";
    if (/^[\p{L}\p{N}_-]{3,16}$/u.test(de)) { defi = { de, c: ["1", "N", "2"].includes(c) ? c : "", duel: location.hash }; sessionStorage.setItem("dpDefi", JSON.stringify(defi)); }
    else defi = JSON.parse(sessionStorage.getItem("dpDefi") || "null");
  } catch { /* navigation privée */ }
  // Langue choisie par le visiteur (voir i18n.js) : français par défaut, anglais au choix
  const I18N = window.DP_I18N || { lang: "fr", locale: I18N.locale, t: (x) => x };

  // Ordre d'affichage des compétitions
  const DIV2_TAG = new Set([79, 141]);
  const ORDER = [61, 66, 2, 39, 140, 135, 78, 3, 848, 62, 94, 88, 40, 71, 307, 136, 79, 141, 5, 15, 4];

  // ---------- Outils ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const frNames = (d) => (I18N.names ? I18N.names(d) : d);
  const pct = (x) => Math.round((x || 0) * 100);
  const dec2 = (x) => (x == null ? "—" : Number(x).toFixed(2).replace(".", I18N.lang === "en" ? "." : ","));
  const dec = (x) => (x == null ? "—" : Number(x).toFixed(1).replace(".", I18N.lang === "en" ? "." : ","));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* navigation privée */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* navigation privée */ } },
  };
  const session = { token: store.get("token"), pseudo: store.get("pseudo") };
  const cache = new Map();
  async function api(path, ttl = 60000) {
    const hit = cache.get(path);
    if (hit && Date.now() - hit.t < ttl) return hit.data;
    // Connecté : le moteur renvoie toutes les probabilités ; sinon, seulement les 2 matchs offerts du jour
    const res = await fetch(API + path, session.token ? { headers: { Authorization: "Bearer " + session.token } } : undefined);
    const data = frNames(await res.json()); // sélections nationales : noms en français
    if (!res.ok || data.success === false) throw new Error(data.error || `Erreur ${res.status}`);
    cache.set(path, { t: Date.now(), data });
    return data;
  }

  // ---------- Compte joueur ----------
  let meCache = null, meDirty = false, pendingPick = null, returnTo = null;
  async function call(path, body) {
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (session.token) headers.Authorization = "Bearer " + session.token;
    const res = await fetch(API + path, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = frNames(await res.json()); } catch { /* réponse vide */ }
    if (!res.ok || data.success === false) { const e = new Error(data.error || `Erreur ${res.status}`); e.status = res.status; throw e; }
    return data;
  }
  function paintAccount() {
    const a = document.getElementById("account");
    a.innerHTML = session.token ? `<span class="avatar" aria-hidden="true">${esc(String(session.pseudo || "?")[0].toUpperCase())}</span><span class="account-name">${esc(session.pseudo)}</span>` : "Connexion";
    a.setAttribute("aria-label", session.token ? `Mon compte : ${session.pseudo}` : "Connexion ou création de compte");
  }
  function setSession(token, pseudo) {
    session.token = token || null; session.pseudo = pseudo || null; meCache = null; meDirty = false;
    cache.clear(); // ce que le moteur renvoie dépend de la connexion
    if (token) { store.set("token", token); store.set("pseudo", pseudo); } else { store.del("token"); store.del("pseudo"); }
    paintAccount();
  }
  // Mon bilan de la semaine et mes pronostics (gardés 30 s)
  async function getMe() {
    if (!session.token) return null;
    if (meCache && !meDirty && Date.now() - meCache.t < 30000) return meCache.data;
    try { const d = await call("/me"); meCache = { t: Date.now(), data: d }; meDirty = false; return d; }
    catch (e) { if (e.status === 401) setSession(null); return meCache?.data || null; }
  }
  const myPick = (me, leagueId, matchId) => me?.pronos.find((x) => x.leagueId === Number(leagueId) && String(x.matchId) === String(matchId)) || null;
  let toastTimer;
  function toast(msg, bad) {
    const el = document.getElementById("toast");
    el.textContent = msg; el.className = "toast show" + (bad ? " bad" : "");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.className = "toast"), 2800);
  }

  // ---------- Pronostic du joueur : 3 boutons (1, N, 2) ----------
  // Les points ne sont pas affichés sur les duels (on y vient d'abord pour les probabilités) :
  // ils apparaissent après le choix, dans l'Arène et dans « Mon espace ».
  const duelIndex = new Map();
  function picks(p, leagueId, mine) {
    duelIndex.set(`${leagueId}/${p.matchId}`, p);
    const P = p.poisson, D = p.teams.domicile, E = p.teams.exterieur;
    const locked = isLive(p.status) || Date.parse(p.date) <= Date.now();
    // Sous le pourcentage : le nom court de l'équipe (et plus seulement « Victoire »), pour ne pas devoir deviner avec la couleur
    const opt = (k, proba, cls, label, aria) => {
      const sel = mine?.choix === k;
      const sub = sel ? `<small>${locked ? "🔒 Mon prono" : "✓ Mon prono"}</small>` : k === "N" ? `<small>${label}</small>` : `<small class="tm">${esc(label)}</small>`;
      return `<button type="button" class="pick" data-pick="${k}" aria-pressed="${sel}"${locked ? " disabled" : ""} aria-label="${esc(aria)}, ${pct(proba)} %${sel ? ", ton pronostic" : ""}">
          <b class="${cls}">${pct(proba)}%</b>${sub}</button>`;
    };
    return `<div class="picks${locked ? " locked" : ""}" data-league="${esc(leagueId)}" data-match="${esc(p.matchId)}" role="group" aria-label="Ton pronostic">${opt("1", P.proba1, "c1", shortName(D.name), `Victoire ${D.name}`)}${opt("N", P.probaN, "cN", "Nul", "Match nul")}${opt("2", P.proba2, "c2", shortName(E.name), `Victoire ${E.name}`)}</div>`;
  }
  // ---------- Défie un pote (15/12/2026) ----------
  const choixNom = (c, p) => (c === "1" ? p.teams.domicile.name : c === "2" ? p.teams.exterieur.name : c === "N" ? "le match nul" : "");
  function defiBanner(leagueId, p) {
    if (!defi || defi.duel !== `#/duel/${leagueId}/${encodeURIComponent(p.matchId)}` || defi.de.toLowerCase() === String(session.pseudo || "").toLowerCase()) return "";
    const pour = choixNom(defi.c, p);
    return `<div class="defi-banner"><b>⚔️ ${esc(defi.de)} te défie !</b><span>${pour ? `Son choix : ${esc(pour)}. ` : ""}${session.token ? "Fais le tien ci-dessous : le meilleur gagne des points dans l'Arène." : "Crée ton compte gratuit et fais ton choix pour relever le défi."}</span></div>`;
  }
  async function shareDefi(leagueId, matchId) {
    const p = duelIndex.get(`${leagueId}/${matchId}`);
    if (!p) return;
    if (!session.token) { returnTo = `#/duel/${leagueId}/${encodeURIComponent(matchId)}`; location.hash = "#/compte"; return; }
    const mine = myPick(await getMe().catch(() => null), leagueId, matchId);
    const url = `https://duelprono.com/defi/${encodeURIComponent(leagueId)}/${encodeURIComponent(matchId)}?de=${encodeURIComponent(session.pseudo || "")}${mine ? `&c=${mine.choix}` : ""}`;
    const D = p.teams.domicile.name, E = p.teams.exterieur.name;
    const text = mine ? `⚔️ ${D} – ${E} : j'ai choisi ${mine.choix === "N" ? "le match nul" : mine.choix === "1" ? D : E}. Et toi ? Fais ton choix, c'est gratuit :` : `⚔️ ${D} – ${E} : je te défie ! Fais ton choix, c'est gratuit :`;
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e?.name === "AbortError") return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(text + " " + url)}`, "_blank", "noopener");
    try { await navigator.clipboard.writeText(text + " " + url); toast("Lien copié : colle-le où tu veux"); } catch { /* WhatsApp déjà ouvert */ }
  }
  async function sendPick(pick) {
    const box = [...view.querySelectorAll(".picks")].find((x) => x.dataset.league === String(pick.leagueId) && x.dataset.match === String(pick.matchId));
    if (box) box.classList.add("busy");
    try {
      const r = await call("/picks", pick);
      if (meCache) { meCache.data.pronos = meCache.data.pronos.filter((x) => !(x.leagueId === r.prono.leagueId && String(x.matchId) === String(r.prono.matchId))); meCache.data.pronos.push(r.prono); }
      meDirty = true; cache.delete("/arena");
      const p = duelIndex.get(`${pick.leagueId}/${pick.matchId}`);
      if (box && p) box.outerHTML = picks(p, pick.leagueId, r.prono);
      toast(`Prono enregistré · ${r.prono.mise} pts en jeu`);
      return true;
    } catch (e) {
      if (box) box.classList.remove("busy");
      if (e.status === 401) { setSession(null); pendingPick = pick; location.hash = "#/compte"; return false; }
      toast(e.message, true);
      if (e.status === 409 || e.status === 404) { cache.clear(); route(); }
      return false;
    }
  }
  // 2e appui sur mon prono : il est annulé (permis jusqu'au coup d'envoi, le moteur vérifie aussi)
  async function cancelPick(pick) {
    const box = [...view.querySelectorAll(".picks")].find((x) => x.dataset.league === String(pick.leagueId) && x.dataset.match === String(pick.matchId));
    if (box) box.classList.add("busy");
    try {
      await call("/picks/cancel", pick);
      if (meCache) meCache.data.pronos = meCache.data.pronos.filter((x) => !(x.leagueId === pick.leagueId && String(x.matchId) === String(pick.matchId)));
      meDirty = true; cache.delete("/arena");
      const p = duelIndex.get(`${pick.leagueId}/${pick.matchId}`);
      if (box && p) box.outerHTML = picks(p, pick.leagueId, null);
      toast("Prono annulé");
      return true;
    } catch (e) {
      if (box) box.classList.remove("busy");
      if (e.status === 401) { setSession(null); location.hash = "#/compte"; return false; }
      toast(e.message, true);
      if (e.status === 409 || e.status === 404) { cache.clear(); route(); }
      return false;
    }
  }
  view.addEventListener("click", (e) => {
    // Invitation à s'inscrire depuis un match réservé : après l'inscription, on revient sur ce match
    const after = e.target.closest("[data-after]");
    if (after) returnTo = after.dataset.after;
    const df = e.target.closest("[data-defi]");
    if (df) { const [lg, ...id] = df.dataset.defi.split("/"); shareDefi(Number(lg), id.join("/")); return; }
    const b = e.target.closest(".pick");
    if (!b || b.disabled) return;
    const box = b.closest(".picks");
    if (box.classList.contains("busy")) return;
    const pick = { leagueId: Number(box.dataset.league), matchId: box.dataset.match, choix: b.dataset.pick };
    if (b.getAttribute("aria-pressed") === "true") { if (session.token) cancelPick({ leagueId: pick.leagueId, matchId: pick.matchId }); return; }
    if (!session.token) { pendingPick = pick; location.hash = "#/compte"; return; }
    sendPick(pick);
  });

  const fmtDay = (d) => { const s = new Date(d).toLocaleDateString(I18N.locale, { weekday: "short", day: "numeric", month: "long" }); return s.charAt(0).toUpperCase() + s.slice(1); };
  const fmtTime = (d) => new Date(d).toLocaleTimeString(I18N.locale, { hour: "2-digit", minute: "2-digit" });
  const fmtShort = (d) => new Date(d).toLocaleDateString(I18N.locale, { month: "short", year: "numeric" });
  const isLive = (s) => /IN_PLAY|PAUSED|LIVE|IN_PROGRESS|HALFTIME|FIRST_HALF|SECOND_HALF/.test(s || "");

  // ---------- Scores en direct ----------
  // Le site interroge le moteur (/live) une fois par minute, seulement si un match affiché est en cours
  // et que la page est visible. Le score remplace « VS », la minute remplace l'étiquette du match.
  const LIVE_MS = 60000, LIVE_WINDOW = 210 * 60000;
  let liveData = {}, liveAt = 0, liveBusy = false, liveTimer = 0;
  const liveAttr = (lid, p) => `data-lk="${esc(lid)}:${esc(p.matchId)}" data-ko="${Date.parse(p.date) || 0}"`;
  function liveBadge(x) {
    // x.at : score relevé à cette heure-là (compétitions suivies toutes les 15 minutes)
    const txt = x.etat === "fin" ? "Terminé" : x.at ? `Score à ${fmtTime(x.at)}` : x.etat === "mt" ? "Mi-temps" : x.min || (x.per === 1 ? "1re mi-temps" : x.per === 2 ? "2e mi-temps" : x.per === "p" ? "Prolongation" : "En direct");
    return `<span class="${x.etat === "fin" ? "tag" : "live"}">${esc(txt)}</span>`;
  }
  function paintLive() {
    document.querySelectorAll("[data-lk]").forEach((el) => {
      const x = liveData[el.dataset.lk];
      if (!x) return;
      const score = `${x.d} – ${x.e}`, sig = `${score}|${x.etat}|${x.min || ""}|${x.at || ""}|${x.per || ""}`;
      if (el.dataset.lv === sig) return;
      el.dataset.lv = sig;
      const vs = el.querySelector(".vs"), st = el.querySelector(".st"), ko = el.querySelector(".kickoff");
      if (vs) { vs.textContent = score; vs.classList.add("is-score"); }
      if (st) st.innerHTML = liveBadge(x);
      if (ko) ko.innerHTML = `<strong class="is-score">${esc(score)}</strong>${liveBadge(x)}`;
    });
  }
  async function liveTick() {
    paintLive();
    if (liveBusy || document.hidden) return;
    const now = Date.now();
    const due = [...document.querySelectorAll("[data-lk]")].some((el) => { const ko = +el.dataset.ko; return ko && ko <= now + 30000 && ko > now - LIVE_WINDOW; });
    if (!due || now - liveAt < LIVE_MS - 2000) return;
    liveBusy = true; liveAt = now;
    try {
      const r = await fetch(API + "/live"), d = await r.json();
      if (r.ok && d.success) {
        // Un match terminé garde son score final à l'écran même quand le moteur ne le suit plus
        const next = d.matchs || {};
        for (const [k, v] of Object.entries(liveData)) if (!next[k] && v.etat === "fin") next[k] = v;
        liveData = next; paintLive();
      }
    } catch { /* prochain essai dans une minute */ }
    liveBusy = false;
  }
  setInterval(liveTick, 20000); // contrôle léger ; l'appel au moteur n'a lieu qu'une fois par minute
  document.addEventListener("visibilitychange", () => { if (!document.hidden) liveTick(); });
  // À chaque nouvel affichage (liste des duels, analyse) : on remet les scores connus et on vérifie s'il faut interroger le moteur
  new MutationObserver(() => { clearTimeout(liveTimer); liveTimer = setTimeout(liveTick, 80); }).observe(view, { childList: true, subtree: true });

  function initials(name) {
    const words = String(name || "?").replace(/\b(FC|AC|SC|AS|CF|OGC|RC|SCO|AFC|CD|SL|SV|VfB|VfL|1\.)\b/g, "").trim().split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 3)).toUpperCase();
  }
  // Nom court d'une équipe (cases du pronostic, lignes compactes) : « Racing Club de Lens » → « Lens »
  const SHORT = { "paris saint-germain": "PSG", "olympique de marseille": "Marseille", "olympique lyonnais": "Lyon", "racing club de lens": "Lens", "rc strasbourg alsace": "Strasbourg",
    "stade rennais": "Rennes", "stade brestois": "Brest", "lille osc": "Lille", "ogc nice": "Nice", "manchester united": "Man United", "manchester city": "Man City",
    "wolverhampton wanderers": "Wolves", "tottenham hotspur": "Tottenham", "brighton & hove albion": "Brighton", "nottingham forest": "Nottm Forest", "west ham united": "West Ham",
    "newcastle united": "Newcastle", "leeds united": "Leeds", "west bromwich albion": "West Brom", "queens park rangers": "QPR", "sheffield wednesday": "Sheff Wed",
    "sheffield united": "Sheff Utd", "preston north end": "Preston", "blackburn rovers": "Blackburn", "charlton athletic": "Charlton", "borussia mönchengladbach": "M'gladbach",
    "borussia dortmund": "Dortmund", "bayer 04 leverkusen": "Leverkusen", "bayern münchen": "Bayern", "eintracht frankfurt": "Francfort", "club atlético de madrid": "Atlético",
    "atlético de madrid": "Atlético", "rayo vallecano de madrid": "Rayo", "real betis balompié": "Betis", "real sociedad de fútbol": "Real Sociedad", "athletic club": "Athletic",
    "sporting clube de portugal": "Sporting", "sporting clube de braga": "Braga", "sport lisboa e benfica": "Benfica", "internazionale milano": "Inter", "inter milan": "Inter",
    "feyenoord rotterdam": "Feyenoord", "cambuur-leeuwarden": "Cambuur", "estrela da amadora": "Estrela", "académico de viseu": "Viseu", "estoril praia": "Estoril",
    "nancy lorraine": "Nancy", "celta de vigo": "Celta", "rodez aveyron": "Rodez", "jagiellonia bialystok": "Jagiellonia", "universitatea craiova": "U Craiova", "slavia praha": "Slavia Prague", "paris fc": "Paris FC", "stade de reims": "Reims", "deportivo alavés": "Alavés", "clermont foot": "Clermont" };
  function shortName(name) {
    const full = String(name || "").trim();
    let base = full.replace(/(^|\s)(F\.C\.|FC|AFC|ACF|CF|SC|OSC|AS|AC|RC|OGC|SCO|CD|UD|SD|SV|SBV|BV|VfB|VfL|TSG|US|GD|SK|FK|KV|CFC|SSC|Calcio|1\.)(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    // Chiffres : une année (1901) part toujours ; « 07 Elversberg » ou « Stade Brestois 29 » aussi, mais pas le 12 de « Équipe 12 » (il ne resterait qu'un mot)
    const words = base.split(" "), letters = words.filter((w) => !/^\d+$/.test(w));
    base = words.filter((w, i) => !/^\d+$/.test(w) || !(w.length === 4 || i < words.length - 1 || letters.length >= 2)).join(" ");
    return SHORT[full.toLowerCase()] || SHORT[base.toLowerCase()] || base || full;
  }
  function hue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function crest(team, cls = "crest") {
    const fallback = `<span class="${cls} initials" style="background:hsl(${hue(team.name)} 45% 32%)" aria-hidden="true">${esc(initials(team.name))}</span>`;
    if (!team.logo) return fallback;
    return `<img class="${cls}" src="${esc(team.logo)}" alt="" loading="lazy" width="44" height="44" data-fallback="${esc(fallback)}">`;
  }
  // Logo cassé : on affiche les initiales à la place
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (img.tagName === "IMG" && img.dataset.fallback) img.outerHTML = img.dataset.fallback;
  }, true);

  // Badges visuels (remplacent les phrases)
  function badges(p) {
    const P = p.poisson, D = p.teams.domicile, E = p.teams.exterieur;
    const best = Math.max(P.proba1, P.probaN, P.proba2);
    let main;
    if (best === P.probaN && P.probaN >= 0.3) main = `<span class="badge">⚖ Duel équilibré</span>`;
    else if (Math.abs(P.proba1 - P.proba2) < 0.08) {
      // Duel serré : « favori ou nul » plutôt qu'un vainqueur sec (choix de Kay, 6/12/2026 ; même règle que le Verdict, src/build.js)
      const home = P.proba1 >= P.proba2, fav = home ? D : E;
      main = `<span class="badge">⚖ Duel serré</span><span class="badge ${home ? "b1" : "b2"}">${crest(fav, "crest crest-xxs")}${esc(shortName(fav.name))} ou nul ${pct((home ? P.proba1 : P.proba2) + P.probaN)}%</span>`;
    }
    else { const fav = P.proba1 > P.proba2 ? D : E, strong = Math.max(P.proba1, P.proba2) >= 0.55; main = `<span class="badge ${P.proba1 > P.proba2 ? "b1" : "b2"}">${crest(fav, "crest crest-xxs")}${strong ? "Grand favori" : "Favori"}</span>`; }
    let goals = "";
    if (P.probaOver25 >= 0.6) goals = `<span class="badge">⚽ Match ouvert · 3 buts ou + ${pct(P.probaOver25)}%</span>`;
    else if (P.probaUnder25 >= 0.6) goals = `<span class="badge">🔒 Match fermé · 2 buts ou moins ${pct(P.probaUnder25)}%</span>`;
    else if (P.probaBTTS >= 0.6) goals = `<span class="badge">⚽ Les deux marquent ${pct(P.probaBTTS)}%</span>`;
    return main + goals;
  }

  function setTab(name) {
    document.querySelectorAll("[data-tab]").forEach((a) => (a.dataset.tab === name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  }

  function errorBox(msg, retry) {
    view.innerHTML = `<div class="error" role="alert">Impossible de charger les données pour le moment.<br><small>${esc(msg)}</small><br><button type="button" id="retry">Réessayer</button></div>`;
    document.getElementById("retry").onclick = retry;
  }

  // ---------- Compétitions ----------
  let leagues = null, siteOptions = {};
  async function getLeagues() {
    if (leagues) return leagues;
    try {
      const d = await api("/leagues", 300000);
      siteOptions = d.options || {};
      leagues = d.competitions.filter((c) => c.matchsAVenir === null || c.matchsAVenir > 0);
    } catch {
      leagues = [{ id: 61, nom: "Ligue 1", pays: "France" }];
    }
    for (const l of leagues) { l.nom = I18N.t(l.nom); if (l.pays) l.pays = I18N.t(l.pays); }
    // La compétition dont le prochain match est le plus proche passe en tête
    const when = (l) => (l.prochain ? Date.parse(l.prochain) : Infinity);
    leagues.sort((a, b) => when(a) - when(b) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
    return leagues;
  }
  // Puces compétitions : le logo officiel ; le nom s'affiche seulement si l'image ne charge pas
  const chip = (l, current) => {
    const name = `<span class="chip-name">${esc(l.nom)}</span>`;
    // 2es divisions dont le logo ne porte pas le « 2 » (2. Bundesliga : même logo que la Bundesliga) : petit « 2 » écrit sur la puce
    const tag = l.logo && DIV2_TAG.has(l.id) ? `<span class="chip-tag" aria-hidden="true">2</span>` : "";
    return `<button type="button" class="chip${l.logo ? " chip-logo" : ""}" data-league="${l.id}" aria-pressed="${l.id === current}" aria-label="${esc(l.nom)}" title="${esc(l.nom)}">${l.logo ? `<img src="${esc(l.logo)}" alt="" width="40" height="40" data-fallback="${esc(name)}">${tag}` : name}</button>`;
  };
  const chips = (list, current, extra = "", cls = "") => `<div class="chips${cls}" role="group" aria-label="Compétitions">${extra}${list.map((l) => chip(l, current)).join("")}</div>`;
  // Colonne des compétitions à gauche (défile de haut en bas, reste visible pendant la lecture)
  let railScroll = 0;
  const rail = (list, current, extra, main) => `<div class="with-rail">${chips(list, current, extra, " rail")}<div class="rail-main">${main}</div></div>`;
  function bindRail(onPick) {
    const el = view.querySelector(".rail");
    el.scrollTop = railScroll;
    const on = el.querySelector('[aria-pressed="true"]');
    if (on && (on.offsetTop < el.scrollTop || on.offsetTop + on.offsetHeight > el.scrollTop + el.clientHeight)) el.scrollTop = on.offsetTop - el.clientHeight / 2;
    el.querySelectorAll(".chip").forEach((b) => (b.onclick = () => { railScroll = el.scrollTop; onPick(b.dataset.league); }));
  }

  // ---------- Écran Duels ----------
  let duelDay = "all"; // jour choisi dans le calendrier
  // which = "all" : page d'accueil, tous les matchs à venir. Sinon l'identifiant d'une compétition.
  let lastDuels = null;
  async function renderDuels(which = "all") {
    setTab("duels");
    // Colonne de gauche : seulement les compétitions qui ont au moins un match à venir
    const every = await getLeagues();
    // et dont le prochain match tombe dans les 7 jours (la compétition ouverte reste toujours visible)
    const soon = (l) => !l.prochain || Date.parse(l.prochain) - Date.now() <= 7 * 864e5;
    const withMatch = every.filter((l) => l.matchsAVenir > 0 && (soon(l) || l.id === Number(which)));
    const list = withMatch.length ? withMatch : every;
    const isAll = which === "all" || !every.some((l) => l.id === Number(which));
    const current = isAll ? "all" : Number(which);
    const league = isAll ? null : every.find((l) => l.id === current);
    if (!isAll) store.set("league", current);
    if (lastDuels !== current) { duelDay = "all"; lastDuels = current; }
    const byId = new Map(every.map((l) => [l.id, l]));
    const allChip = `<button type="button" class="chip chip-all" data-league="all" aria-pressed="${isAll}" aria-label="Toutes les compétitions">${ico("grid")}<span>Tout</span></button>`;
    const visitor = !session.token;

    view.innerHTML = rail(list, current, allChip, `
      <section class="hero hero-logo">
        <div>
          <p class="kicker">${isAll ? "Toutes les compétitions" : esc(league.nom) + (league.pays ? " · " + esc(league.pays) : "")}</p>
          <h1>Choisis ton camp.</h1>
          <p>${visitor ? `2 matchs offerts chaque jour. <a href="#/compte">Inscris-toi gratuitement</a> pour voir toutes les probabilités.` : "Les probabilités de chaque match. Touche ton camp pour jouer dans l'Arène."}</p>
        </div>
        <img src="duelprono-logo.webp" alt="" width="112" height="112">
      </section>
      <div class="days" id="days" role="group" aria-label="Choisir un jour" hidden></div>
      <div class="list" id="duels"><div class="skel"></div><div class="skel"></div></div>`);

    bindRail((id) => { const h = id === "all" ? "#/" : "#/ligue/" + id; if (location.hash === h || (h === "#/" && !location.hash)) renderDuels(id); else location.hash = h; });

    const box = document.getElementById("duels");
    try {
      const [data, mine] = await Promise.all([api(isAll ? "/upcoming" : `/league-predictions?leagueId=${current}`), getMe()]);
      const preds = (isAll ? data.matchs : data.predictions || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
      if (!preds.length) {
        box.innerHTML = isAll ? `<div class="empty">Aucun duel dans les 7 prochains jours. Choisis une compétition pour voir ses prochains matchs.</div>`
          : data.enPreparation
          ? `<div class="empty">Les données de cette compétition sont en cours de préparation. Reviens dans quelques minutes.</div>`
          : `<div class="empty">Aucun duel programmé pour le moment dans cette compétition.</div>`;
        return;
      }
      // Calendrier : un bouton par jour de match (affiché dès qu'il y a au moins deux jours)
      const keyOf = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
      const counts = new Map();
      for (const p of preds) counts.set(keyOf(p.date), (counts.get(keyOf(p.date)) || 0) + 1);
      if (!counts.has(duelDay)) duelDay = "all";
      const today = keyOf(Date.now());
      const strip = document.getElementById("days");
      const paint = () => {
        strip.hidden = counts.size < 2;
        strip.innerHTML = `<button type="button" class="day-btn" data-day="all" aria-pressed="${duelDay === "all"}"><span>À venir</span><b>${preds.length}</b><i>matchs</i></button>` + [...counts].map(([k, n]) => {
          const d = new Date(k + "T12:00:00");
          return `<button type="button" class="day-btn" data-day="${k}" aria-pressed="${duelDay === k}" aria-label="${esc(fmtDay(d))}, ${n} match${n > 1 ? "s" : ""}"><span>${k === today ? "Auj." : esc(d.toLocaleDateString(I18N.locale, { weekday: "short" }).replace(".", ""))}</span><b>${d.getDate()}</b><i>${n} match${n > 1 ? "s" : ""}</i></button>`;
        }).join("");
        strip.querySelectorAll(".day-btn").forEach((b) => (b.onclick = () => { duelDay = b.dataset.day; paint(); }));
        const on = strip.querySelector('[aria-pressed="true"]');
        if (on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2;
        let lastDay = "", lockCta = false;
        const card = (p, withDay = true) => {
        const day = fmtDay(p.date);
        const head = withDay && day !== lastDay ? `<h2 class="day">${esc(day)}</h2>` : "";
        if (withDay) lastDay = day;
        const locked = !!p.verrouille, D = p.teams.domicile, E = p.teams.exterieur;
        const lid = isAll ? p.leagueId : current, lg = byId.get(lid);
        // Page d'accueil : chaque carte rappelle sa compétition
        const comp = isAll && lg ? `<span class="lg-tag">${lg.logo ? `<img src="${esc(lg.logo)}" alt="" width="18" height="18" data-fallback="">` : ""}${esc(lg.nom)}</span>` : "";
        const duelHref = `#/duel/${lid}/${encodeURIComponent(p.matchId)}`;
        const status = isLive(p.status) ? `<span class="live">En direct</span>` : locked ? `<span class="tag">🔒 Inscrits</span>` : visitor && p.gratuit ? `<span class="tag tag-free">Offert</span>` : `<span class="tag">Fiabilité ${esc(p.donnees?.fiabilite || "—")}</span>`;
        const top = `<div class="duel-top"><span class="time">${esc(fmtTime(p.date))}</span>${comp}<span class="st">${status}</span></div>
              <div class="teams">
                <div class="team">${crest(D)}<b>${esc(D.name)}</b></div>
                <span class="vs">VS</span>
                <div class="team">${crest(E)}<b>${esc(E.name)}</b></div>
              </div>`;
        // Match réservé aux inscrits : une ligne compacte (heure, les deux équipes l'une sous l'autre, cadenas). L'invitation à s'inscrire
        // n'apparaît qu'une fois, au-dessus du premier match réservé (avant : un grand bloc répété sur chaque match).
        if (locked) {
          const cta = lockCta ? "" : `<a class="lock-cta lock-banner" href="#/compte"><span class="lock-ico" aria-hidden="true">🔒</span><span><b>Probabilités réservées aux inscrits</b><small>Inscription gratuite, en 30 secondes</small></span></a>`;
          lockCta = true;
          const lgIco = isAll && lg?.logo ? `<img class="row-lg" src="${esc(lg.logo)}" alt="" width="16" height="16" data-fallback="">` : "";
          return `${cta}${head}
          <a class="duel-row" ${liveAttr(lid, p)} href="#/compte" data-after="${esc(duelHref)}" aria-label="${esc(D.name)} contre ${esc(E.name)}, probabilités réservées aux inscrits">
            <span class="row-time">${esc(fmtTime(p.date))}${lgIco}</span>
            <span class="row-tm row-d">${crest(D, "crest crest-xxs")}<b>${esc(shortName(D.name))}</b></span>
            <span class="row-tm row-e">${crest(E, "crest crest-xxs")}<b>${esc(shortName(E.name))}</b></span>
            <span class="row-end"><span class="vs"></span><span class="st"><span class="row-lock" aria-hidden="true">🔒</span></span></span>
          </a>`;
        }
        const P = p.poisson, href = duelHref;
        return `${head}
          <article class="duel" ${liveAttr(lid, p)}>
            <a class="duel-link" href="${href}" aria-label="${esc(D.name)} contre ${esc(E.name)}, voir l'analyse">
              ${top}
            </a>
            ${picks(p, lid, myPick(mine, lid, p.matchId))}
            <div class="bar" aria-hidden="true"><span style="width:${pct(P.proba1)}%"></span><span style="width:${pct(P.probaN)}%"></span><span style="width:${pct(P.proba2)}%"></span></div>
            <div class="badges">${badges(p)}</div>
            <a class="more" href="${href}">Voir l'analyse complète
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a>
          </article>`;
        };
        const shown = preds.filter((p) => duelDay === "all" || keyOf(p.date) === duelDay);
        // Visiteur, page d'accueil : les 2 matchs offerts du jour passent en tête
        const offered = visitor && isAll && duelDay === "all" ? shown.filter((p) => p.gratuit && !p.verrouille) : [];
        box.innerHTML = (offered.length ? `<h2 class="day day-free">Offert${offered.length > 1 ? "s" : ""} aujourd'hui</h2>` + offered.map((p) => card(p, false)).join("") : "")
          + shown.filter((p) => !offered.includes(p)).map((p) => card(p)).join("");
      };
      paint();
    } catch (e) {
      box.innerHTML = `<div class="error" role="alert">Cette compétition est momentanément indisponible.<br><small>Choisis-en une autre, ou réessaie dans quelques minutes.</small><br><button type="button" id="retry">Réessayer</button></div>`;
      document.getElementById("retry").onclick = () => { cache.clear(); renderDuels(current); };
    }
  }

  // ---------- Écran Analyse ----------
  const ICON = {
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/>',
    split: '<path d="M12 3v18M3 12h6M15 12h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  };
  const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const mini = (t) => crest(t, "crest crest-xs");
  // Paire de pourcentages avec logos : barre partagée en deux
  const pair = (a, ta, b, tb) => `<div class="pair"><span class="pair-side">${mini(ta)}<b class="c1">${pct(a)}%</b></span>
      <div class="pair-bar" aria-hidden="true"><span style="width:${pct(a)}%"></span><span style="width:${pct(b)}%"></span></div>
      <span class="pair-side"><b class="c2">${pct(b)}%</b>${mini(tb)}</span></div>`;
  // Cartons, fautes, hors-jeu et corners des face-à-face (source ESPN). Tout ou rien : le moteur ne les envoie que si chaque match les a.
  // Lisible sans les couleurs : chaque chiffre est écrit à côté de son libellé, du côté de son équipe.
  const H2HX = [["jaunes", "Cartons jaunes"], ["rouges", "Cartons rouges"], ["fautes", "Fautes"], ["horsJeu", "Hors-jeu"], ["corners", "Corners"]];
  // Barre neutre : chiffre de gauche · libellé · chiffre de droite. sw = l'équipe de gauche est celle du match affiché à l'extérieur
  // (chaque équipe garde sa couleur : orange pour l'équipe à domicile du match affiché, bleu pour l'autre ; les chiffres restent écrits)
  const h2hBar = (l, a, b, fmt, sw = false) => {
    const x = Number(a) || 0, y = Number(b) || 0, wa = x + y ? Math.round((100 * x) / (x + y)) : 50;
    return `<div class="cmp"><div class="cmp-h"><b>${esc(fmt(a))}</b><span>${esc(l)}</span><b>${esc(fmt(b))}</b></div><div class="cmp-bar${sw ? " sw" : ""}" aria-hidden="true"><span style="width:${wa}%"></span><span style="width:${100 - wa}%"></span></div></div>`;
  };
  // Sous le score d'un match passé : les mêmes barres, chiffres de l'équipe à domicile de ce match à gauche (comme son nom au-dessus)
  const h2hLine = (s, sw) => (s ? `<div class="h2h-x">${H2HX.filter(([k]) => k !== "rouges" || s.domicile.rouges + s.exterieur.rouges > 0)
    .map(([k, l]) => h2hBar(l, s.domicile[k], s.exterieur[k], (v) => v, sw)).join("")}</div>` : "");
  // Au-dessus des matchs : moyenne par match des deux équipes du match affiché (barres neutres : ni « meilleur » ni « pire »)
  const h2hSummary = (R, D, E) => (R ? `<div class="h2h-sum"><div class="cmp-teams">${mini(D)}<span>Moyenne par match</span>${mini(E)}</div>${H2HX.map(([k, l]) => h2hBar(l, R.domicile[k], R.exterieur[k], dec)).join("")}</div>` : "");
  // Barre de comparaison de statistiques
  const cmp = (label, a, b, fmt = (x) => x, lowerIsBetter = false) => {
    // Barre : la plus longue revient toujours à la meilleure équipe (pour le classement, le plus petit chiffre)
    const va = lowerIsBetter ? 1 / Math.max(0.5, Number(a) || 0.5) : Number(a) || 0;
    const vb = lowerIsBetter ? 1 / Math.max(0.5, Number(b) || 0.5) : Number(b) || 0;
    const wa = Math.round((100 * va) / (va + vb || 1));
    const better = lowerIsBetter ? (a < b ? "a" : a > b ? "b" : "") : (a > b ? "a" : a < b ? "b" : "");
    return `<div class="cmp"><div class="cmp-h"><b class="${better === "a" ? "c1" : ""}">${esc(fmt(a))}</b><span>${esc(label)}</span><b class="${better === "b" ? "c2" : ""}">${esc(fmt(b))}</b></div>
      <div class="cmp-bar" aria-hidden="true"><span style="width:${wa}%"></span><span style="width:${100 - wa}%"></span></div></div>`;
  };
  const tile = (label, value, icon) => `<div class="cell">${icon ? ico(icon) : ""}<small>${esc(label)}</small><b>${value}</b></div>`;

  function scoreGrid(P, D, E) {
    const M = P.matrix || [];
    const max = Math.max(...M.slice(0, 5).flatMap((r) => r.slice(0, 5)));
    let html = `<div class="sgrid" role="table" aria-label="Probabilité de chaque score"><span class="sg-corner">${mini(D)}${mini(E)}</span>`;
    for (let j = 0; j < 5; j++) html += `<span class="sg-h">${j}</span>`;
    for (let i = 0; i < 5; i++) {
      html += `<span class="sg-h">${i}</span>`;
      for (let j = 0; j < 5; j++) {
        const v = M[i]?.[j] || 0, a = max ? v / max : 0;
        const col = i > j ? "255,107,0" : i < j ? "33,150,243" : "255,193,7";
        html += `<span class="sg-c" style="background:rgba(${col},${(0.08 + 0.82 * a).toFixed(2)});color:${a > 0.55 ? "#121212" : "var(--text)"}" title="${i}-${j}">${pct(v)}%</span>`;
      }
    }
    return html + `</div>`;
  }

  // Terrain : profondeur et côté déduits du poste ESPN (méthode PronostiK)
  function pitch(cD, cE) {
    const depth = (q) => { const x = String(q || "").toUpperCase(); if (x === "G" || x === "GK") return 0; if (/WB$/.test(x)) return 1.5; if (/^(CD|SW)|B$|^CB/.test(x)) return 1; if (/^DM|^CDM/.test(x)) return 2; if (/^AM|^CAM/.test(x)) return 4; if (/M/.test(x)) return 3; if (/W$/.test(x)) return 4.5; return 5; };
    const lat = (q) => { const x = String(q || "").toUpperCase(); if (/-L$/.test(x)) return -1; if (/-R$/.test(x)) return 1; if (/^L/.test(x)) return -2; if (/^R/.test(x)) return 2; return 0; };
    const last = (n) => String(n).replace(/^[A-ZÀ-Ý]\.\s*/, "");
    const half = (c, top, cls) => {
      if (!c) return "";
      const pl = c.xi.map(([n, nom, q], i) => ({ n, nom, d: depth(q), s: lat(q), i })).sort((a, b) => a.d - b.d || a.i - b.i);
      const gk = pl.filter((x) => x.d === 0).slice(0, 1), rest = pl.filter((x) => !gk.includes(x));
      let counts = String(c.f || "").split("-").map(Number).filter((v) => v > 0);
      if (counts.reduce((a, b) => a + b, 0) !== rest.length) { const g = {}; rest.forEach((x) => (g[x.d] = (g[x.d] || 0) + 1)); counts = Object.keys(g).sort((a, b) => a - b).map((k) => g[k]); }
      const lines = [gk]; let k = 0; for (const n of counts) { lines.push(rest.slice(k, k + n)); k += n; }
      const L = lines.length;
      return lines.map((line, li) => {
        const dy = li === 0 ? 4.5 : 14 + (li - 1) * (29 / Math.max(1, L - 2)), y = top ? dy : 100 - dy;
        return line.sort((a, b) => (top ? b.s - a.s : a.s - b.s)).map((x, j) => `<span class="pl ${cls}" style="left:${((100 * (j + 1)) / (line.length + 1)).toFixed(1)}%;top:${y.toFixed(1)}%"><span class="pl-n">${esc(x.n)}</span><span class="pl-name">${esc(last(x.nom))}</span></span>`).join("");
      }).join("");
    };
    return `<div class="pitch"><div class="pt-box t"></div><div class="pt-box b"></div><div class="pt-mid"></div><div class="pt-circle"></div>${half(cD, true, "home")}${half(cE, false, "away")}</div>`;
  }

  // Sous le nom de l'équipe : sa place au classement (dans son groupe pour les sélections)
  // ---------- Onglet « Analyse » : tout en graphiques (aucun appel en plus, données déjà reçues) ----------
  // Couleurs : orange = équipe à domicile, bleu = équipe à l'extérieur, jaune = nul. Chaque chiffre a aussi son logo,
  // sa lettre ou un trait différent (plein / pointillé) : lisible sans distinguer les couleurs.
  const A_COL = { D: "var(--orange)", N: "var(--gold)", E: "var(--blue)" };
  const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
  // Anneau 1 / N / 2 : trois arcs proportionnels aux probabilités, le favori au centre
  function aDonut(P, D, E) {
    const v = [["D", P.proba1], ["N", P.probaN], ["E", P.proba2]], r = 46, C = 2 * Math.PI * r;
    let off = 0;
    const arcs = v.map(([k, x]) => { const len = Math.max(0, C * (x || 0) - 3); const s = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${A_COL[k]}" stroke-width="16" stroke-dasharray="${len.toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" transform="rotate(-90 60 60)"/>`; off += C * (x || 0); return s; }).join("");
    const fav = v.reduce((a, b) => ((b[1] || 0) > (a[1] || 0) ? b : a));
    const center = fav[0] === "N" ? `<span class="nul-ico" aria-hidden="true">=</span>` : crest(fav[0] === "D" ? D : E, "crest crest-sm");
    return `<div class="a-donut"><svg viewBox="0 0 120 120" aria-hidden="true">${arcs}</svg><div class="a-donut-c">${center}<b>${pct(fav[1])}%</b></div></div>`;
  }
  // Petite jauge circulaire (pourcentage ou valeur rapportée à un maximum)
  const aRing = (frac, big, label, col = "var(--gold)") => {
    const r = 26, C = 2 * Math.PI * r, f = clamp01(frac);
    return `<div class="a-ring"><div class="a-ring-g"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--line)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><b>${big}</b></div><small>${esc(label)}</small></div>`;
  };
  // Forme : une colonne par match (du plus ancien au plus récent), vers le haut = victoire, vers le bas = défaite,
  // hauteur = écart de buts. Lettre V / N / D sur chaque colonne.
  function aForm(t, RL) {
    const s = t.stats;
    if (!s) return "";
    // Cases comme dans l'onglet Stats : lettre V / N / D, logo de l'adversaire, score (du plus récent au plus ancien)
    const cols = s.formeDetail.map((f) => `<span class="fpill ${f.r}" title="${esc(f.domicile ? "Contre " : "À ")}${esc(f.adversaire)} : ${esc(f.score)}"><i class="fl" aria-hidden="true">${RL[f.r] || ""}</i>${crest({ name: f.adversaire, logo: f.logo }, "crest crest-xs")}<em>${esc(f.score.replace("-", "–"))}</em></span>`).join("");
    return `<div class="a-form"><div class="a-form-h">${mini(t)}<b>${esc(t.name)}</b></div><div class="a-form-row"><div class="pills">${cols}</div>${aRing(s.pointsForme / 15, `${s.pointsForme}<small>/15</small>`, "Points")}</div></div>`;
  }
  // Profil des deux équipes : radar à 5 axes (0 au centre, 100 au bord). Domicile = trait plein, extérieur = pointillés.
  const A_AXES = [
    ["Attaque", (s) => s.butsMarquesParMatch / 2.5],
    ["Défense", (s) => 1 - s.butsEncaissesParMatch / 2.5],
    ["Forme", (s) => s.pointsForme / 15],
    ["Victoires", (s) => s.victoires / s.matchs],
    ["Sans encaisser", (s) => s.pctCleanSheet / 100],
  ];
  function aRadar(SD, SE) {
    const cx = 170, cy = 116, R = 80, n = A_AXES.length;
    const pt = (i, f) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + R * f * Math.cos(a), cy + R * f * Math.sin(a)]; };
    const poly = (f) => A_AXES.map((_, i) => pt(i, f).map((x) => x.toFixed(1)).join(",")).join(" ");
    const grid = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${poly(f)}" fill="none" stroke="var(--line)" stroke-width="1"/>`).join("")
      + A_AXES.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`; }).join("");
    const team = (s, col, dash) => {
      const ps = A_AXES.map(([, fn], i) => pt(i, Math.max(0.06, clamp01(fn(s)))));
      return `<polygon points="${ps.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")}" fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"${dash ? ' stroke-dasharray="6 4"' : ""}/>` + ps.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${col}"/>`).join("");
    };
    const labels = A_AXES.map(([l], i) => { const [x, y] = pt(i, 1.2); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${Math.abs(x - cx) < 5 ? "middle" : x > cx ? "start" : "end"}">${esc(l)}</text>`; }).join("");
    return `<svg class="a-radar" viewBox="0 0 340 228" aria-hidden="true">${grid}${team(SE, "var(--blue)", true)}${team(SD, "var(--orange)", false)}${labels}</svg>`;
  }
  // Barres horizontales sur une même échelle (buts, xG)
  const aBar = (label, v, max, col, ghost) => `<div class="a-hb"><small>${esc(label)}</small><div class="a-hb-t"><span class="${ghost ? "ghost" : ""}" style="width:${Math.round(100 * clamp01(v / max))}%;--c:${col}"></span></div><b>${esc(dec(v))}</b></div>`;
  function aGoals(t, s, col, venue) {
    const vs = venue === "D" ? s.domicile : s.exterieur, max = 3;
    return `<div class="a-goals"><div class="a-form-h">${mini(t)}<b>${esc(t.name)}</b></div>
      ${aBar("Marqués", s.butsMarquesParMatch, max, col)}${aBar("Encaissés", s.butsEncaissesParMatch, max, col, true)}
      ${vs ? `<div class="a-sub">${esc(venue === "D" ? "À domicile" : "À l'extérieur")}</div>${aBar("Marqués", vs.butsMarques, max, col)}${aBar("Encaissés", vs.butsEncaisses, max, col, true)}` : ""}
      <div class="a-xg" data-xg="${venue}"></div></div>`;
  }
  // Classement : les deux équipes placées sur la même règle (1er à gauche, dernier à droite)
  function aTable(D, E, size) {
    const cD = D.classement, cE = E.classement;
    if (!cD || !cE || cD.groupe || cE.groupe || !(size >= 4)) return "";
    const x = (r) => (100 * (r - 1)) / (size - 1);
    const mark = (t, c, cls) => `<div class="a-tk ${cls}" style="left:${x(c.rang).toFixed(1)}%">${mini(t)}<b>${c.rang}<sup>${c.rang === 1 ? "er" : "e"}</sup></b><small>${c.points} pts</small></div>`;
    return `<section class="panel"><h2>${ico("trophy")}Classement</h2>
      <div class="a-track">${mark(D, cD, "top")}<div class="a-line"><span class="a-zone"></span></div>${mark(E, cE, "bot")}</div>
      <div class="a-track-l"><span>1<sup>er</sup></span><span>${size}<sup>e</sup></span></div>
</section>`;
  }
  // ---------- Points clés et Force / Faiblesse ----------
  // Le moteur envoie des faits chiffrés (p.analyse) ; ici on écrit la phrase, en français ou en anglais.
  // Forme « Équipe · fait » : pas d'accord à faire, et chaque phrase se vérifie dans les autres onglets.
  const KP_EN = I18N.lang === "en";
  const kpOrd = (n) => (I18N.ord ? I18N.ord(n) : `${n}th`);
  const kpN = (n, fr1, frN, en1, enN) => `${n} ${KP_EN ? (n === 1 ? en1 : enN) : n === 1 ? fr1 : frN}`;
  const kpRank = (r) => (KP_EN ? kpOrd(r) : `${r}${r === 1 ? "er" : "e"}`);
  const kpMatches = (n) => kpN(n, "match", "matchs", "match", "matches");
  const kpGoals = (n) => kpN(n, "but", "buts", "goal", "goals");
  const kpWDL = (v) => (KP_EN ? [`${v.v} W`, `${v.n} D`, v.d != null ? `${v.d} L` : ""] : [`${v.v} V`, `${v.n} N`, v.d != null ? `${v.d} D` : ""]).filter(Boolean).join(", ");
  const KP = {
    s_unbeaten: ["🔥", (v) => (KP_EN ? `unbeaten in ${kpMatches(v.n)}` : `invaincu depuis ${kpMatches(v.n)}`)],
    s_win: ["🔥", (v) => (KP_EN ? `${v.n} wins in a row` : `${v.n} victoires de suite`)],
    s_winless: ["🧊", (v) => (KP_EN ? `no win in ${kpMatches(v.n)}` : `sans victoire depuis ${kpMatches(v.n)}`)],
    s_loss: ["🧊", (v) => (KP_EN ? `${v.n} defeats in a row` : `${v.n} défaites de suite`)],
    l5_win: ["🔥", (v) => (KP_EN ? `${v.n} wins in the last 5 matches` : `${v.n} victoires sur les 5 derniers matchs`)],
    l5_loss: ["🧊", (v) => (KP_EN ? `${v.n} defeats in the last 5 matches` : `${v.n} défaites sur les 5 derniers matchs`)],
    l5_noscore: ["🚫", (v) => (v.n === 5 ? (KP_EN ? `no goal scored in the last 5 matches` : `aucun but marqué lors des 5 derniers matchs`) : KP_EN ? `failed to score in ${v.n} of the last 5 matches` : `n'a pas marqué dans ${v.n} des 5 derniers matchs`)],
    l5_cs: ["🛡️", (v) => (KP_EN ? `no goal conceded in ${v.n} of the last 5 matches` : `aucun but encaissé dans ${v.n} des 5 derniers matchs`)],
    s_scored: ["⚽", (v) => (KP_EN ? `has scored in each of the last ${kpMatches(v.n)}` : `a marqué lors de chacun des ${kpMatches(v.n)} derniers`)],
    rk_first: ["🏆", (v) => (KP_EN ? `top of the table (${v.pts} pts)` : `leader du championnat (${v.pts} pts)`)],
    rk_last: ["⚠️", (v) => (KP_EN ? `bottom of the table (${v.pts} pts)` : `dernier du championnat (${v.pts} pts)`)],
    rk_nowin: ["⚠️", (v) => (KP_EN ? `the only team still without a win (${kpMatches(v.j)})` : `seule équipe encore sans victoire (${kpMatches(v.j)})`)],
    rk_unbeaten_only: ["🏆", (v) => (KP_EN ? `the only unbeaten team this season (${kpWDL(v)})` : `seule équipe invaincue cette saison (${kpWDL(v)})`)],
    rk_unbeaten: ["🏆", (v) => (KP_EN ? `unbeaten this season (${kpWDL(v)})` : `invaincu cette saison (${kpWDL(v)})`)],
    att_best: ["⚽", (v) => (KP_EN ? `${v.r === 1 ? "best" : `${kpOrd(v.r)} best`} attack in the league (${kpGoals(v.b)} in ${kpMatches(v.j)})` : `${v.r === 1 ? "meilleure" : `${v.r}e meilleure`} attaque du championnat (${kpGoals(v.b)} en ${kpMatches(v.j)})`)],
    att_worst: ["🚫", (v) => (KP_EN ? `weakest attack in the league (${kpGoals(v.b)} in ${kpMatches(v.j)})` : `attaque la plus faible du championnat (${kpGoals(v.b)} en ${kpMatches(v.j)})`)],
    def_best: ["🛡️", (v) => (KP_EN ? `${v.r === 1 ? "best" : `${kpOrd(v.r)} best`} defence in the league (${kpGoals(v.b)} conceded in ${kpMatches(v.j)})` : `${v.r === 1 ? "meilleure" : `${v.r}e meilleure`} défense du championnat (${kpGoals(v.b)} encaissé${v.b === 1 ? "" : "s"} en ${kpMatches(v.j)})`)],
    def_worst: ["🥅", (v) => (KP_EN ? `leakiest defence in the league (${kpGoals(v.b)} conceded in ${kpMatches(v.j)})` : `défense la plus faible du championnat (${kpGoals(v.b)} encaissé${v.b === 1 ? "" : "s"} en ${kpMatches(v.j)})`)],
    h_allwin: ["🏠", (v) => (KP_EN ? `won all ${v.j} home matches this season` : `${v.j} victoires en ${v.j} matchs à domicile cette saison`)],
    h_unbeaten: ["🏠", (v) => (KP_EN ? `unbeaten at home this season (${kpWDL(v)})` : `invaincu à domicile cette saison (${kpWDL(v)})`)],
    h_nowin: ["🏠", (v) => (KP_EN ? `no home win this season (${kpMatches(v.j)})` : `aucune victoire à domicile cette saison (${kpMatches(v.j)})`)],
    a_allwin: ["✈️", (v) => (KP_EN ? `won all ${v.j} away matches this season` : `${v.j} victoires en ${v.j} matchs à l'extérieur cette saison`)],
    a_unbeaten: ["✈️", (v) => (KP_EN ? `unbeaten away this season (${kpWDL(v)})` : `invaincu à l'extérieur cette saison (${kpWDL(v)})`)],
    a_nowin: ["✈️", (v) => (KP_EN ? `no away win this season (${kpMatches(v.j)})` : `aucune victoire à l'extérieur cette saison (${kpMatches(v.j)})`)],
    h2h_win: ["🤝", (v) => (KP_EN ? `won the last ${v.n} meetings` : `a gagné les ${v.n} derniers face-à-face`)],
    h2h_unb: ["🤝", (v) => (KP_EN ? `unbeaten in the last ${v.n} meetings` : `n'a perdu aucun des ${v.n} derniers face-à-face`)],
  };
  const KP_ASPECT = {
    att: (v) => (KP_EN ? `attack (${kpRank(v.r)}, ${dec(v.m)} goals per match)` : `l'attaque (${kpRank(v.r)}, ${dec(v.m)} but${v.m >= 2 ? "s" : ""} par match)`),
    def: (v) => (KP_EN ? `defence (${kpRank(v.r)}, ${dec(v.m)} conceded per match)` : `la défense (${kpRank(v.r)}, ${dec(v.m)} but${v.m >= 2 ? "s" : ""} encaissé${v.m >= 2 ? "s" : ""} par match)`),
    home: (v) => (KP_EN ? `at home (${kpWDL(v)})` : `à domicile (${kpWDL(v)})`),
    away: (v) => (KP_EN ? `away (${kpWDL(v)})` : `à l'extérieur (${kpWDL(v)})`),
    form: (v) => (KP_EN ? `form (${v.p} pts out of 15 in the last 5 matches)` : `la forme (${v.p} pts sur 15 lors des 5 derniers matchs)`),
  };
  const kpItem = (f, D, E) => { const d = KP[f.k], t = f.s === "D" ? D : E; return d ? `<li><span class="kp-i" aria-hidden="true">${d[0]}</span>${mini(t)}<span><b>${esc(t.name)}</b> · ${esc(d[1](f.v))}</span></li>` : ""; };
  function kpPanel(p, D, E) {
    const a = p.analyse || {}, pts = (a.points || []).filter((f) => KP[f.k]), fo = a.forces || {};
    const row = (t, x) => {
      if (!x) return "";
      const line = (cls, sym, lab, z) => (z && KP_ASPECT[z.k] ? `<div class="kp-fw ${cls}"><span class="kp-s" aria-hidden="true">${sym}</span><span><em>${lab}</em> ${esc(KP_ASPECT[z.k](z.v))}</span></div>` : "");
      return `<div class="kp-team"><div class="kp-th">${mini(t)}<b>${esc(t.name)}</b></div>${line("f", "+", KP_EN ? "Strength:" : "Force :", x.f)}${line("w", "−", KP_EN ? "Weakness:" : "Faiblesse :", x.w)}</div>`;
    };
    const fw = row(D, fo.D) + row(E, fo.E);
    return `<section class="panel kp" id="kp-panel"${pts.length || fw ? "" : " hidden"}><h2>${ico("bolt")}Points clés</h2>
      <ul class="kp-list" id="kp-list">${pts.map((f) => kpItem(f, D, E)).join("")}</ul>
      ${fw ? `<div class="kp-fws">${fw}</div>` : ""}
    </section>`;
  }
  // Face-à-face (arrivent avec les détails du match) : un point clé si une équipe a tout gagné ou n'a jamais perdu (3 duels ou plus)
  function kpH2H(h, D, E) {
    const list = document.getElementById("kp-list");
    if (!list || h.length < 3 || list.children.length >= 5) return;
    for (const [s, me, other] of [["D", "domicile", "exterieur"], ["E", "exterieur", "domicile"]]) {
      const w = h.filter((m) => m.vainqueur === me).length, l = h.filter((m) => m.vainqueur === other).length;
      const f = w === h.length ? { k: "h2h_win", s, v: { n: h.length } } : l === 0 && w > 0 ? { k: "h2h_unb", s, v: { n: h.length } } : null;
      if (f) { list.insertAdjacentHTML("beforeend", kpItem(f, D, E)); document.getElementById("kp-panel").hidden = false; return; }
    }
  }
  function analyseTab(p, D, E, P, size) {
    const RL = I18N.lang === "en" ? { V: "W", N: "D", D: "L" } : { V: "V", N: "N", D: "D" };
    const SD = D.stats, SE = E.stats, L = p.lambdas || {};
    const top = (P.scoresExacts || []).slice(0, 3), tmax = Math.max(...top.map((x) => x.proba), 0.01);
    const leg = (t, k, x) => `<div class="a-leg"><i style="background:${A_COL[k]}" aria-hidden="true"></i>${t ? mini(t) : `<span class="nul-ico" aria-hidden="true">=</span>`}<span class="a-leg-n">${t ? esc(t.name) : "Nul"}</span><b>${pct(x)}%</b></div>`;
    return `${kpPanel(p, D, E)}
      <section class="panel"><h2>${ico("trophy")}Probabilités de victoire</h2>
        <div class="a-who">${aDonut(P, D, E)}<div class="a-legs">${leg(D, "D", P.proba1)}${leg(null, "N", P.probaN)}${leg(E, "E", P.proba2)}</div></div>
        ${top.length ? `<h3>${ico("grid")}Scores les plus probables</h3><div class="a-scores">${top.map((x, i) => `<div class="a-sc${i === 0 ? " best" : ""}"><small>${pct(x.proba)}%</small><span style="height:${Math.round(18 + 52 * (x.proba / tmax))}px"></span><b>${x.dom} – ${x.ext}</b></div>`).join("")}</div>` : ""}
      </section>
      <section class="panel"><h2>${ico("ball")}Les buts du match</h2>
        <div class="a-rings">
          ${aRing(P.probaOver25, `${pct(P.probaOver25)}%`, "3 buts ou plus")}
          ${aRing(P.probaBTTS, `${pct(P.probaBTTS)}%`, "Les deux marquent")}
          ${aRing((L.lambdaDom + L.lambdaExt) / 5, dec(L.lambdaDom + L.lambdaExt), "Total attendu")}
          ${aRing(1 - (P.matrix?.[0]?.[0] || 0), `${pct(1 - (P.matrix?.[0]?.[0] || 0))}%`, "Au moins un but")}
        </div>
        <div class="a-split"><span>${mini(D)}<b class="c1">${dec(L.lambdaDom)}</b></span><div class="pair-bar" aria-hidden="true"><span style="width:${Math.round((100 * L.lambdaDom) / (L.lambdaDom + L.lambdaExt || 1))}%"></span><span style="width:${100 - Math.round((100 * L.lambdaDom) / (L.lambdaDom + L.lambdaExt || 1))}%"></span></div><span><b class="c2">${dec(L.lambdaExt)}</b>${mini(E)}</span></div>
        <p class="note">Buts attendus pour chaque équipe.</p>
      </section>
      ${SD && SE ? `<section class="panel"><h2>${ico("target")}Profil des équipes</h2>
        ${aRadar(SD, SE)}
        <div class="a-key"><span><i class="solid" aria-hidden="true"></i>${mini(D)}${esc(D.name)}</span><span><i class="dash" aria-hidden="true"></i>${mini(E)}${esc(E.name)}</span></div>
        <p class="note">Plus la forme est grande, meilleure est l'équipe sur ce point (saison en cours).</p>
      </section>` : ""}
      ${SD || SE ? `<section class="panel"><h2>${ico("bolt")}Forme · 5 derniers matchs</h2>${aForm(D, RL)}${aForm(E, RL)}
        <div class="legend"><span class="lg V" aria-hidden="true">${RL.V}</span>Victoire<span class="lg N" aria-hidden="true">${RL.N}</span>Nul<span class="lg D" aria-hidden="true">${RL.D}</span>Défaite</div>
</section>` : ""}
      ${SD && SE ? `<section class="panel"><h2>${ico("ball")}Buts par match</h2><div class="a-goals2">${aGoals(D, SD, "var(--orange)", "D")}${aGoals(E, SE, "var(--blue)", "E")}</div>
        <p class="note">Barre pleine : buts marqués. Barre hachurée : buts encaissés.</p><div id="a-xg-note"></div></section>` : ""}
      ${aTable(D, E, size)}
      <section class="panel" id="a-h2h-panel" hidden><h2>${ico("split")}Face-à-face</h2><div id="a-h2h"></div></section>`;
  }
  // Remplit les parties qui arrivent avec les détails du match (xG, face-à-face)
  function analyseFill(md, D, E) {
    const xd = md.stats?.domicile?.xg, xe = md.stats?.exterieur?.xg;
    if (xd && xe) {
      const put = (k, x, col) => { const el = document.querySelector(`.a-xg[data-xg="${k}"]`); if (el) el.innerHTML = `<div class="a-sub">xG</div>${aBar("Créés", x.pour, 3, col)}${aBar("Concédés", x.contre, 3, col, true)}`; };
      put("D", xd, "var(--orange)"); put("E", xe, "var(--blue)");
      const n = document.getElementById("a-xg-note"); if (n) n.innerHTML = `<p class="note">xG : moyenne sur les ${Math.min(xd.n, xe.n)} derniers matchs · ${esc(xd.src || "Soccer Data")}</p>`;
    }
    const h = md.h2h || [], box = document.getElementById("a-h2h");
    kpH2H(h, D, E);
    if (!h.length || !box) return;
    const w = { domicile: 0, nul: 0, exterieur: 0 };
    let buts = 0;
    for (const m of h) { w[m.vainqueur] = (w[m.vainqueur] || 0) + 1; buts += (Number(m.butsDomicile) || 0) + (Number(m.butsExterieur) || 0); }
    const seg = (n, k) => (n ? `<span style="flex:${n};background:${A_COL[k]}"><b>${n}</b></span>` : "");
    box.innerHTML = `<div class="a-h2h-h">${mini(D)}<span>${h.length}</span>${mini(E)}</div>
      <div class="a-stack" aria-hidden="true">${seg(w.domicile, "D")}${seg(w.nul, "N")}${seg(w.exterieur, "E")}</div>
      <div class="a-h2h-l"><span><b class="c1">${w.domicile}</b> ${mini(D)}</span><span><span class="nul-ico" aria-hidden="true">=</span> <b class="cN">${w.nul}</b></span><span>${mini(E)} <b class="c2">${w.exterieur}</b></span></div>
      <div class="a-rings a-rings-1">${aRing(buts / h.length / 5, dec(buts / h.length), "Buts par match")}</div>
      ${h2hSummary(md.h2hResume, D, E)}`;
    document.getElementById("a-h2h-panel").hidden = false;
  }

  // ---------- Onglet Classement (13/12/2026, idée de Kay) ----------
  // Championnat : tableau complet, les deux équipes surlignées. Coupe d'Europe : le championnat de chaque club. Sélections : le groupe.
  function standTable(rows, hi, title, logo, maj) {
    const isHi = (r) => hi.some((h) => h && (String(h.id) === String(r.id) || h.rang === r.rang && h.nom === r.nom));
    const sign = (x) => (x > 0 ? "+" + x : String(x));
    return `<section class="panel st-panel"><h2>${logo ? `<img class="st-lg" src="${esc(logo)}" alt="" loading="lazy">` : ico("trophy")}${esc(title)}</h2>
      <div class="st-wrap"><table class="st"><thead><tr><th>#</th><th class="st-team">Équipe</th>${(I18N.lang === "en" ? ["P", "W", "D", "L", "Goals", "GD", "Pts"] : ["J", "G", "N", "P", "Buts", "Diff", "Pts"]).map((h, i) => `<th translate="no"${i === 5 ? ' class="st-diff"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>
      ${rows.map((r) => `<tr${isHi(r) ? ' class="hi"' : ""}><td>${r.rang}</td><td class="st-team">${r.logo ? `<img src="${esc(r.logo)}" alt="" loading="lazy">` : ""}<span>${esc(r.nom)}</span></td><td>${r.joues}</td><td>${r.v}</td><td>${r.n}</td><td>${r.d}</td><td class="st-buts">${r.bp != null ? `${r.bp}:${r.bc}` : "—"}</td><td class="st-diff">${sign(r.diff)}</td><td><b>${r.points}</b></td></tr>`).join("")}
      </tbody></table></div>${stNote(rows, maj)}</section>`;
  }
  // Sous le classement : nombre de journées et date du dernier résultat intégré (pour savoir si c'est à jour)
  function stNote(rows, maj) {
    // journée = nombre de matchs joués par la majorité des équipes (les matchs en retard ne la font pas avancer)
    const cnt = {}; for (const r of rows) if (r.joues) cnt[r.joues] = (cnt[r.joues] || 0) + 1;
    const j = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] || 0), t = maj ? new Date(maj) : null;
    if (!j && !t) return "";
    const when = t && !isNaN(t) ? `${t.toLocaleDateString(I18N.locale, { day: "numeric", month: "short" })} ${t.toLocaleTimeString(I18N.locale, { hour: "2-digit", minute: "2-digit" })}` : "";
    return `<p class="note st-note">${j ? `Après ${j} journée${j > 1 ? "s" : ""}` : ""}${j && when ? " · " : ""}${when ? `derniers résultats intégrés le ${esc(when)}` : ""}</p>`;
  }
  async function fillStandings(leagueId, data, p, D, E, lg) {
    const box = document.getElementById("standings");
    if (!box || box.dataset.done) return;
    box.dataset.done = "1";
    const none = (msg) => `<section class="panel"><p class="note">${esc(msg)}</p></section>`;
    if (p.groupe?.length) { box.innerHTML = standTable(p.groupe, [D, E], "Classement du groupe", lg?.logo); return; }
    if (Number(leagueId) === 5) { box.innerHTML = none("Pas de classement de groupe pour ce match."); return; }
    if (!lg?.coupe && data.classement?.length) { box.innerHTML = standTable(data.classement, [D, E], lg?.nom || "Classement", lg?.logo, data.modele?.donneesMisesAJour); return; }
    // Coupe : le championnat de chaque club
    let all = []; try { all = (await api("/leagues", 300000)).competitions || []; } catch { /* noms sans logo */ }
    const parts = await Promise.all([D, E].map(async (t) => {
      const c = t.championnat;
      if (!c) return none(`${t.name} : championnat non suivi par Duel Prono.`);
      try {
        const d = await api(`/league-predictions?leagueId=${c.id}`, 300000), L = all.find((x) => x.id === c.id);
        const me = (d.classement || []).find((r) => r.rang === c.rang && r.points === c.points);
        return d.classement?.length ? standTable(d.classement, [me], L?.nom || "Championnat", L?.logo, d.modele?.donneesMisesAJour) : none(`${t.name} : classement indisponible.`);
      } catch { return none(`${t.name} : classement indisponible.`); }
    }));
    box.innerHTML = parts.join("");
  }

  // En coupe nationale, « classement » est celui de la coupe (sans intérêt) : on montre la place dans le championnat du club
  const rankLabel = (t, coupe = false) => {
    const nom = t.championnat?.rang ? (leagues || []).find((l) => l.id === t.championnat.id)?.nom : "";
    if (t.championnat || coupe) return nom ? `${t.championnat.rang}${t.championnat.rang === 1 ? "er" : "e"} en ${nom}` : "";
    return t.classement ? `${t.classement.rang}${t.classement.rang === 1 ? "er" : "e"} ${t.classement.groupe ? "du groupe" : "au classement"}` : "";
  };
  async function renderDuel(leagueId, matchId) {
    setTab("duels");
    view.innerHTML = `<div class="list"><div class="skel"></div><div class="skel"></div></div>`;
    let data, mine;
    try { [data, mine] = await Promise.all([api(`/league-predictions?leagueId=${leagueId}`), getMe()]); } catch (e) { return errorBox(e.message, () => renderDuel(leagueId, matchId)); }
    const p = (data.predictions || []).find((x) => String(x.matchId) === String(matchId));
    const list = await getLeagues();
    const lg = list.find((l) => l.id === Number(leagueId));
    if (!p) {
      view.innerHTML = `<div class="empty">Ce duel n'est plus à l'affiche (il est peut-être terminé : regarde le Verdict).<br><button type="button" onclick="location.hash='#/'">Retour aux duels</button></div>`;
      return;
    }
    if (p.verrouille) {
      const D = p.teams.domicile, E = p.teams.exterieur, here = `#/duel/${leagueId}/${encodeURIComponent(matchId)}`;
      view.innerHTML = `
        <div class="back"><a href="#/ligue/${esc(leagueId)}" aria-label="Retour aux duels"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>${esc(lg?.nom || "")}</span></div>
        <section class="match-hero" ${liveAttr(leagueId, p)}>
          <div class="team">${crest(D, "crest crest-lg")}<b>${esc(D.name)}</b></div>
          <div class="kickoff">${isLive(p.status) ? `<span class="live">En direct</span>` : `<strong>${esc(fmtTime(p.date))}</strong>`}<span>${esc(fmtDay(p.date))}</span></div>
          <div class="team">${crest(E, "crest crest-lg")}<b>${esc(E.name)}</b></div>
        </section>
        ${defiBanner(leagueId, p) ? `<section class="panel">${defiBanner(leagueId, p)}</section>` : ""}
        <section class="panel cta-panel lock-panel">
          <h2>${ico("shield")}Analyse réservée aux inscrits</h2>
          <p class="note">Probabilités, statistiques, compositions et face-à-face : tout est gratuit, il suffit de créer un compte. Chaque jour, 2 matchs restent offerts à tous.</p>
          <a class="cta" href="#/compte" data-after="${esc(here)}">Créer mon compte gratuit</a>
        </section>`;
      return;
    }
    const P = p.poisson, D = p.teams.domicile, E = p.teams.exterieur;
    const isNat = Number(leagueId) === 5;

    const marches = `
      <section class="panel">
        <h2>${ico("trophy")}Résultat</h2>
        <div class="probs probs-lg">
          <div>${mini(D)}<b class="c1">${pct(P.proba1)}%</b><small>Victoire</small></div>
          <div><span class="nul-ico" aria-hidden="true">=</span><b class="cN">${pct(P.probaN)}%</b><small>Match nul</small></div>
          <div>${mini(E)}<b class="c2">${pct(P.proba2)}%</b><small>Victoire</small></div>
        </div>
        <div class="bar" aria-hidden="true" style="height:8px"><span style="width:${pct(P.proba1)}%"></span><span style="width:${pct(P.probaN)}%"></span><span style="width:${pct(P.proba2)}%"></span></div>
        <div class="badges">${badges(p)}</div>
      </section>
      <section class="panel">
        <h2>${ico("split")}Victoire ou nul</h2>
        <div class="grid3"><div class="cell">${mini(D)}<small>Victoire ou nul</small><b>${pct(P.proba1X)}%</b></div><div class="cell">${mini(E)}<small>Victoire ou nul</small><b>${pct(P.probaX2)}%</b></div><div class="cell"><span class="nul-ico" aria-hidden="true">≠</span><small>Pas de match nul</small><b>${pct(P.proba12)}%</b></div></div>
        <h3>${ico("shield")}Remboursé si nul</h3>${pair(P.rembourseSiNul?.dom, D, P.rembourseSiNul?.ext, E)}
        <h3>${ico("clock")}Mi-temps</h3>
        <div class="probs">
          <div>${mini(D)}<b class="c1">${pct(P.miTemps?.proba1)}%</b></div>
          <div><span class="nul-ico" aria-hidden="true">=</span><b class="cN">${pct(P.miTemps?.probaN)}%</b></div>
          <div>${mini(E)}<b class="c2">${pct(P.miTemps?.proba2)}%</b></div>
        </div>
      </section>
      <section class="panel">
        <h2>${ico("ball")}Buts</h2>
        <div class="grid2">${tile("Buts attendus", `${dec(p.lambdas.lambdaDom)} – ${dec(p.lambdas.lambdaExt)}`, "target")}${tile("Total attendu", dec(p.lambdas.lambdaDom + p.lambdas.lambdaExt), "ball")}</div>
        <div class="grid3">${tile("2 buts ou +", pct(P.probaOver15) + "%")}${tile("3 buts ou +", pct(P.probaOver25) + "%")}${tile("4 buts ou +", pct(P.probaOver35) + "%")}</div>
        <h3>Les deux équipes marquent</h3>
        <div class="pair"><span class="pair-side"><b class="c1">Oui ${pct(P.probaBTTS)}%</b></span><div class="pair-bar" aria-hidden="true"><span style="width:${pct(P.probaBTTS)}%"></span><span style="width:${pct(P.probaNoBTTS)}%"></span></div><span class="pair-side"><b class="c2">Non ${pct(P.probaNoBTTS)}%</b></span></div>
        <h3>Buts par équipe</h3>
        <div class="teamgoals">
          <div>${mini(D)}<span><small>1 but ou +</small><b>${pct(P.butsDomicile?.plus05)}%</b></span><span><small>2 buts ou +</small><b>${pct(P.butsDomicile?.plus15)}%</b></span></div>
          <div>${mini(E)}<span><small>1 but ou +</small><b>${pct(P.butsExterieur?.plus05)}%</b></span><span><small>2 buts ou +</small><b>${pct(P.butsExterieur?.plus15)}%</b></span></div>
        </div>
      </section>
      <section class="panel">
        <h2>${ico("bolt")}Victoire et plus</h2>
        <div class="vrows">
          <div class="vrow"><span>Victoire sans encaisser</span>${mini(D)}<b class="c1">${pct(P.victoireSansEncaisser?.dom)}%</b>${mini(E)}<b class="c2">${pct(P.victoireSansEncaisser?.ext)}%</b></div>
          <div class="vrow"><span>Victoire + les deux marquent</span>${mini(D)}<b class="c1">${pct(P.victoireEtBTTS?.dom)}%</b>${mini(E)}<b class="c2">${pct(P.victoireEtBTTS?.ext)}%</b></div>
          <div class="vrow"><span>Victoire par 2 buts ou +</span>${mini(D)}<b class="c1">${pct(P.victoireDe2ButsOuPlus?.dom)}%</b>${mini(E)}<b class="c2">${pct(P.victoireDe2ButsOuPlus?.ext)}%</b></div>
        </div>
      </section>
      <section class="panel">
        <h2>${ico("grid")}Scores exacts</h2>
        <div class="topscores">${(P.scoresExacts || []).slice(0, 3).map((x, i) => `<span class="ts${i === 0 ? " best" : ""}"><b>${x.dom} – ${x.ext}</b><small>${pct(x.proba)}%</small></span>`).join("")}</div>
        ${scoreGrid(P, D, E)}
        <p class="note">${(() => { const ns = p.donnees?.nonSuivi; const small = ns && [ns.domicile && D, ns.exterieur && E].filter(Boolean); return small?.length ? `Fiabilité ${esc(p.donnees?.fiabilite || "—")} · ${esc(small[0].name)} : club de division inférieure, non suivi par le site` : `Fiabilité ${esc(p.donnees?.fiabilite || "—")} · ${esc(p.donnees?.matchsDomicile ?? "—")} et ${esc(p.donnees?.matchsExterieur ?? "—")} matchs analysés`; })()}</p>
      </section>`;

    // Lettre de chaque résultat (V / N / D, en anglais W / D / L) : lisible sans les couleurs
    const RL = I18N.lang === "en" ? { V: "W", N: "D", D: "L" } : { V: "V", N: "N", D: "D" };
    const formRow = (t) => {
      const s = t.stats;
      const small = (t === D && p.donnees?.nonSuivi?.domicile) || (t === E && p.donnees?.nonSuivi?.exterieur); // coupes : petit club sans championnat suivi (sans match de coupe connu)
      if (!s) return `<div class="form-team"><div class="form-head">${mini(t)}<b>${esc(t.name)}</b></div><p class="note">${small ? "Club de division inférieure, non suivi par le site." : "Pas encore de match joué cette saison."}</p></div>`;
      return `<div class="form-team"><div class="form-head">${mini(t)}<b>${esc(t.name)}</b>${t.classement ? `<span class="rank">${t.classement.rang}<sup>${t.classement.rang === 1 ? "er" : "e"}</sup> · ${t.classement.points} pts</span>` : ""}</div>
        <div class="pills">${s.formeDetail.map((f) => `<span class="fpill ${f.r}" title="${esc(f.domicile ? "Contre " : "À ")}${esc(f.adversaire)} : ${esc(f.score)}"><i class="fl" aria-hidden="true">${RL[f.r] || ""}</i>${crest({ name: f.adversaire, logo: f.logo }, "crest crest-xs")}<em>${esc(f.score.replace("-", "–"))}</em></span>`).join("")}</div></div>`;
    };
    const SD = D.stats, SE = E.stats;
    const stats = `
      <section class="panel">
        <h2>${ico("bolt")}Forme · 5 derniers matchs</h2>
        ${formRow(D)}${formRow(E)}
        <div class="legend"><span class="lg V" aria-hidden="true">${RL.V}</span>Victoire<span class="lg N" aria-hidden="true">${RL.N}</span>Nul<span class="lg D" aria-hidden="true">${RL.D}</span>Défaite</div>
      </section>
      ${SD && SE ? `<section class="panel">
        <h2>${ico("target")}Face à face des stats</h2>
        <div class="cmp-teams">${mini(D)}<span>Saison</span>${mini(E)}</div>
        ${D.classement && E.classement ? cmp("Classement", D.classement.rang, E.classement.rang, (x) => x + (x === 1 ? "er" : "e"), true) : ""}
        ${cmp("Buts marqués / match", SD.butsMarquesParMatch, SE.butsMarquesParMatch, dec)}
        ${cmp("Buts encaissés / match", SD.butsEncaissesParMatch, SE.butsEncaissesParMatch, dec, true)}
        <div id="xg-box"></div>
        ${cmp("Plus de 2,5 buts", SD.pctOver25, SE.pctOver25, (x) => x + "%")}
        ${cmp("Les deux marquent", SD.pctBTTS, SE.pctBTTS, (x) => x + "%")}
        ${cmp("Sans encaisser", SD.pctCleanSheet, SE.pctCleanSheet, (x) => x + "%")}
        ${SD.domicile && SE.exterieur ? cmp(`Buts marqués (dom. / ext.)`, SD.domicile.butsMarques, SE.exterieur.butsMarques, dec) : ""}
        <div id="xg-note"></div>
      </section>` : ""}`;

    const tabsDef = [["a", "Analyse"], ["m", "Scénarios"], ["s", "Stats"], ...(isNat ? [] : [["c", "Compos"]]), ["h", "Face-à-face"], ...(isNat && !p.groupe?.length ? [] : [["k", "Classement"]])];
    view.innerHTML = `
      <div class="back"><a href="#/ligue/${esc(leagueId)}" aria-label="Retour aux duels de ${esc(lg?.nom || "la compétition")}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>${esc(lg?.nom || "")}</span></div>
      <section class="match-hero" ${liveAttr(leagueId, p)}>
        <div class="team">${crest(D, "crest crest-lg")}<b>${esc(D.name)}</b><small>${rankLabel(D, "championnat" in D || "championnat" in E)}</small></div>
        <div class="kickoff">${isLive(p.status) ? `<span class="live">En direct</span>` : `<strong>${esc(fmtTime(p.date))}</strong>`}<span>${esc(fmtDay(p.date))}</span></div>
        <div class="team">${crest(E, "crest crest-lg")}<b>${esc(E.name)}</b><small>${rankLabel(E, "championnat" in D || "championnat" in E)}</small></div>
      </section>
      <section class="panel">
        <h2>${ico("target")}Ton prono</h2>
        ${defiBanner(leagueId, p)}
        ${picks(p, Number(leagueId), myPick(mine, leagueId, p.matchId))}
        <p class="note">${isLive(p.status) || Date.parse(p.date) <= Date.now() ? "Coup d'envoi donné : les pronos sont bloqués." : "Modifiable jusqu'au coup d'envoi. Ton prono compte pour le classement de l'Arène."}</p>
        ${isLive(p.status) || Date.parse(p.date) <= Date.now() ? "" : `<button type="button" class="cta defi-btn" data-defi="${esc(leagueId)}/${esc(p.matchId)}">⚔️ Défie un pote</button>`}
      </section>
      <div class="tabs${tabsDef.length > 4 ? " t5" : ""}${tabsDef.length > 5 ? " t6" : ""}" role="tablist" aria-label="Sections de l'analyse" style="grid-template-columns:repeat(${tabsDef.length},minmax(0,1fr))">
        ${tabsDef.map(([k, l], i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-pane="${k}">${l}</button>`).join("")}
      </div>
      <div data-panel="a">${analyseTab(p, D, E, P, (data.classement || []).length)}</div>
      <div data-panel="m" hidden>${marches}</div>
      <div data-panel="s" hidden>${stats}</div>
      <div data-panel="c" hidden><section class="panel"><h2>${ico("grid")}Compositions</h2><div id="compos"><p class="note">Chargement…</p></div></section></div>
      <div data-panel="h" hidden><section class="panel"><h2>${ico("trophy")}Derniers duels</h2><div id="h2h"><p class="note">Chargement…</p></div></section></div>
      <div data-panel="k" hidden id="standings"><section class="panel"><p class="note">Chargement…</p></section></div>`;

    view.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => {
      view.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      view.querySelectorAll("[data-panel]").forEach((s) => (s.hidden = s.dataset.panel !== b.dataset.pane));
      if (b.dataset.pane === "k") fillStandings(leagueId, data, p, D, E, lg);
    }));

    try {
      const md = await api(`/match-details?matchId=${encodeURIComponent(p.matchId)}&source=${encodeURIComponent(p.source)}&teamDomId=${encodeURIComponent(D.id)}&teamExtId=${encodeURIComponent(E.id)}&leagueId=${leagueId}`, 300000);
      // xG : arrivent avec les détails du match (affichés seulement si les deux équipes ont assez de matchs)
      const xd = md.stats?.domicile?.xg, xe = md.stats?.exterieur?.xg, xbox = document.getElementById("xg-box");
      if (xd && xe && xbox) {
        xbox.innerHTML = cmp("xG créés / match", xd.pour, xe.pour, dec2) + cmp("xG concédés / match", xd.contre, xe.contre, dec2, true);
        document.getElementById("xg-note").innerHTML = `<p class="note">xG : moyenne sur les ${Math.min(xd.n, xe.n)} derniers matchs · ${esc(xd.src || "Soccer Data")}</p>`;
      }
      analyseFill(md, D, E);
      const h = md.h2h || [];
      document.getElementById("h2h").innerHTML = h.length
        ? h.map((m) => {
            const homeT = m.lieu === "domicile" ? D : E, awayT = m.lieu === "domicile" ? E : D;
            // Vainqueur du match passé : "domicile"/"exterieur" se rapportent à D/E (équipes du match affiché)
            const winT = m.vainqueur === "nul" ? null : m.vainqueur === "domicile" ? D : E;
            const side = (t, cote) => `<span class="h2h-tm ${cote}${t === winT ? " win " + (t === D ? "c1" : "c2") : ""}">${cote === "a" ? mini(t) : ""}<span class="nm">${esc(t.name)}</span>${cote === "h" ? mini(t) : ""}</span>`;
            return `<div class="h2h"><small class="h2h-d">${esc(fmtShort(m.date))}</small>${side(homeT, "h")}<b class="h2h-s${winT ? "" : " cN"}">${esc(m.butsDomicile)} – ${esc(m.butsExterieur)}</b>${side(awayT, "a")}${h2hLine(m.stats, homeT === E)}</div>`;
          }).join("") + (md.h2hResume ? `<div class="h2h-after">${h2hSummary(md.h2hResume, D, E)}</div>` : "")
        : `<p class="note">Aucune confrontation récente entre ces deux équipes.</p>`;
      const cp = md.compositions || {};
      const prob = !!(cp.domicile?.probable && cp.exterieur?.probable);
      const fmtLast = (c) => (prob && c ? (c.officielle ? "Composition officielle" : c.c ? `Compo probable · fiabilité estimée ${Math.round(c.c * 100)} %` : "Compo probable") : c ? `${esc(new Date(c.ts).toLocaleDateString(I18N.locale, { day: "numeric", month: "short" }))} · ${c.side === "D" ? "contre" : "à"} ${esc(c.opp || "—")} · ${esc(String(c.score).replace("-", " – "))}` : "Composition non disponible");
      document.getElementById("compos").innerHTML = cp.domicile || cp.exterieur
        ? `<div class="xi-h">${mini(D)}<b>${esc(D.name)}</b>${cp.domicile?.f ? `<span class="xi-f home">${esc(cp.domicile.f)}</span>` : ""}</div><small class="xi-last">${fmtLast(cp.domicile)}</small>
           ${pitch(cp.domicile, cp.exterieur)}
           <div class="xi-h">${mini(E)}<b>${esc(E.name)}</b>${cp.exterieur?.f ? `<span class="xi-f away">${esc(cp.exterieur.f)}</span>` : ""}</div><small class="xi-last">${fmtLast(cp.exterieur)}</small>
           <p class="note">${prob ? (cp.domicile.officielle ? "Composition officielle · Bzzoiro." : "Compo probable : estimation avant le match (Bzzoiro), pas la composition officielle. Celle-ci est publiée environ 1 h avant le coup d'envoi.") : "Onze aligné au dernier match. La composition officielle est publiée environ 1 h avant le coup d'envoi."}</p>`
        : `<p class="note">Compositions bientôt disponibles pour ce match.</p>`;
      document.getElementById("compos").insertAdjacentHTML("beforeend", absentsBlock(md.absents, D, E));
    } catch {
      document.getElementById("h2h").innerHTML = `<p class="note">Face-à-face indisponible pour le moment.</p>`;
      document.getElementById("compos").innerHTML = `<p class="note">Compositions indisponibles pour le moment.</p>`;
    }
  }

  // ---------- Absents connus (Bzzoiro) : à titre indicatif, n'entrent pas dans le calcul. Tout ou rien : les deux équipes, sinon rien.
  // Daltonisme : le statut est toujours écrit en toutes lettres, jamais porté par une couleur.
  const ABS_ST = { B: "Blessé", I: "Incertain", S: "Suspendu" };
  const INJ_FR = [["hamstring", "ischio-jambiers"], ["knee", "genou"], ["ankle", "cheville"], ["calf", "mollet"], ["thigh", "cuisse"], ["groin", "aine"],
    ["foot", "pied"], ["toe", "orteil"], ["back", "dos"], ["hip", "hanche"], ["shoulder", "épaule"], ["achilles", "tendon d'Achille"], ["cruciate", "ligaments croisés"],
    ["ligament", "ligaments"], ["muscle", "musculaire"], ["head", "tête"], ["concussion", "commotion"], ["illness", "maladie"], ["ill", "maladie"], ["fracture", "fracture"],
    ["broken", "fracture"], ["red card", "carton rouge"], ["yellow", "cumul de cartons"], ["suspen", "suspension"], ["rest", "repos"], ["personal", "raisons personnelles"],
    ["wrist", "poignet"], ["hand", "main"], ["arm", "bras"], ["leg", "jambe"], ["abdominal", "abdominaux"], ["adductor", "adducteurs"], ["unknown", ""], ["injury", ""]];
  const injLabel = (t) => {
    if (!t) return "";
    if (I18N.lang === "en") return t;
    const k = t.toLowerCase(), hit = INJ_FR.find(([en]) => k.includes(en));
    return hit ? hit[1] : t;
  };
  const ABS_LINE = { G: "Gardien", D: "Défense", M: "Milieu", A: "Attaque" }, ABS_POS = { G: "Gardien", D: "Défenseur", M: "Milieu", A: "Attaquant" };
  function absentsBlock(a, D, E) {
    if (!a?.domicile || !a?.exterieur) return "";
    const day = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString(I18N.locale, { day: "numeric", month: "short" });
    // Résumé : nombre d'absents, titulaires du dernier match parmi eux, répartition par ligne
    const summary = (x) => {
      if (!x.l.length) return "";
      const n = x.l.length, tit = x.l.filter((p) => p[5] === 1).length;
      const bits = [`<b>${n} absent${n > 1 ? "s" : ""}</b>`];
      if (x.xi) bits.push(`<span>${tit ? `dont ${tit} titulaire${tit > 1 ? "s" : ""} au dernier match` : "aucun titulaire du dernier match"}</span>`);
      const byLine = ["G", "D", "M", "A"].map((k) => [k, x.l.filter((p) => p[4] === k).length]).filter(([, c]) => c);
      return `<div class="abs-sum">${bits.join("")}${byLine.length ? `<div class="abs-lines">${byLine.map(([k, c]) => `<span class="abs-line">${ABS_LINE[k]} ${c}</span>`).join("")}</div>` : ""}</div>`;
    };
    const team = (t, x) => `<div class="abs-team"><div class="xi-h">${mini(t)}<b>${esc(t.name)}</b></div>${summary(x)}` + (x.l.length
      ? `<ul class="abs">${[...x.l].sort((p, q) => (q[5] || 0) - (p[5] || 0)).map(([n, st, inj, ret, pos, tit]) => {
          const why = injLabel(inj);
          const more = (pos && ABS_POS[pos] ? `<span>${ABS_POS[pos]}</span>` : "") + (why ? `<span>${esc(why)}</span>` : "") + (ret ? `<span>retour prévu le ${esc(day(ret))}</span>` : "");
          return `<li${tit ? ' class="tit"' : ""}><b>${esc(n)}</b><span class="abs-st">${esc(ABS_ST[st] || st)}</span>${tit ? `<span class="abs-st abs-tit">★ Titulaire au dernier match</span>` : ""}${more ? `<small>${more}</small>` : ""}</li>`;
        }).join("")}</ul>`
      : `<p class="note">Aucun absent signalé</p>`) + `</div>`;
    const at = new Date(Math.min(a.domicile.at, a.exterieur.at));
    const when = `${at.toLocaleDateString(I18N.locale, { day: "numeric", month: "short" })} ${at.toLocaleTimeString(I18N.locale, { hour: "2-digit", minute: "2-digit" })}`;
    return `<h3 class="abs-title">${ico("grid")}Absents connus</h3><div class="abs-wrap">${team(D, a.domicile)}${team(E, a.exterieur)}</div>
      <p class="note">Blessés, incertains et suspendus annoncés · Bzzoiro · mis à jour le ${esc(when)}. À titre indicatif : les absents n'entrent pas dans le calcul des probabilités.</p>`;
  }

  // ---------- Test du modèle sur les matchs passés (fichier backtest.json, produit par test/backtest.mjs) ----------
  const dec3 = (x) => (x == null ? "—" : Number(x).toFixed(3).replace(".", I18N.lang === "en" ? "." : ","));
  let backtest = null;
  async function backtestPanel() {
    try { backtest = backtest || (await (await fetch("backtest.json?v=" + (window.DP_BT || "1"))).json()); } catch { return ""; }
    const B = backtest, T = B.total, dp = T.duelProno, bk = T.bookmakers, nv = T.naif;
    const fmt = (d) => new Date(d + "T12:00:00").toLocaleDateString(I18N.locale, { month: "long", year: "numeric" });
    const bar = (x, max = 0.7) => `<span class="bt-bar"><span style="width:${Math.round((100 * x) / max)}%"></span></span>`;
    const rows = B.championnats.map((c) => `<tr><td>${esc(I18N.t(c.nom))}</td><td>${c.duelProno.n}</td><td>${dec3(c.duelProno.brier)}</td><td>${dec3(c.bookmakers.brier)}</td><td>${Math.round(100 * c.duelProno.reussite)} %</td></tr>`).join("");
    const cal = B.calibration.filter((c) => c.n >= 100).map((c) => `<div class="cal"><span>${Math.round(100 * c.annonce)} %</span>${bar(c.annonce, 1)}${bar(c.observe, 1)}<b>${Math.round(100 * c.observe)} %</b></div>`).join("");
    return `<section class="panel bt">
        <h2>${ico("target")}Testé sur ${B.matchs.toLocaleString(I18N.locale)} matchs passés</h2>
        <p class="note">De ${esc(fmt(B.periode.du))} à ${esc(fmt(B.periode.au))}, 9 championnats. Pour chaque match, le modèle ne connaissait que les matchs joués avant lui, exactement comme en vrai.</p>
        <div class="bt-tiles">
          <div class="cell"><small>Duel Prono</small><b>${dec3(dp.brier)}</b><span class="note">${Math.round(100 * dp.reussite)} % de résultats trouvés</span></div>
          <div class="cell"><small>Cotes des bookmakers</small><b>${dec3(bk.brier)}</b><span class="note">${Math.round(100 * bk.reussite)} % de résultats trouvés</span></div>
          <div class="cell"><small>Au hasard (un tiers partout)</small><b>0,667</b><span class="note">33 % de résultats trouvés</span></div>
        </div>
        <p class="bt-say">Le modèle fait nettement mieux que le hasard, mais les bookmakers restent plus précis : ils connaissent les blessures et les compositions. Duel Prono sert à comprendre un match, pas à battre les bookmakers.</p>
        <h3>Quand le modèle annonce… l'issue arrive</h3>
        <div class="cals">${cal}</div>
        <p class="note">Barre orange : probabilité annoncée. Barre bleue : fréquence réelle. Plus elles se ressemblent, plus les pourcentages sont fiables.</p>
        <details class="fold"><summary><span>Détail par championnat</span><b>Erreur (Brier)</b></summary>
          <table class="bt-table"><thead><tr><th>Championnat</th><th>Matchs</th><th>Duel Prono</th><th>Bookmakers</th><th>Réussite</th></tr></thead><tbody>${rows}</tbody></table>
        </details>
        <p class="note">Nombre de buts et « les deux équipes marquent » : sur ces marchés, le modèle ne fait pas mieux qu'une moyenne du championnat. Ces pourcentages sont donnés à titre indicatif.</p>
      </section>`;
  }

  // ---------- Écran Verdict ----------
  async function renderVerdict() {
    setTab("verdict");
    const list = await getLeagues();
    const sel = store.get("verdictLeague") || "all";
    const all = `<button type="button" class="chip chip-all" data-league="all" aria-pressed="${sel === "all"}" aria-label="Toutes les compétitions">${ico("grid")}<span>Tout</span></button>`;
    view.innerHTML = rail(list, Number(sel), all, `
      <section class="hero">
        <p class="kicker">Transparence totale</p>
        <h1>Le Verdict</h1>
        <p>Les résultats tombent. Le moteur avait-il vu juste ?</p>
      </section>
      <div id="verdict"><div class="list"><div class="skel"></div></div></div>`);
    bindRail((id) => { store.set("verdictLeague", id); renderVerdict(); });

    const box = document.getElementById("verdict");
    try {
      const v = await api(`/verdict?leagueId=${sel}&days=30`, 120000);
      const B = v.bilan;
      const bilan = `<section class="panel">
          <h2>Bilan du moteur · 30 derniers jours</h2>
          ${B.matchs ? `<div class="probs probs-lg">
            <div><b class="c1">${B["1N2"]}%</b><small>1N2 justes</small></div>
            <div><b>${B.doubleChance}%</b><small>doubles chances</small></div>
            <div><b>${B.plusMoins25}%</b><small>+/- 2,5 buts</small></div>
          </div>
          ${B.brier != null ? `<p class="brier-line"><b>${dec3(B.brier)}</b> <span>Erreur du modèle (Brier)</span> <small>0 = parfait · 0,667 = prévoir un tiers partout</small></p>` : ""}` : ""}
          <p class="note">${B.matchs ? `Calculé sur ${B.matchs} match${B.matchs > 1 ? "s" : ""}.` : "Pas encore de match terminé sur la période."} Chaque pronostic est figé avant le coup d'envoi : rien n'est modifié après coup.</p>
        </section>`;
      if (!v.matchs.length) {
        box.innerHTML = bilan + `<div class="empty">Le Verdict se remplit au fil des matchs : chaque pronostic est enregistré avant le coup d'envoi, puis comparé au score final.</div>` + (await backtestPanel());
        return;
      }
      let lastDay = "";
      const items = v.matchs.map((m) => {
        const day = fmtDay(m.date);
        const head = day !== lastDay ? `<h2 class="day">${esc(day)}</h2>` : "";
        lastDay = day;
        // Duel serré (matchs joués depuis le 7/12/2026) : le moteur annonçait « favori ou nul », jugé là-dessus
        const fon = m.moteur.favOuNul;
        const name = fon ? `${fon === "1X" ? m.domicile.nom : m.exterieur.nom} ou nul` : m.moteur.prono === "1" ? m.domicile.nom : m.moteur.prono === "2" ? m.exterieur.nom : "Nul";
        const ok = fon ? m.juste.favOuNul : m.juste["1N2"];
        return `${head}<article class="res">
          <div class="teams">
            <div class="team">${crest({ name: m.domicile.nom, logo: m.domicile.logo })}<b>${esc(m.domicile.nom)}</b></div>
            <span class="score-big">${m.score.dom} – ${m.score.ext}</span>
            <div class="team">${crest({ name: m.exterieur.nom, logo: m.exterieur.logo })}<b>${esc(m.exterieur.nom)}</b></div>
          </div>
          <div class="res-line">
            <span>Moteur : <b>${esc(name)}</b> <span class="muted">(${pct(fon ? m.moteur.probaFavOuNul : m.moteur.proba)} %)</span>${sel === "all" ? ` <span class="muted">· ${esc(m.competition)}</span>` : ""}</span>
            ${ok ? `<span class="ok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>Vu juste</span>` : `<span class="ko"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Raté</span>`}
          </div>
        </article>`;
      }).join("");
      box.innerHTML = bilan + `<div class="list">${items}</div>`;
      box.insertAdjacentHTML("beforeend", await backtestPanel());
    } catch (e) {
      box.innerHTML = `<div class="error" role="alert">Verdict indisponible pour le moment.<br><small>${esc(e.message)}</small></div>`;
    }
  }

  // ---------- Écran Arène (classement de la semaine) ----------
  const avatar = (pseudo, cls = "") => `<span class="avatar ${cls}" style="background:hsl(${hue(pseudo)} 55% 38%)" aria-hidden="true">${esc(String(pseudo || "?")[0].toUpperCase())}</span>`;
  const dMonth = (iso, withMonth) => new Date(iso + "T12:00:00").toLocaleDateString(I18N.locale, withMonth ? { day: "numeric", month: "long" } : { day: "numeric" });
  const weekLabel = (w) => `Du ${dMonth(w.debut, w.debut.slice(5, 7) !== w.fin.slice(5, 7))} au ${dMonth(w.fin, true)}`;

  function pickLine(x) {
    const label = x.choix === "N" ? "Nul" : x.choix === "1" ? x.domicile.nom : x.exterieur.nom;
    const state = x.points == null ? `<span class="wait">${x.coupEnvoi > Date.now() ? x.mise + " pts en jeu" : "En attente"}</span>`
      : x.points > 0 ? `<span class="ok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>+${x.points}</span>`
      : `<span class="ko"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>0</span>`;
    return `<div class="mp"><span class="mp-teams">${crest({ name: x.domicile.nom, logo: x.domicile.logo }, "crest crest-xs")}${x.score ? `<b>${esc(String(x.score).replace("-", " – "))}</b>` : `<small>${esc(fmtTime(x.coupEnvoi))}</small>`}${crest({ name: x.exterieur.nom, logo: x.exterieur.logo }, "crest crest-xs")}</span>
      <span class="mp-pick"><small>${esc(fmtDay(x.coupEnvoi))}</small><b>${esc(label)}</b></span>${state}</div>`;
  }
  const fan = (r) => (r.club ? crest({ name: r.club.nom, logo: r.club.logo }, "crest crest-xxs fan") : "");
  let arenaWeek = "courante";
  async function renderArena() {
    setTab("arene");
    const which = arenaWeek;
    view.innerHTML = `
      <section class="hero">
        <p class="kicker">Classement de la semaine</p>
        <h1>L'Arène</h1>
        <p>Chaque bon prono rapporte des points. Remise à zéro tous les lundis.</p>
      </section>
      <div class="chips" role="group" aria-label="Semaine">
        <button type="button" class="chip" data-week="courante" aria-pressed="${which === "courante"}">Cette semaine</button>
        <button type="button" class="chip" data-week="precedente" aria-pressed="${which === "precedente"}">Semaine dernière</button>
      </div>
      <div id="arena"><div class="list"><div class="skel"></div></div></div>`;
    view.querySelectorAll(".chip").forEach((b) => (b.onclick = () => { arenaWeek = b.dataset.week === "precedente" ? "precedente" : "courante"; renderArena(); }));

    const box = document.getElementById("arena");
    try {
      const [board, me] = await Promise.all([api(`/arena${which === "precedente" ? "?semaine=precedente" : ""}`, 30000), getMe()]);
      const rows = board.classement;
      const inBoard = session.token ? rows.find((r) => r.pseudo === session.pseudo) : null;
      const mine = which === "courante" && me ? { ...me.semaine } : inBoard ? { points: inBoard.points, justes: inBoard.justes, joues: inBoard.joues, attente: inBoard.attente, rang: inBoard.rang } : null;

      let top;
      if (!session.token) {
        top = `<section class="panel cta-panel">
            <h2>${ico("trophy")}Entre dans l'arène</h2>
            <p class="note">Gratuit, pour le fun. Un pseudo suffit pour figurer au classement.</p>
            <a class="cta" href="#/compte">Créer mon compte</a>
          </section>`;
      } else if (mine && mine.joues) {
        top = `<section class="panel">
            <h2>${ico("target")}${which === "courante" ? "Ma semaine" : "Ma semaine dernière"}</h2>
            <div class="grid3">${tile("Rang", mine.rang ? `${mine.rang}<sup>${mine.rang === 1 ? "er" : "e"}</sup>` : "—")}${tile("Points", mine.points)}${tile("Pronos justes", `${mine.justes}/${mine.joues - mine.attente}`)}</div>
            ${mine.attente ? `<p class="note">${mine.attente} prono${mine.attente > 1 ? "s" : ""} en attente du résultat.</p>` : ""}
          </section>`;
      } else {
        top = which === "courante"
          ? (me && me.pronos.some((x) => x.points == null)
            ? `<section class="panel cta-panel"><h2>${ico("target")}Ma semaine</h2><p class="note">Aucun de tes pronos ne porte sur un match de cette semaine. Chaque prono compte pour la semaine où le match se joue.</p><a class="cta" href="#/compte">Voir mes pronos</a></section>`
            : `<section class="panel cta-panel"><h2>${ico("target")}Ma semaine</h2><p class="note">Tu n'as pas encore pronostiqué cette semaine.</p><a class="cta" href="#/">Voir les duels</a></section>`)
          : "";
      }

      const place = (r, cls) => `<div class="pod ${cls}${inBoard === r ? " me" : ""}">${avatar(r.pseudo, "avatar-lg")}<b>${esc(r.pseudo)}${fan(r)}</b><span class="pod-pts">${r.points} pts</span><span class="pod-step">${r.rang}</span></div>`;
      const line = (r) => `<div class="rk${inBoard === r ? " me" : ""}"><span class="rk-n">${r.rang}</span>${avatar(r.pseudo)}<span class="rk-name"><b>${esc(r.pseudo)}${fan(r)}</b><small>${r.justes} juste${r.justes > 1 ? "s" : ""} sur ${r.joues - r.attente}${r.attente ? ` · ${r.attente} en attente` : ""}</small></span><b class="rk-pts">${r.points}<small> pts</small></b></div>`;
      let ranking;
      if (!rows.length) {
        ranking = `<div class="empty board">${which === "courante" ? "Personne n'a encore pronostiqué cette semaine. Prends la première place !" : "Aucun pronostic la semaine dernière."}</div>`;
      } else {
        const podium = rows.length >= 3 ? `<div class="podium">${place(rows[1], "p2")}${place(rows[0], "p1")}${place(rows[2], "p3")}</div>` : "";
        const rest = rows.length >= 3 ? rows.slice(3) : rows;
        ranking = `<section class="panel board">
            <h2>${ico("trophy")}${esc(weekLabel(board.semaine))}</h2>
            ${podium}
            ${rest.length ? `<div class="rks">${rest.map(line).join("")}</div>` : ""}
            <p class="note">${board.joueurs} joueur${board.joueurs > 1 ? "s" : ""} dans l'arène${board.joueurs > rows.length ? ` · ${rows.length} premiers affichés` : ""}.</p>
          </section>`;
      }

      const rules = `<section class="panel">
          <h2>${ico("bolt")}Comment ça marche</h2>
          <div class="grid2">
            <div class="cell">${ico("target")}<small>1 · Choisis</small><b class="rule">Victoire, nul ou victoire</b></div>
            <div class="cell">${ico("clock")}<small>2 · Avant le match</small><b class="rule">Bloqué au coup d'envoi</b></div>
            <div class="cell">${ico("bolt")}<small>3 · Le risque paie</small><b class="rule">Favori 10 pts, surprise jusqu'à 100</b></div>
            <div class="cell">${ico("trophy")}<small>4 · Chaque lundi</small><b class="rule">Nouveau classement</b></div>
          </div>
        </section>`;

      let myList = "";
      const weekPicks = me ? me.pronos.filter((x) => x.semaine === board.semaine.cle).sort((a, b) => a.coupEnvoi - b.coupEnvoi) : [];
      if (weekPicks.length) {
        myList = `<section class="panel">
            <h2>${ico("grid")}Mes pronos</h2>
            <div class="rks">${weekPicks.map(pickLine).join("")}</div>
          </section>`;
      }
      box.innerHTML = top + ranking + myList + rules;
    } catch (e) {
      box.innerHTML = `<div class="error" role="alert">L'Arène est indisponible pour le moment.<br><small>${esc(e.message)}</small><br><button type="button" id="retry">Réessayer</button></div>`;
      document.getElementById("retry").onclick = () => { cache.clear(); renderArena(); };
    }
  }

  // ---------- Écran Compte ----------
  async function afterAuth(d) {
    setSession(d.token, d.pseudo);
    const pick = pendingPick; pendingPick = null;
    if (pick) { location.hash = "#/ligue/" + pick.leagueId; await sendPick(pick); cache.clear(); route(); }
    else { toast(`Bienvenue dans l'arène, ${d.pseudo} !`); const to = returnTo; returnTo = null; location.hash = to || "#/arene"; }
  }
  function bindForm(id, path, fields, done) {
    const f = document.getElementById(id);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = f.querySelector(".form-err"), btn = f.querySelector("button[type=submit]");
      err.hidden = true; btn.disabled = true;
      try { await done(await call(path, Object.fromEntries([["lang", I18N.lang], ...fields.map((k) => [k, f.elements[k].type === "checkbox" ? f.elements[k].checked : f.elements[k].value])]))); }
      catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
    };
  }
  // sub : "" = mon jeu, "general" ou "securite" = paramètres
  let espaceSub = "";
  // ---------- Mot de passe oublié ----------
  async function renderForgot() {
    setTab("compte"); view.dataset.page = "compte";
    view.innerHTML = `
      <div class="back"><a href="#/compte" aria-label="Retour à la connexion"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>Connexion</span></div>
      <section class="hero"><p class="kicker">Compte</p><h1>Mot de passe oublié</h1><p>Indique l'e-mail de ton compte : tu recevras un lien pour choisir un nouveau mot de passe.</p></section>
      <form class="panel form" id="f-forgot" novalidate>
        <label>E-mail<input name="email" type="email" autocomplete="email" inputmode="email" maxlength="120" required></label>
        <p class="form-err" role="alert" hidden></p>
        <button type="submit" class="cta">Recevoir le lien</button>
      </form>`;
    const f = document.getElementById("f-forgot");
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = f.querySelector(".form-err"), btn = f.querySelector("button[type=submit]");
      err.hidden = true; btn.disabled = true;
      try {
        await call("/account/forgot", { email: f.elements.email.value, lang: I18N.lang });
        f.outerHTML = `<section class="panel cta-panel" id="forgot-sent"><h2>${ico("shield")}E-mail envoyé</h2><p class="note">Si un compte existe avec cette adresse, un lien vient de partir. Il est valable 1 heure. Pense à regarder dans les courriers indésirables.</p><a class="cta" href="#/compte">Retour à la connexion</a></section>`;
      } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
    };
  }
  function renderReset(token) {
    setTab("compte"); view.dataset.page = "compte";
    view.innerHTML = `
      <section class="hero"><p class="kicker">Compte</p><h1>Nouveau mot de passe</h1><p>Choisis ton nouveau mot de passe. Tu seras connecté aussitôt.</p></section>
      <form class="panel form" id="f-reset" novalidate>
        <label>Nouveau mot de passe<input name="nouveau" type="password" autocomplete="new-password" minlength="8" maxlength="72" required><small>8 caractères minimum.</small></label>
        <p class="form-err" role="alert" hidden></p>
        <button type="submit" class="cta">Enregistrer et me connecter</button>
      </form>`;
    const f = document.getElementById("f-reset");
    f.onsubmit = async (e) => {
      e.preventDefault();
      const err = f.querySelector(".form-err"), btn = f.querySelector("button[type=submit]");
      err.hidden = true; btn.disabled = true;
      try {
        const d = await call("/account/reset", { jeton: token, nouveau: f.elements.nouveau.value });
        setSession(d.token, d.pseudo); toast("Mot de passe modifié."); location.replace("#/compte");
      } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
    };
  }

  async function renderCompte(sub = espaceSub) {
    espaceSub = ["general", "securite"].includes(sub) ? sub : "";
    setTab("compte");
    view.dataset.page = session.token ? "espace" : "compte";
    if (!session.token) {
      await getLeagues(); // le lien « Mot de passe oublié ? » dépend d'une option envoyée par le moteur
      const mode = store.get("compteMode") === "login" ? "login" : "signup";
      view.innerHTML = `
        <img class="big-logo" src="duelprono-logo.webp" alt="Duel Prono" width="200" height="200">
        <section class="hero">
          <p class="kicker">Gratuit · pour le fun</p>
          <h1>Entre dans l'arène.</h1>
          <p>${pendingPick ? "Ton prono sera enregistré dès que tu es connecté." : "Un compte, et tes pronos comptent au classement."}</p>
        </section>
        <div class="tabs" role="tablist" aria-label="Compte" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button type="button" role="tab" aria-selected="${mode === "signup"}" data-mode="signup">Créer un compte</button>
          <button type="button" role="tab" aria-selected="${mode === "login"}" data-mode="login">Se connecter</button>
        </div>
        <form class="panel form" id="f-signup" ${mode === "signup" ? "" : "hidden"} novalidate>
          <label>Pseudo<input name="pseudo" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="16" required><small>3 à 16 lettres ou chiffres. Visible au classement.</small></label>
          <label>E-mail<input name="email" type="email" autocomplete="email" inputmode="email" maxlength="120" required><small>Jamais affiché, jamais partagé.</small></label>
          <label>Mot de passe<input name="motDePasse" type="password" autocomplete="new-password" minlength="8" maxlength="72" required><small>8 caractères minimum.</small></label>
          <label class="check"><input name="accepte" type="checkbox" required><span>J'ai 18 ans ou plus et j'accepte les <a href="#/conditions">conditions d'utilisation</a> et la <a href="#/confidentialite">politique de confidentialité</a>.</span></label>
          <p class="form-err" role="alert" hidden></p>
          <button type="submit" class="cta">Créer mon compte</button>
          <p class="note">Jeu gratuit, sans mise ni gain d'argent. Tes données servent uniquement au jeu et tu peux supprimer ton compte à tout moment.</p>
        </form>
        <form class="panel form" id="f-login" ${mode === "login" ? "" : "hidden"} novalidate>
          <label>Pseudo ou e-mail<input name="identifiant" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="120" required></label>
          <label>Mot de passe<input name="motDePasse" type="password" autocomplete="current-password" maxlength="72" required></label>
          <p class="form-err" role="alert" hidden></p>
          <button type="submit" class="cta">Me connecter</button>
          ${siteOptions.motDePasseOublie ? `<a class="link-small" href="#/mot-de-passe-oublie">Mot de passe oublié ?</a>` : ""}
        </form>`;
      view.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => { store.set("compteMode", b.dataset.mode); renderCompte(); }));
      bindForm("f-signup", "/account/signup", ["pseudo", "email", "motDePasse", "accepte"], afterAuth);
      bindForm("f-login", "/account/login", ["identifiant", "motDePasse"], afterAuth);
      return;
    }
    view.innerHTML = `<div class="list"><div class="skel"></div></div>`;
    const me = await getMe();
    if (!session.token) return renderCompte(); // session expirée entre-temps
    if (!me) return errorBox("Espace personnel indisponible pour le moment.", renderCompte);
    const w = me.semaine, g = me.total, pf = me.profil;
    const upcoming = me.pronos.filter((x) => x.points == null).sort((a, b) => a.coupEnvoi - b.coupEnvoi);
    const done = me.pronos.filter((x) => x.points != null);
    const pending = upcoming.reduce((a, x) => a + x.mise, 0);
    let club = pf.club ? { ...pf.club } : null, clubChoice; // clubChoice : undefined = inchangé, null = retiré, objet = nouveau club
    const rank = (n) => (n ? `${n}<sup>${n === 1 ? "er" : "e"}</sup>` : "—");
    const inSettings = espaceSub !== "";
    view.innerHTML = `
      <section class="hero me-hero">
        ${avatar(session.pseudo, "avatar-xl")}
        <div><p class="kicker">${inSettings ? "Paramètres" : "Mon espace"}</p><h1>${esc(session.pseudo)}</h1><p id="me-sub"></p></div>
      </section>
      <div class="tabs" id="espace-tabs" role="tablist" aria-label="Mon espace" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <button type="button" role="tab" aria-selected="${!inSettings}" data-go="">Mon jeu</button>
        <button type="button" role="tab" aria-selected="${inSettings}" data-go="general">${ico("gear")}Paramètres</button>
      </div>
      ${me.admin ? `<a class="cta" href="#/tableau-de-bord" style="display:block;text-align:center;margin:10px 0">${ico("target")}Tableau de bord</a>` : ""}
      <div class="tabs sub" id="param-tabs" role="tablist" aria-label="Paramètres" style="grid-template-columns:repeat(2,minmax(0,1fr))" ${inSettings ? "" : "hidden"}>
        <button type="button" role="tab" aria-selected="${espaceSub === "general"}" data-go="general">Général</button>
        <button type="button" role="tab" aria-selected="${espaceSub === "securite"}" data-go="securite">${ico("shield")}Sécurité</button>
      </div>
      <section class="panel" data-part="">
        <h2>${ico("target")}Mon bilan</h2>
        <div class="grid3">${tile("Rang semaine", rank(w.rang))}${tile("Points semaine", w.points)}${tile("Points en jeu", pending)}</div>
        <div class="grid3">${tile("Total points", g.points)}${tile("Pronos justes", `${g.justes}/${g.notes}`)}${tile("Réussite", g.notes ? Math.round((100 * g.justes) / g.notes) + "%" : "—")}</div>
        <a class="cta" href="#/arene">Voir le classement</a>
      </section>
      <section class="panel" data-part="">
        <h2>${ico("grid")}Mes pronos</h2>
        <div class="tabs seg" role="tablist" aria-label="Mes pronos" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <button type="button" role="tab" aria-selected="true" data-list="up">À venir (${upcoming.length})</button>
          <button type="button" role="tab" aria-selected="false" data-list="done">Terminés (${done.length})</button>
        </div>
        <div class="rks" data-plist="up">${upcoming.length ? upcoming.map(pickLine).join("") : `<p class="note">Aucun prono en cours. Choisis ton camp dans les duels.</p>`}</div>
        <div class="rks" data-plist="done" hidden>${done.length ? done.map(pickLine).join("") : `<p class="note">Aucun match terminé pour l'instant.</p>`}</div>
      </section>
      <form class="panel form solo" id="f-profile" data-part="general" novalidate>
        <h2>${ico("target")}Mon profil</h2>
        <label>Prénom<input name="prenom" autocomplete="given-name" maxlength="30" value="${esc(pf.prenom || "")}"></label>
        <label>Ville<input name="ville" autocomplete="address-level2" maxlength="40" value="${esc(pf.ville || "")}"></label>
        <div class="field"><span>Club favori</span>
          <div class="club-row"><span id="club-now"></span><button type="button" class="btn btn-sm" id="club-open">Choisir</button><button type="button" class="btn btn-sm" id="club-none">Aucun</button></div>
          <div id="club-picker" hidden></div>
        </div>
        <p class="form-err" role="alert" hidden></p>
        <button type="submit" class="cta">Enregistrer</button>
        <p class="note">Ton prénom et ta ville restent privés. Seul le blason de ton club apparaît au classement.</p>
      </form>
      <section class="panel solo" data-part="general">
        <h2>${ico("gear")}Langue</h2>
        <div class="lang-choice" role="group" aria-label="Choisir la langue">
          <button type="button" class="btn" data-lang="fr" aria-pressed="${I18N.lang === "fr"}">Français</button>
          <button type="button" class="btn" data-lang="en" aria-pressed="${I18N.lang === "en"}">English</button>
        </div>
      </section>
      <section class="panel" data-part="securite">
        <h2>${ico("shield")}Mes identifiants</h2>
        <details class="fold"><summary><span>E-mail</span><b id="mail-now">${esc(pf.email)}</b></summary>
          <form class="form" id="f-email" novalidate>
            <label>Nouvel e-mail<input name="email" type="email" autocomplete="email" inputmode="email" maxlength="120" required></label>
            <label>Mot de passe<input name="motDePasse" type="password" autocomplete="current-password" maxlength="72" required></label>
            <p class="form-err" role="alert" hidden></p>
            <button type="submit" class="btn">Changer mon e-mail</button>
          </form>
        </details>
        <details class="fold"><summary><span>Mot de passe</span><b>••••••••</b></summary>
          <form class="form" id="f-password" novalidate>
            <label>Mot de passe actuel<input name="ancien" type="password" autocomplete="current-password" maxlength="72" required></label>
            <label>Nouveau mot de passe<input name="nouveau" type="password" autocomplete="new-password" minlength="8" maxlength="72" required><small>8 caractères minimum.</small></label>
            <p class="form-err" role="alert" hidden></p>
            <button type="submit" class="btn">Changer mon mot de passe</button>
          </form>
        </details>
      </section>
      <section class="panel" data-part="securite">
        <h2>${ico("clock")}Mon compte</h2>
        <details class="danger">
          <summary>Supprimer mon compte</summary>
          <form class="form" id="f-delete" novalidate>
            <p class="note">Ton compte et tous tes pronostics seront effacés définitivement.</p>
            <label>Mot de passe<input name="motDePasse" type="password" autocomplete="current-password" maxlength="72" required></label>
            <p class="form-err" role="alert" hidden></p>
            <button type="submit" class="btn btn-danger">Supprimer définitivement</button>
          </form>
        </details>
      </section>
      <section class="panel logout-panel">
        <p class="note">Sur un ordinateur partagé (travail, cybercafé), pense à te déconnecter.</p>
        <button type="button" class="btn" id="logout">Me déconnecter</button>
      </section>`;

    const paintClub = () => {
      document.getElementById("club-now").innerHTML = club ? `${crest({ name: club.nom, logo: club.logo }, "crest crest-xs")}<b>${esc(club.nom)}</b>` : `<span class="muted">Aucun club choisi</span>`;
      document.getElementById("club-none").hidden = !club;
      document.getElementById("me-sub").innerHTML = club ? `${crest({ name: club.nom, logo: club.logo }, "crest crest-xxs")}${esc(club.nom)}` : "";
    };
    paintClub();
    // Onglets : chaque partie de l'espace a sa propre adresse (on y reste après un rechargement)
    view.querySelectorAll("[data-part]").forEach((el) => (el.hidden = el.dataset.part !== espaceSub));
    view.querySelectorAll("#espace-tabs button, #param-tabs button").forEach((b) => (b.onclick = () => { location.hash = "#/compte" + (b.dataset.go ? "/" + b.dataset.go : ""); }));
    view.querySelectorAll(".seg button").forEach((b) => (b.onclick = () => {
      view.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      view.querySelectorAll("[data-plist]").forEach((x) => (x.hidden = x.dataset.plist !== b.dataset.list));
    }));

    // Choix du club : un championnat (logo), puis un blason
    const picker = document.getElementById("club-picker");
    async function showClubs(leagueId) {
      const list = (await getLeagues()).filter((l) => !l.coupe);
      picker.hidden = false;
      picker.innerHTML = `${chips(list, leagueId)}<div class="club-grid" id="club-grid"><p class="note">Chargement…</p></div>`;
      picker.querySelectorAll(".chip").forEach((b) => (b.onclick = () => showClubs(Number(b.dataset.league))));
      const grid = document.getElementById("club-grid");
      try {
        const d = await api(`/league-predictions?leagueId=${leagueId}`);
        const teams = (d.classement || []).slice().sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
        grid.innerHTML = teams.length ? teams.map((t) => `<button type="button" class="club" data-id="${esc(t.id)}" aria-label="${esc(t.nom)}">${crest({ name: t.nom, logo: t.logo })}<small>${esc(t.nom)}</small></button>`).join("") : `<p class="note">Clubs indisponibles pour ce championnat.</p>`;
        grid.querySelectorAll(".club").forEach((b) => (b.onclick = () => {
          const t = teams.find((x) => String(x.id) === b.dataset.id);
          club = { nom: t.nom, logo: t.logo }; clubChoice = { leagueId, teamId: t.id };
          picker.hidden = true; paintClub();
        }));
      } catch { grid.innerHTML = `<p class="note">Clubs indisponibles pour le moment.</p>`; }
    }
    document.getElementById("club-open").onclick = () => (picker.hidden ? showClubs(Number(store.get("league")) || 61) : (picker.hidden = true));
    document.getElementById("club-none").onclick = () => { club = null; clubChoice = null; picker.hidden = true; paintClub(); };

    const pform = document.getElementById("f-profile");
    pform.onsubmit = async (e) => {
      e.preventDefault();
      const err = pform.querySelector(".form-err"), btn = pform.querySelector("button[type=submit]");
      err.hidden = true; btn.disabled = true;
      const body = { prenom: pform.elements.prenom.value, ville: pform.elements.ville.value };
      if (clubChoice !== undefined) body.club = clubChoice;
      try { await call("/account/profile", body); meDirty = true; clubChoice = undefined; cache.delete("/arena"); toast("Infos enregistrées."); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
      btn.disabled = false;
    };
    bindForm("f-email", "/account/email", ["email", "motDePasse"], (d) => { meDirty = true; toast("E-mail modifié."); renderCompte(); });
    bindForm("f-password", "/account/password", ["ancien", "nouveau"], () => { toast("Mot de passe modifié."); renderCompte(); });
    document.getElementById("logout").onclick = async () => {
      try { await call("/account/logout", {}); } catch { /* déjà déconnecté */ }
      setSession(null); cache.clear(); toast("À bientôt !"); location.hash = "#/";
    };
    bindForm("f-delete", "/account/delete", ["motDePasse"], () => { setSession(null); cache.clear(); toast("Compte supprimé."); location.hash = "#/"; });
  }

  // ---------- Pages d'information ----------
  const MAIL = "contact@duelprono.com";
  const mailto = `<a href="mailto:${MAIL}">${MAIL}</a>`;
  const DOCS_FR = {
    "a-propos": { kicker: "Qui sommes-nous", titre: "À propos", html: `
      <h2>Le principe</h2>
      <p>Duel Prono présente chaque match de football comme un duel et affiche ses probabilités : victoire, nul, nombre de buts, scores les plus probables.</p>
      <p>Le site est aussi un jeu gratuit. Tu choisis ton camp avant le coup d'envoi, tu marques des points quand tu as vu juste, et un classement repart de zéro chaque lundi.</p>
      <h2>Comment les probabilités sont calculées</h2>
      <ul>
        <li>Tous les matchs de chaque équipe sur les deux dernières saisons sont pris en compte ; les 8 plus récents comptent davantage.</li>
        <li>Le niveau de chaque équipe est suivi d'une saison à l'autre, en attaque comme en défense, à domicile comme à l'extérieur.</li>
        <li>Un modèle statistique en déduit les buts attendus, puis la probabilité de chaque résultat.</li>
      </ul>
      <p>Aucun avis humain, aucun « tuyau » : uniquement des calculs, refaits automatiquement tout au long de la journée.</p>
      <h2>La transparence</h2>
      <p>Chaque probabilité est figée au coup d'envoi et ne peut plus être modifiée. L'onglet <a href="#/verdict">Verdict</a> compare ensuite nos calculs aux vrais résultats et affiche le taux de réussite réel, bon ou mauvais.</p>
      <h2>Ce que Duel Prono n'est pas</h2>
      <p>Duel Prono n'est pas un site de paris. On n'y mise pas d'argent et on n'y gagne ni argent ni lot. Une probabilité n'est jamais une certitude : même un résultat annoncé à 80 % échoue une fois sur cinq.</p>
      <h2>Nous écrire</h2>
      <p>${mailto}</p>` },
    "conditions": { kicker: "Règles du site", titre: "Conditions d'utilisation", html: `
      <p class="maj">Dernière mise à jour : 11 novembre 2026</p>
      <h2>1. Objet</h2>
      <p>Ces conditions fixent les règles d'utilisation du site Duel Prono. En créant un compte, tu les acceptes.</p>
      <h2>2. Le service</h2>
      <p>Duel Prono affiche des probabilités sur des matchs de football, calculées par un modèle statistique, et propose un jeu de pronostics gratuit avec un classement hebdomadaire.</p>
      <p>Sans compte, les probabilités de 2 matchs sont offertes chaque jour. Avec un compte, gratuit, elles sont toutes accessibles.</p>
      <h2>3. Un jeu gratuit, sans argent</h2>
      <ul>
        <li>Jouer est gratuit. Aucune mise n'est demandée.</li>
        <li>Les points et le classement n'ont aucune valeur : ils ne donnent droit à aucun gain, aucun lot, aucune récompense.</li>
        <li>Duel Prono n'est pas un opérateur de jeux d'argent, ne prend aucun pari et ne renvoie vers aucun site de paris.</li>
      </ul>
      <h2>4. Les probabilités</h2>
      <p>Les probabilités sont des estimations statistiques fournies à titre d'information, sans aucune garantie de résultat. Elles ne constituent pas un conseil. L'usage que tu en fais relève de ta seule responsabilité, et Duel Prono ne peut être tenu responsable d'une perte, quelle qu'elle soit.</p>
      <h2>5. Ton compte</h2>
      <ul>
        <li>Le site est réservé aux personnes âgées de 18 ans ou plus.</li>
        <li>Un seul compte par personne, avec une adresse e-mail valable.</li>
        <li>Ton pseudo est public. Il ne doit être ni injurieux, ni trompeur, ni celui de quelqu'un d'autre.</li>
        <li>Tu es responsable de ton mot de passe.</li>
        <li>Tu peux supprimer ton compte à tout moment depuis « Mon espace ».</li>
      </ul>
      <h2>6. Règles du jeu</h2>
      <ul>
        <li>Un pronostic par match : victoire à domicile, nul ou victoire à l'extérieur.</li>
        <li>Il peut être modifié jusqu'au coup d'envoi, plus après.</li>
        <li>Un pronostic juste rapporte des points, d'autant plus nombreux que le résultat était jugé peu probable (de 10 à 100). Un pronostic faux rapporte 0 point.</li>
        <li>Le classement va du lundi au dimanche (heure de Paris) et repart de zéro chaque lundi.</li>
        <li>Toute triche (comptes multiples, automatisation, exploitation d'une erreur) peut entraîner la suppression du compte.</li>
      </ul>
      <h2>7. Disponibilité</h2>
      <p>Le site dépend de sources de données extérieures et peut être interrompu, incomplet ou en retard. Il est fourni tel quel, sans garantie de disponibilité.</p>
      <h2>8. Propriété</h2>
      <p>Le nom Duel Prono, son logo, ses textes et ses calculs appartiennent à l'éditeur du site. Les noms et emblèmes des clubs et des compétitions appartiennent à leurs propriétaires respectifs ; ils sont affichés uniquement pour identifier les matchs, sans lien de partenariat.</p>
      <h2>9. Évolution</h2>
      <p>Ces conditions peuvent évoluer. La date de mise à jour figure en haut de la page. Si une formule payante est proposée un jour, elle fera l'objet de conditions de vente séparées.</p>
      <h2>10. Droit applicable</h2>
      <p>Ces conditions sont soumises au droit français. Pour toute question : ${mailto}</p>` },
    "confidentialite": { kicker: "Tes données", titre: "Confidentialité", html: `
      <p class="maj">Dernière mise à jour : 15 décembre 2026</p>
      <h2>En bref</h2>
      <p>Duel Prono garde le strict minimum pour faire fonctionner ton compte. Pas de publicité, pas de revente, pas de pistage.</p>
      <h2>Les données enregistrées</h2>
      <ul>
        <li><b>À l'inscription</b> : ton pseudo, ton adresse e-mail et ton mot de passe. Le mot de passe est transformé de façon irréversible : personne ne peut le lire, pas même nous.</li>
        <li><b>Si tu les renseignes</b> : ton prénom, ta ville et ton club favori.</li>
        <li><b>Quand tu joues</b> : tes pronostics et tes points.</li>
        <li><b>Pour la sécurité</b> : une empreinte anonymisée de ton adresse IP, gardée 24 heures au plus, pour bloquer les inscriptions et connexions abusives.</li>
      </ul>
      <h2>Ce qui est public</h2>
      <p>Seuls ton pseudo, le blason de ton club favori, tes points et ton nombre de pronostics apparaissent au classement. Ton e-mail, ton prénom et ta ville ne sont jamais affichés.</p>
      <h2>À quoi servent ces données</h2>
      <p>Uniquement à faire fonctionner ton compte et le jeu (exécution du service que tu as demandé) et à protéger le site contre les abus. Ton e-mail sert à te connecter et à te contacter au sujet de ton compte. Il ne reçoit aucune publicité.</p>
      <h2>Cookies et stockage</h2>
      <p>Le site n'utilise aucun cookie publicitaire. Il range dans ton navigateur ta connexion (valable 90 jours), ta langue et tes réglages d'affichage. Ce stockage est indispensable au fonctionnement du compte.</p>
      <p>Mesure d'audience anonyme : le site compte les visites par jour, le type de page ouverte et le site d'où vient le visiteur (par exemple TikTok ou Google). Pour ne compter chaque visiteur qu'une fois par jour, il range seulement la date de ta dernière visite dans ton navigateur. Aucun cookie, aucune adresse IP et aucun identifiant ne sont enregistrés : seuls des totaux par jour sont gardés, 400 jours au plus.</p>
      <h2>Qui a accès aux données</h2>
      <ul>
        <li><b>L'hébergeur</b>, Cloudflare, qui stocke les données en Europe de l'Ouest pour notre compte. Cloudflare est une société américaine : des traitements techniques peuvent avoir lieu hors de l'Union européenne, dans le cadre des garanties prévues par la réglementation.</li>
        <li><b>Les images des clubs et des compétitions</b> sont chargées depuis les serveurs de nos fournisseurs de données sportives (football-data.org et ESPN), qui voient donc l'adresse IP de ton appareil, comme tout site que tu visites.</li>
      </ul>
      <p>Aucune donnée n'est vendue ni transmise à des fins commerciales.</p>
      <h2>Durée de conservation</h2>
      <p>Tes données sont gardées tant que ton compte existe. Quand tu le supprimes, ton compte, tes informations et tous tes pronostics sont effacés immédiatement et définitivement.</p>
      <h2>Tes droits</h2>
      <p>Tu peux consulter et modifier tes informations, ou supprimer ton compte, depuis « Mon espace ». Pour toute autre demande (copie de tes données, opposition, question), écris à ${mailto}. Tu peux aussi adresser une réclamation à la CNIL (cnil.fr).</p>
      <h2>Mineurs</h2>
      <p>Le site est réservé aux personnes de 18 ans ou plus. Un compte créé par un mineur sera supprimé.</p>` },
    "mentions-legales": { kicker: "Informations légales", titre: "Mentions légales", html: `
      <h2>Éditeur</h2>
      <p>Le site Duel Prono est édité par un particulier, à titre non professionnel. Comme la loi le permet (article 6, III de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique), l'éditeur a choisi de préserver son anonymat ; ses coordonnées ont été communiquées à l'hébergeur.</p>
      <h2>Contact</h2>
      <p>${mailto}</p>
      <h2>Hébergeur</h2>
      <p>Cloudflare, Inc.<br>101 Townsend Street, San Francisco, CA 94107, États-Unis<br>www.cloudflare.com</p>
      <h2>Données personnelles</h2>
      <p>Voir la page <a href="#/confidentialite">Confidentialité</a>.</p>
      <h2>Avertissement</h2>
      <p>Duel Prono n'est pas un opérateur de jeux d'argent et ne prend aucun pari. Les probabilités affichées sont des estimations statistiques, sans garantie de résultat. Le jeu est gratuit, sans mise ni gain.</p>
      <h2>Propriété intellectuelle</h2>
      <p>Le nom, le logo, les textes et les calculs de Duel Prono ne peuvent pas être reproduits sans autorisation. Les noms et emblèmes des clubs et des compétitions appartiennent à leurs propriétaires respectifs.</p>` },
    "installer": { kicker: "Sur ton téléphone", titre: "Installer l'application", html: `
      <h2>Sur iPhone</h2>
      <ol>
        <li>Ouvre duelprono.com dans Safari.</li>
        <li>Touche le bouton Partager (le carré avec une flèche vers le haut).</li>
        <li>Choisis « Sur l'écran d'accueil », puis « Ajouter ».</li>
      </ol>
      <h2>Sur Android</h2>
      <ol>
        <li>Ouvre duelprono.com dans Chrome.</li>
        <li>Touche le menu ⋮ en haut à droite.</li>
        <li>Choisis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).</li>
      </ol>
      <p>Tu peux aussi télécharger l'<a href="https://github.com/pronostiK/PronoArena/releases/download/apk-latest/DuelProno.apk">application Android (APK)</a> : ouvre le fichier téléchargé et autorise l'installation depuis cette source quand Android te le demande.</p>
      <p>L'icône Duel Prono apparaît sur ton écran d'accueil et le site s'ouvre en plein écran, comme une application. Elle se met à jour toute seule.</p>` },
  };
  const DOCS_EN = {
    "a-propos": { kicker: "Who we are", titre: "About", html: `
      <h2>The idea</h2>
      <p>Duel Prono presents every football match as a duel and shows its probabilities: win, draw, number of goals, most likely scores.</p>
      <p>The site is also a free game. You pick your side before kick-off, you score points when you get it right, and a ranking starts again from zero every Monday.</p>
      <h2>How the probabilities are calculated</h2>
      <ul>
        <li>All of each team's matches over the last two seasons are taken into account; the 8 most recent count more.</li>
        <li>Each team's level is tracked from one season to the next, in attack and in defence, at home and away.</li>
        <li>A statistical model works out the expected goals, then the probability of each result.</li>
      </ul>
      <p>No human opinion, no "tips": only calculations, redone automatically throughout the day.</p>
      <h2>Transparency</h2>
      <p>Every probability is frozen at kick-off and can no longer be changed. The <a href="#/verdict">Verdict</a> tab then compares our calculations with the real results and shows the actual success rate, good or bad.</p>
      <h2>What Duel Prono is not</h2>
      <p>Duel Prono is not a betting site. You do not stake any money and you win neither money nor prizes. A probability is never a certainty: even a result given at 80% fails one time in five.</p>
      <h2>Contact us</h2>
      <p>${mailto}</p>` },
    "conditions": { kicker: "Site rules", titre: "Terms of use", html: `
      <p class="maj">Last updated: 11 November 2026</p>
      <h2>1. Purpose</h2>
      <p>These terms set the rules for using the Duel Prono site. By creating an account, you accept them.</p>
      <h2>2. The service</h2>
      <p>Duel Prono shows probabilities for football matches, calculated by a statistical model, and offers a free prediction game with a weekly ranking.</p>
      <p>Without an account, the probabilities of 2 matches are free every day. With an account, which is free, all of them are available.</p>
      <h2>3. A free game, with no money involved</h2>
      <ul>
        <li>Playing is free. No stake is required.</li>
        <li>Points and rankings have no value: they give no right to any winnings, prize or reward.</li>
        <li>Duel Prono is not a gambling operator, takes no bets and does not link to any betting site.</li>
      </ul>
      <h2>4. The probabilities</h2>
      <p>The probabilities are statistical estimates provided for information, with no guarantee of results. They are not advice. What you do with them is your sole responsibility, and Duel Prono cannot be held liable for any loss whatsoever.</p>
      <h2>5. Your account</h2>
      <ul>
        <li>The site is reserved for people aged 18 or over.</li>
        <li>One account per person, with a valid email address.</li>
        <li>Your username is public. It must not be offensive, misleading or someone else's.</li>
        <li>You are responsible for your password.</li>
        <li>You can delete your account at any time from "My space".</li>
      </ul>
      <h2>6. Rules of the game</h2>
      <ul>
        <li>One pick per match: home win, draw or away win.</li>
        <li>It can be changed until kick-off, not after.</li>
        <li>A correct pick earns points, and more of them when the result was considered unlikely (from 10 to 100). A wrong pick earns 0 points.</li>
        <li>The ranking runs from Monday to Sunday (Paris time) and starts again from zero every Monday.</li>
        <li>Any cheating (multiple accounts, automation, exploiting an error) may lead to the account being deleted.</li>
      </ul>
      <h2>7. Availability</h2>
      <p>The site depends on external data sources and may be interrupted, incomplete or delayed. It is provided as is, with no guarantee of availability.</p>
      <h2>8. Ownership</h2>
      <p>The Duel Prono name, its logo, its texts and its calculations belong to the publisher of the site. The names and emblems of clubs and competitions belong to their respective owners; they are shown only to identify the matches, with no partnership implied.</p>
      <h2>9. Changes</h2>
      <p>These terms may change. The date of the last update is shown at the top of the page. If a paid plan is offered one day, it will be covered by separate terms of sale.</p>
      <h2>10. Governing law</h2>
      <p>These terms are governed by French law. The French version is the reference version. For any question: ${mailto}</p>` },
    "confidentialite": { kicker: "Your data", titre: "Privacy", html: `
      <p class="maj">Last updated: 15 December 2026</p>
      <h2>In short</h2>
      <p>Duel Prono keeps the strict minimum needed to run your account. No advertising, no reselling, no tracking.</p>
      <h2>The data we store</h2>
      <ul>
        <li><b>When you sign up</b>: your username, your email address and your password. The password is transformed irreversibly: nobody can read it, not even us.</li>
        <li><b>If you provide them</b>: your first name, your city and your favourite club.</li>
        <li><b>When you play</b>: your picks and your points.</li>
        <li><b>For security</b>: an anonymised fingerprint of your IP address, kept for 24 hours at most, to block abusive sign-ups and log-ins.</li>
      </ul>
      <h2>What is public</h2>
      <p>Only your username, your favourite club's crest, your points and your number of picks appear in the ranking. Your email, first name and city are never shown.</p>
      <h2>What the data is used for</h2>
      <p>Only to run your account and the game (performing the service you asked for) and to protect the site against abuse. Your email is used to log you in and to contact you about your account. It receives no advertising.</p>
      <h2>Cookies and storage</h2>
      <p>The site uses no advertising cookies. It stores in your browser your log-in (valid for 90 days), your language and your display settings. This storage is essential for the account to work.</p>
      <p>Anonymous audience measurement: the site counts visits per day, the type of page opened and the site the visitor comes from (for example TikTok or Google). To count each visitor only once a day, it stores only the date of your last visit in your browser. No cookie, no IP address and no identifier is recorded: only daily totals are kept, for 400 days at most.</p>
      <h2>Who has access to the data</h2>
      <ul>
        <li><b>The host</b>, Cloudflare, which stores the data in Western Europe on our behalf. Cloudflare is an American company: technical processing may take place outside the European Union, within the safeguards provided for by the regulations.</li>
        <li><b>Club and competition images</b> are loaded from the servers of our sports data providers (football-data.org and ESPN), which therefore see your device's IP address, like any site you visit.</li>
      </ul>
      <p>No data is sold or passed on for commercial purposes.</p>
      <h2>How long data is kept</h2>
      <p>Your data is kept for as long as your account exists. When you delete it, your account, your details and all your picks are erased immediately and permanently.</p>
      <h2>Your rights</h2>
      <p>You can view and change your details, or delete your account, from "My space". For any other request (a copy of your data, objection, question), write to ${mailto}. You can also lodge a complaint with the CNIL, the French data protection authority (cnil.fr).</p>
      <h2>Minors</h2>
      <p>The site is reserved for people aged 18 or over. An account created by a minor will be deleted.</p>` },
    "mentions-legales": { kicker: "Legal information", titre: "Legal notice", html: `
      <h2>Publisher</h2>
      <p>The Duel Prono site is published by a private individual, on a non-professional basis. As French law allows (Article 6, III of Law No. 2004-575 of 21 June 2004 on confidence in the digital economy), the publisher has chosen to remain anonymous; their contact details have been provided to the host.</p>
      <h2>Contact</h2>
      <p>${mailto}</p>
      <h2>Host</h2>
      <p>Cloudflare, Inc.<br>101 Townsend Street, San Francisco, CA 94107, United States<br>www.cloudflare.com</p>
      <h2>Personal data</h2>
      <p>See the <a href="#/confidentialite">Privacy</a> page.</p>
      <h2>Notice</h2>
      <p>Duel Prono is not a gambling operator and takes no bets. The probabilities shown are statistical estimates, with no guarantee of results. The game is free, with no stakes and no winnings.</p>
      <h2>Intellectual property</h2>
      <p>The Duel Prono name, logo, texts and calculations may not be reproduced without permission. The names and emblems of clubs and competitions belong to their respective owners.</p>` },
    "installer": { kicker: "On your phone", titre: "Install the app", html: `
      <h2>On iPhone</h2>
      <ol>
        <li>Open duelprono.com in Safari.</li>
        <li>Tap the Share button (the square with an arrow pointing up).</li>
        <li>Choose "Add to Home Screen", then "Add".</li>
      </ol>
      <h2>On Android</h2>
      <ol>
        <li>Open duelprono.com in Chrome.</li>
        <li>Tap the ⋮ menu at the top right.</li>
        <li>Choose "Install app" (or "Add to Home screen").</li>
      </ol>
      <p>You can also download the <a href="https://github.com/pronostiK/PronoArena/releases/download/apk-latest/DuelProno.apk">Android app (APK)</a>: open the downloaded file and allow installation from this source when Android asks.</p>
      <p>The Duel Prono icon appears on your home screen and the site opens full screen, like an app. It updates by itself.</p>` },
  };
  const DOCS = I18N.lang === "en" ? DOCS_EN : DOCS_FR;
  function renderDoc(key) {
    setTab("");
    const d = DOCS[key];
    view.innerHTML = `
      <div class="back"><a href="#/" aria-label="Retour aux duels"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>Duel Prono</span></div>
      <section class="hero"><p class="kicker">${d.kicker}</p><h1>${d.titre}</h1></section>
      <section class="panel doc">${d.html}</section>`;
  }

  // ---------- Navigation ----------
  // Mesure d'audience anonyme (15/12/2026) : aucun cookie, aucune adresse, aucun identifiant. Le navigateur dit seulement
  // s'il vient pour la 1re fois aujourd'hui (et la 1re fois tout court), d'où il vient la 1re fois (TikTok, Google…)
  // et quel type de page il ouvre. Ce sont de simples compteurs par jour pour le tableau de bord de l'éditeur.
  let hitRef = document.referrer || "";
  function hit(page, ligue) {
    try {
      const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
      const vu = store.get("dpVu"), nouveauJour = vu !== jour;
      if (nouveauJour) store.set("dpVu", jour);
      const utm = new URLSearchParams(location.search).get("utm_source") || "";
      const appli = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
      const body = { page, ligue: ligue || null, nouveauJour, premiere: nouveauJour && !vu, ...(nouveauJour ? { ref: hitRef.slice(0, 200), utm: utm.slice(0, 40) } : {}), appli };
      hitRef = "";
      if (utm || location.search.includes("defi=")) try { history.replaceState(null, "", location.pathname + location.hash); } catch { /* adresse laissée telle quelle */ } // adresse propre après lecture
      fetch(API + "/hit", { method: "POST", body: JSON.stringify(body), keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
    } catch { /* mesure facultative */ }
  }
  let adminLoad = null;
  async function renderAdmin() {
    setTab("compte");
    view.innerHTML = `<div class="list"><div class="skel"></div></div>`;
    adminLoad ||= new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "tableau.js?v=dp68"; sc.onload = ok; sc.onerror = ko; document.head.append(sc); });
    try { await adminLoad; window.DP_TABLEAU(view, { call, esc }); } catch { adminLoad = null; errorBox("Tableau de bord indisponible pour le moment.", renderAdmin); }
  }
  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const parts = h.split("/");
    window.scrollTo(0, 0);
    hit(parts[0] === "duel" ? "duel" : parts[0] === "ligue" ? "ligue" : ["verdict", "arene", "compte"].includes(parts[0]) ? parts[0] : DOCS[parts[0]] ? "doc" : parts[0] ? "autre" : "duels", ["duel", "ligue"].includes(parts[0]) ? parts[1] : null);
    if (parts[0] === "tableau-de-bord") { view.dataset.page = "doc"; return renderAdmin(); }
    // Type de page, pour la mise en page ordinateur (voir la fin de app.css)
    view.dataset.page = DOCS[parts[0]] ? "doc" : ["duel", "verdict", "arene", "compte"].includes(parts[0]) ? parts[0] : "duels";
    if (parts[0] === "duel" && parts[1] && parts[2]) return renderDuel(parts[1], decodeURIComponent(parts[2]));
    if (parts[0] === "verdict") return renderVerdict();
    if (parts[0] === "arene") { arenaWeek = "courante"; return renderArena(); }
    if (parts[0] === "compte") return renderCompte(parts[1] || "");
    if (parts[0] === "mot-de-passe-oublie") return getLeagues().then(renderForgot);
    if (parts[0] === "nouveau-mot-de-passe" && parts[1]) return renderReset(parts[1]);
    if (DOCS[parts[0]]) return renderDoc(parts[0]);
    if (parts[0] === "ligue" && parts[1]) return renderDuels(parts[1]);
    return renderDuels("all");
  }
  window.addEventListener("hashchange", route);
  // Nouvelle version publiée : la page se recharge d'elle-même (19/11/2026 : l'utilisateur voyait encore l'ancienne version dans Safari).
  // Vérifié seulement quand on revient sur la page ou qu'on change d'écran (jamais pendant une saisie), au plus une fois toutes les 5 min.
  {
    const mine = ((document.querySelector('script[src*="app.js?v="]') || {}).getAttribute?.("src") || "").split("v=")[1];
    let last = Date.now();
    const checkVersion = async () => {
      if (!mine || Date.now() - last < 300000) return;
      last = Date.now();
      try {
        const html = await (await fetch("/?nv=" + Date.now(), { cache: "no-store" })).text();
        const v = (html.match(/app\.js\?v=([\w.-]+)/) || [])[1];
        if (v && v !== mine) location.reload();
      } catch { /* hors ligne : on réessaiera */ }
    };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkVersion(); });
    window.addEventListener("hashchange", checkVersion);
  }
  // ---------- Chat IA (11/12/2026) : réservé aux inscrits, 10 questions par jour ----------
  // Le chat connaît le duel ouvert à l'écran (sinon les matchs des 7 prochains jours). Conversation gardée en mémoire tant que la page est ouverte.
  {
    const fab = document.createElement("button");
    fab.type = "button"; fab.className = "chat-fab"; fab.setAttribute("aria-label", "Ouvrir le chat IA");
    fab.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>Chat IA`;
    const box = document.createElement("section");
    box.className = "chat-box"; box.hidden = true; box.setAttribute("aria-label", "Chat IA");
    document.body.append(fab, box);
    const hist = []; let restantes = null, busy = false;
    const here = () => { const p = location.hash.replace(/^#\/?/, "").split("/"); return p[0] === "duel" && p[1] && p[2] ? { leagueId: Number(p[1]), matchId: decodeURIComponent(p[2]) } : {}; };
    const left = () => (restantes == null ? "" : restantes === 1 ? "1 question restante aujourd'hui" : `${restantes} questions restantes aujourd'hui`);
    function bubble(cls, txt) {
      const list = box.querySelector(".chat-list"); if (!list) return;
      const d = document.createElement("div"); d.className = "chat-msg " + cls;
      if (cls === "ia") d.innerHTML = esc(txt).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>"); else d.textContent = txt;
      list.append(d); list.scrollTop = list.scrollHeight; return d;
    }
    function paint() {
      if (!session.token) {
        hist.length = 0; restantes = null; // déconnecté : la conversation ne reste pas à l'écran
        box.innerHTML = `<div class="chat-head"><b>Chat IA</b><button type="button" class="chat-close" aria-label="Fermer le chat">×</button></div>
          <div class="chat-lock"><p>Le chat IA est réservé aux inscrits. Pose tes questions sur les matchs et les probabilités du site.</p><a href="#/compte">Inscris-toi gratuitement</a></div>`;
      } else {
        box.innerHTML = `<div class="chat-head"><b>Chat IA</b><small id="chat-left">${esc(left())}</small><button type="button" class="chat-close" aria-label="Fermer le chat">×</button></div>
          <div class="chat-list"><p class="chat-hint">Pose ta question sur un match, une équipe ou les probabilités. Sur la page d'un duel, le chat connaît ce match.</p></div>
          <form class="chat-form"><textarea rows="1" maxlength="600" placeholder="Ta question…" aria-label="Ta question"></textarea><button type="submit">Envoyer</button></form>`;
        for (const m of hist) bubble(m.role === "user" ? "moi" : "ia", m.content);
        const f = box.querySelector(".chat-form"), ta = f.querySelector("textarea");
        ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
        f.onsubmit = async (e) => {
          e.preventDefault();
          const q = ta.value.trim(); if (!q || busy) return;
          busy = true; f.querySelector("button").disabled = true; ta.value = "";
          bubble("moi", q); const wait = bubble("ia", "…");
          try {
            const d = await call("/chat", { question: q, historique: hist.slice(-8), langue: I18N.lang, ...here() });
            hist.push({ role: "user", content: q }, { role: "assistant", content: d.reponse });
            wait.innerHTML = esc(d.reponse).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
            restantes = d.restantes; const l = box.querySelector("#chat-left"); if (l) l.textContent = left();
          } catch (err) {
            wait.remove(); bubble("err", err.message);
            if (err.status === 401) { setSession(null); paint(); }
          }
          busy = false; const b = f.querySelector("button"); if (b) b.disabled = false; ta.focus();
        };
      }
      box.querySelector(".chat-close").onclick = () => { box.hidden = true; fab.hidden = false; };
      box.querySelectorAll(".chat-lock a").forEach((a) => (a.onclick = () => { box.hidden = true; fab.hidden = false; }));
    }
    fab.onclick = async () => {
      paint(); box.hidden = false; fab.hidden = true;
      const ta = box.querySelector("textarea"); if (ta) ta.focus();
      if (session.token && restantes == null) { try { const d = await call("/chat/quota"); restantes = d.restantes; const l = box.querySelector("#chat-left"); if (l) l.textContent = left(); } catch { /* compteur affiché après la 1re question */ } }
    };
  }
  paintAccount();
  route();
})();
