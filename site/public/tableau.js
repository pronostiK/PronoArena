// Duel Prono — tableau de bord de l'éditeur (15/12/2026). Chargé seulement sur #/tableau-de-bord, pour les comptes administrateurs.
// Visites : compteurs anonymes envoyés par le site (aucun cookie, aucune adresse). Comptes, pronos, chat : lus dans la base.
window.DP_TABLEAU = function (view, { call, esc }) {
  let jours = 30, onglet = "kit";
  const nf = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
  const cell = (label, value, hint) => `<div class="cell"><small>${esc(label)}</small><b>${value}</b>${hint ? `<small>${esc(hint)}</small>` : ""}</div>`;
  const SRC = { tiktok: "TikTok", facebook: "Facebook", instagram: "Instagram", google: "Google", youtube: "YouTube", x: "X (Twitter)", whatsapp: "WhatsApp", defi: "Défi entre amis", snapchat: "Snapchat", bing: "Bing", direct: "Accès direct ou favori", autre: "Autre site" };
  const PAGE = { duels: "Accueil (duels)", duel: "Page d'un match", ligue: "Page d'une compétition", verdict: "Verdict", arene: "Arène", compte: "Compte", doc: "Pages d'information", autre: "Autre" };
  const short = (j) => j.slice(8, 10) + "/" + j.slice(5, 7);

  // Barres par jour (SVG) : visiteurs en bleu ; inscriptions en losange orange avec leur nombre (pas seulement la couleur)
  function chart(rows) {
    const W = 640, H = 240, pad = 30, n = rows.length, max = Math.max(1, ...rows.map((r) => r.visiteurs));
    const bw = (W - pad * 2) / n;
    const bars = rows.map((r, i) => {
      const h = Math.round(((H - 76) * r.visiteurs) / max), x = pad + i * bw, y = H - 26 - h;
      const ins = r.inscriptions ? `<text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" font-size="20" fill="#FF8A33">◆${r.inscriptions}</text>` : "";
      const lab = i % Math.ceil(n / 5) === 0 || i === n - 1 ? `<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="18" fill="#aaa39a">${short(r.jour)}</text>` : "";
      return `<rect x="${x + 1}" y="${y}" width="${Math.max(1, bw - 2)}" height="${h}" rx="2" fill="#4da3ff"><title>${short(r.jour)} : ${r.visiteurs} visiteurs, ${r.inscriptions} inscription(s)</title></rect>${ins}${lab}`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Visiteurs par jour"><text x="${pad}" y="18" font-size="18" fill="#aaa39a">max ${max} visiteurs / jour</text><line x1="${pad}" y1="${H - 26}" x2="${W - pad}" y2="${H - 26}" stroke="#33302c"/>${bars}</svg>`;
  }
  // Liste avec barre proportionnelle
  function ranking(list, names) {
    if (!list.length) return `<p class="note">Pas encore de données.</p>`;
    const max = Math.max(...list.map((x) => x.n)), tot = list.reduce((s, x) => s + x.n, 0);
    return list.map((x) => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(names?.[x.nom] || x.nom)}</span><b>${nf(x.n)} <small style="color:var(--muted)">${Math.round((100 * x.n) / tot)} %</small></b></div><div style="height:6px;border-radius:3px;background:var(--line)"><div style="height:6px;border-radius:3px;width:${Math.max(2, (100 * x.n) / max)}%;background:var(--blue)"></div></div></div>`).join("");
  }

  const head = () => `
      <div class="back"><a href="#/compte" aria-label="Retour au compte"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>Tableau de bord</span></div>
      <div class="tabs" role="tablist" aria-label="Tableau de bord" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <button type="button" role="tab" aria-selected="${onglet === "kit"}" data-o="kit">Kit du jour</button>
        <button type="button" role="tab" aria-selected="${onglet === "stats"}" data-o="stats">Statistiques</button>
      </div>`;
  const bindHead = () => view.querySelectorAll("[data-o]").forEach((b) => (b.onclick = () => { onglet = b.dataset.o; onglet === "kit" ? kit() : paint(); }));

  // ---------- Kit du jour (15/12/2026) : les avis DU SITE, prêts à donner à Muse et à publier ----------
  // Vocabulaire des réseaux : « avis », « duel », « rencontre », « matchs du jour ». Jamais « pronostic », « pari », « cote », « analyse sportive ».
  const PRIO = [2, 61, 66, 39, 140, 135, 78, 143, 48, 137, 45, 3, 848, 62, 94, 88, 40, 71, 203, 307, 136, 141, 79, 144, 179];
  const prio = (id) => { const i = PRIO.indexOf(Number(id)); return i < 0 ? 99 : i; };
  const TAG = { 61: "ligue1", 62: "ligue2", 39: "premierleague", 140: "laliga", 135: "seriea", 78: "bundesliga", 2: "championsleague", 3: "europaleague", 143: "copadelrey", 66: "coupedefrance", 137: "coppaitalia", 48: "carabaocup", 45: "facup", 94: "ligaportugal", 88: "eredivisie", 307: "saudiproleague", 203: "superlig" };
  const nom = (n) => /^Paris FC$/i.test(String(n || "").trim()) ? "Paris FC" : String(n || "").replace(/^(FC|AFC|SSC|AS|SS|CF|SC|RC|OGC|Sport Lisboa e|Sporting Clube de)\s+/i, "").replace(/\s+(FC|AFC|CF|SC|Calcio|Balompié|de Fútbol)$/i, "").trim();
  const P = (x) => Math.round((x || 0) * 100);
  const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  const jourParis = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
  // L'avis du site sur un match, en mots simples (sans pourcentage pour la vidéo, avec pour WhatsApp)
  const de = (n) => (/^[AEIOUYÉÈÂÎ]/i.test(n) ? `d'${n}` : `de ${n}`); // « victoire d'Union Saint-Gilloise », pas « de Union »
  function avis(m) {
    const p = m.poisson, D = nom(m.teams.domicile.name), E = nom(m.teams.exterieur.name);
    let main, pc;
    if (p.proba1 >= 0.5) { main = `victoire ${de(D)}`; pc = p.proba1; }
    else if (p.proba2 >= 0.5) { main = `victoire ${de(E)}`; pc = p.proba2; }
    else if (p.proba1 + p.probaN >= 0.68 && p.proba1 >= p.proba2) { main = `${D} ne perd pas`; pc = p.proba1 + p.probaN; }
    else if (p.proba2 + p.probaN >= 0.68) { main = `${E} ne perd pas`; pc = p.proba2 + p.probaN; }
    else { main = "rencontre très serrée, tout reste ouvert"; pc = null; }
    const buts = p.probaOver25 >= 0.6 ? { t: "plus de 2,5 buts", pc: p.probaOver25 } : p.probaOver25 <= 0.4 ? { t: "moins de 2,5 buts", pc: 1 - p.probaOver25 } : p.probaBTTS >= 0.6 ? { t: "les deux équipes marquent", pc: p.probaBTTS } : null;
    return { D, E, main, pc, buts };
  }
  // Une phrase d'explication tirée des données du site (forme, buts attendus)
  function pourquoi(m, full) {
    if (!full) return "";
    const d = full.teams.domicile, e = full.teams.exterieur, L = full.lambdas || {}, bits = [];
    const coupe = "championnat" in d || "championnat" in e; // coupe : forme et classement viennent de divisions différentes, on n'en parle pas
    const forme = (t) => (t.stats?.forme || []).slice(-5);
    const v = (t) => forme(t).filter((x) => x === "V").length;
    if (!coupe && forme(d).length >= 4 && forme(e).length >= 4) {
      if (v(d) - v(e) >= 2) bits.push(`${nom(d.name)} est en meilleure forme (${v(d)} victoires sur ses 5 derniers matchs, contre ${v(e)})`);
      else if (v(e) - v(d) >= 2) bits.push(`${nom(e.name)} est en meilleure forme (${v(e)} victoires sur ses 5 derniers matchs, contre ${v(d)})`);
    }
    if (L.lambdaDom != null && L.lambdaExt != null) bits.push(`buts attendus : ${String(L.lambdaDom.toFixed(1)).replace(".", ",")} pour ${nom(d.name)}, ${String(L.lambdaExt.toFixed(1)).replace(".", ",")} pour ${nom(e.name)}`);
    if (!coupe && d.classement?.rang && e.classement?.rang) bits.push(`${nom(d.name)} ${d.classement.rang}${d.classement.rang === 1 ? "er" : "e"}, ${nom(e.name)} ${e.classement.rang}${e.classement.rang === 1 ? "er" : "e"}`);
    return bits.join(" ; ");
  }
  // Fiche de faits d'un duel, uniquement des données du site (rien d'inventé) ; vide si le site n'a rien
  const ST_ABS = { B: "blessé", I: "incertain", S: "suspendu" };
  function faits(m, full, d) {
    const L = [], D = m.teams.domicile, E = m.teams.exterieur;
    const coupe = full && ("championnat" in full.teams.domicile || "championnat" in full.teams.exterieur);
    for (const [k, t] of [["domicile", D], ["exterieur", E]]) {
      const st = d?.stats?.[k], ft = full?.teams?.[k];
      const bits = [];
      if (!coupe && ft?.classement?.rang) bits.push(`${ft.classement.rang}${ft.classement.rang === 1 ? "er" : "e"} avec ${ft.classement.points} points`);
      if (coupe && ft?.championnat?.rang) bits.push(`${ft.championnat.rang}${ft.championnat.rang === 1 ? "er" : "e"} de son championnat`);
      if (st?.formeDetail?.length) bits.push(`derniers matchs, du plus récent au plus ancien : ${[...st.formeDetail].sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 5).map((f) => `${f.r === "V" ? "victoire" : f.r === "N" ? "nul" : "défaite"} ${f.score} ${f.domicile ? "contre" : "à"} ${nom(f.adversaire)}`).join(", ")}`);
      const ab = d?.absents?.[k];
      if (d?.absents?.domicile && d?.absents?.exterieur && ab?.l?.length) bits.push(ab.l.length ? `absents : ${ab.l.slice(0, 6).map(([n, s, , , , tit]) => `${n} (${ST_ABS[s] || "absent"}${tit ? ", titulaire au dernier match" : ""})`).join(", ")}` : "");
      if (bits.length) L.push(`- ${nom(t.name)} : ${bits.join(" ; ")}.`);
    }
    const l = full?.lambdas;
    if (l?.lambdaDom != null) L.push(`- Buts attendus par le site : ${String(l.lambdaDom.toFixed(1)).replace(".", ",")} pour ${nom(D.name)}, ${String(l.lambdaExt.toFixed(1)).replace(".", ",")} pour ${nom(E.name)}.`);
    return L.join("\n");
  }
  const box = (id, titre, texte, note) => `<section class="panel"><h2>${esc(titre)}</h2>${note ? `<p class="note">${esc(note)}</p>` : ""}
      <textarea id="${id}" readonly rows="${Math.min(16, texte.split("\n").length + 1)}" style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid var(--line);background:var(--surface-2);color:var(--text);padding:10px;font:inherit;font-size:14px;line-height:1.45">${esc(texte)}</textarea>
      <button type="button" class="cta" data-copy="${id}" style="margin-top:8px;width:100%">Copier</button></section>`;

  async function kit() {
    view.innerHTML = head() + `<div class="list"><div class="skel"></div></div>`; bindHead();
    let up, ver;
    try { [up, ver] = await Promise.all([call("/upcoming"), call("/verdict?leagueId=all&days=2").catch(() => null)]); }
    catch (e) { view.innerHTML = head() + `<section class="panel"><p>${esc(e.message)}</p></section>`; bindHead(); return; }
    const now = Date.now(), today = jourParis(now);
    let pool = (up.matchs || []).filter((m) => m.poisson && Date.parse(m.date) > now + 30 * 60000 && jourParis(Date.parse(m.date)) === today);
    let quand = "ce soir";
    if (pool.length < 3) { // journée creuse : les matchs de demain
      const demain = jourParis(now + 86400000);
      pool = (up.matchs || []).filter((m) => m.poisson && jourParis(Date.parse(m.date)) === demain); quand = "demain";
    }
    // 26/12/2026 (retour de Kay) : les vraies affiches d'abord.
    // Rang 0 : grands championnats et coupes (Ligue des champions, Big 5, coupes nationales des Big 5…).
    // Rang 1 : un club connu dans un autre championnat (Celtic, Rangers, Benfica, Ajax, Galatasaray, Al Hilal…).
    // Rang 2 : tout le reste. Au plus 2 matchs par compétition, la plus grosse affiche (niveau des deux clubs) d'abord.
    const TOP = new Set([2, 3, 848, 39, 140, 135, 78, 61, 66, 143, 48, 137, 45]);
    const CONNUS = /\b(celtic|(?<!park )rangers|benfica|porto|sporting|ajax|psv|feyenoord|galatasaray|fenerbah|be[sş]ikta|club brugge|anderlecht|al[- ]hilal|al[- ]nassr|al[- ]ittihad|al[- ]ahli|flamengo|palmeiras|corinthians|santos|s[aã]o paulo|boca|river plate)\b/i;
    const STARS = /\b(liverpool|manchester (city|united)|arsenal|chelsea|tottenham|newcastle|real madrid|barcelona|atl[eé]tico|paris saint|marseille|lyon|monaco|lille|bayern|dortmund|leverkusen|juventus|inter\b|milan|napoli|roma\b|lazio)/i;
    const etoiles = (m) => [m.teams.domicile.name, m.teams.exterieur.name].filter((n) => STARS.test(n)).length; // grands clubs dans le match
    const rang = (m) => TOP.has(Number(m.leagueId)) ? 0 : CONNUS.test(`${m.teams.domicile.name} ${m.teams.exterieur.name}`) ? 1 : 2;
    pool.sort((a, b) => rang(a) - rang(b) || etoiles(b) - etoiles(a) || prio(a.leagueId) - prio(b.leagueId) || (b.affiche || 0) - (a.affiche || 0) || (b.gratuit ? 1 : 0) - (a.gratuit ? 1 : 0));
    const picks = [];
    for (const m of pool) if (picks.length < 4 && picks.filter((x) => x.leagueId === m.leagueId).length < 2) picks.push(m);
    for (const m of pool) if (picks.length < 4 && !picks.includes(m)) picks.push(m);
    picks.sort((a, b) => Date.parse(a.date) - Date.parse(b.date)); // dans l'ordre de la journée
    // Détails (forme, buts attendus) : une lecture par compétition
    const full = {};
    await Promise.all([...new Set(picks.map((m) => m.leagueId))].map(async (id) => { try { const L = await call(`/league-predictions?leagueId=${id}`); for (const p of L.predictions || []) full[`${id}:${p.matchId}`] = p; } catch { /* détail facultatif */ } }));
    // Faits vérifiés (16/12/2026) : absents confirmés, forme détaillée, classement, buts — matière première pour Muse
    const det = {};
    await Promise.all(picks.map(async (m) => { try {
      const q = new URLSearchParams({ matchId: m.matchId, source: m.source || "espn", leagueId: m.leagueId, teamDomId: m.teams.domicile.id, teamExtId: m.teams.exterieur.id });
      det[`${m.leagueId}:${m.matchId}`] = await call(`/match-details?${q}`);
    } catch { /* fiche facultative */ } }));
    const A = picks.map((m) => ({ m, a: avis(m), why: pourquoi(m, full[`${m.leagueId}:${m.matchId}`]), faits: faits(m, full[`${m.leagueId}:${m.matchId}`], det[`${m.leagueId}:${m.matchId}`]) }));
    // Bilan d'hier (Verdict du site)
    const hier = jourParis(now - 86400000);
    const vh = (ver?.matchs || []).filter((x) => jourParis(Date.parse(x.date)) === hier);
    const bon = vh.filter((x) => x.juste.doubleChance).length, bon1 = vh.filter((x) => x.juste["1N2"]).length;
    const bilan = vh.length ? `Hier, sur ${vh.length} rencontres suivies par le site : vainqueur trouvé ${bon1} fois, et ${bon} sur ${vh.length} en comptant le nul.` : "";
    const tags = ["#football", "#foot", "#duel", ...new Set(picks.map((m) => TAG[m.leagueId]).filter(Boolean).map((t) => "#" + t))].slice(0, 7).join(" ");
    if (!A.length) { view.innerHTML = head() + `<section class="panel"><h2>Kit du jour</h2><p>Aucune grande rencontre aujourd'hui ni demain dans les données du site.</p></section>`; bindHead(); return; }

    const lignesVideo = A.map(({ a, m }, i) => `${i + 1}. ${a.D} – ${a.E} (${heure(m.date)}) : mon avis, ${a.main}${a.buts ? `, et ${a.buts.t}` : ""}.`).join("\n");
    const fiches = A.filter((x) => x.faits).map(({ a, faits }) => `${a.D} – ${a.E}\n${faits}`).join("\n\n");
    const muse = `Fais une vidéo verticale (Facebook et Reels) dans mon format habituel (environ 1 min 30), avec mon avatar gladiateur qui présente.
Garde EXACTEMENT ces avis (ils viennent de mon site, ils sont suivis et vérifiés après chaque match) :

Les duels de ${quand} :
${lignesVideo}
${bilan ? `\nÀ dire au début, pour la crédibilité : « ${bilan} »\n` : ""}${fiches ? `\nPour expliquer et donner vie à chaque avis, appuie-toi d'abord sur ces faits vérifiés par mon site (absents confirmés, forme, classement). Tu peux les raconter à ta façon. Si tu ajoutes une information d'ailleurs (un blessé, un joueur en forme), vérifie-la : une info fausse peut faire sanctionner le compte pour « désinformation ».\n\n${fiches}\n` : ""}
Règles : pas de pourcentage ni de chiffre de probabilité à l'écran. Vocabulaire : « avis », « duel », « rencontre », « matchs du jour ». Jamais « pronostic », « pari », « cote », « mise », « analyse sportive ». Pas de nom de site dans la vidéo.
Fin : mon avatar demande « Et toi, quel duel tu attends ? Dis-le en commentaire. »`;

    const post = `Mes avis sur les duels de ${quand} ⚔️\n${A.map(({ a }) => `${a.D} – ${a.E} : ${a.main}`).join("\n")}\n${bilan ? `\n${bilan}\n` : ""}\nEt toi, quel duel tu attends ? Dis-le en commentaire 👇\n${tags}`;

    const wa = `⚔️ Les duels de ${quand}\n\n${A.map(({ a, m, why }) => `▪️ ${a.D} – ${a.E} (${heure(m.date)})\nAvis : ${a.main}${a.pc ? ` (${P(a.pc)} %)` : ""}${a.buts ? `\nButs : ${a.buts.t}${a.buts.pc ? ` (${P(a.buts.pc)} %)` : ""}` : ""}${why ? `\nPourquoi : ${why}.` : ""}`).join("\n\n")}\n${bilan ? `\n✅ ${bilan}\n` : ""}\nTous les détails et le jeu gratuit : duelprono.com\nJeu gratuit, sans mise ni gain. 18 ans et plus.`;

    view.innerHTML = head() + `
      <section class="hero"><p class="kicker">Réservé à l'éditeur</p><h1>Kit du jour</h1>
        <p>Les avis du site pour les duels de ${esc(quand)}, prêts à copier. Muse fait la vidéo, mais l'avis vient de ton site : tes vidéos et duelprono.com disent la même chose.</p></section>
      <section class="panel"><h2>Les duels choisis</h2>
        ${A.map(({ a, m, why }) => `<div style="padding:8px 0;border-bottom:1px solid var(--line-soft)"><b>${esc(a.D)} – ${esc(a.E)}</b> <small style="color:var(--muted)">${esc(heure(m.date))}</small><br>Avis : ${esc(a.main)}${a.pc ? ` <small style="color:var(--muted)">(${P(a.pc)} %)</small>` : ""}${a.buts ? `<br>Buts : ${esc(a.buts.t)}` : ""}${why ? `<br><small style="color:var(--muted)">${esc(why)}</small>` : ""}</div>`).join("")}
        ${bilan ? `<p class="note">${esc(bilan)}</p>` : ""}
      </section>
      ${fiches ? box("k-faits", "Faits vérifiés par duel (déjà inclus dans la consigne Muse)", fiches, "Données du site uniquement : absents confirmés par la source, forme, classement, buts attendus. À utiliser quand tu veux, pas obligatoire.") : ""}
      ${box("k-muse", "1. Consigne pour Muse (vidéo)", muse, "Copie ce texte et envoie-le à Muse. Aucun pourcentage à l'écran : c'est ce qui déclenche le plus les sanctions TikTok.")}
      ${box("k-post", "2. Texte du post (TikTok, Instagram, Facebook)", post, "Sans « pronostic » ni « pari », hashtags sans risque.")}
      ${box("k-wa", "3. Message pour ta chaîne WhatsApp", wa, "Ici, les pourcentages et le lien du site passent sans problème.")}`;
    bindHead();
    view.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = async () => {
      const t = view.querySelector("#" + b.dataset.copy);
      try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand?.("copy"); }
      b.textContent = "Copié ✓"; setTimeout(() => (b.textContent = "Copier"), 1800);
    }));
  }

  async function paint() {
    view.innerHTML = head() + `<div class="list"><div class="skel"></div></div>`; bindHead();
    let d;
    try { d = await call(`/admin/stats?jours=${jours}`); }
    catch (e) { view.innerHTML = `<section class="hero"><p class="kicker">Tableau de bord</p><h1>Accès refusé</h1><p>${esc(e.message)}</p></section>`; return; }
    const T = d.totaux, C = d.comptes, rows = d.parJour;
    const today = rows[rows.length - 1] || {}, last7 = rows.slice(-7).reduce((s, r) => s + r.visiteurs, 0);
    const table = rows.slice().reverse().map((r) => `<tr><td>${short(r.jour)}</td><td>${nf(r.visiteurs)}</td><td>${nf(r.nouveaux)}</td><td>${nf(r.vues)}</td><td>${nf(r.inscriptions)}</td><td>${nf(r.pronos)}</td><td>${nf(r.chat)}</td></tr>`).join("");
    view.innerHTML = head() + `
      <section class="hero"><p class="kicker">Réservé à l'éditeur</p><h1>Statistiques</h1>
        <p>${d.mesureDepuis ? `Visites mesurées depuis le ${esc(short(d.mesureDepuis))}.` : "La mesure des visites vient de démarrer : les chiffres arrivent avec les prochains visiteurs."}</p></section>
      <div class="tabs" role="tablist" aria-label="Période" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        ${[7, 30, 90].map((n) => `<button type="button" role="tab" aria-selected="${n === jours}" data-j="${n}">${n} jours</button>`).join("")}
      </div>
      <section class="panel"><h2>Aujourd'hui</h2>
        <div class="grid3">${cell("Visiteurs", nf(today.visiteurs))}${cell("Inscriptions", nf(today.inscriptions))}${cell("Pronos joués", nf(today.pronos))}</div>
      </section>
      <section class="panel"><h2>Sur ${jours} jours</h2>
        <div class="grid3">${cell("Visiteurs", nf(T.visiteurs), `dont ${nf(T.nouveaux)} nouveaux`)}${cell("Pages vues", nf(T.vues))}${cell("Inscriptions", nf(T.inscriptions), T.conversion != null ? `${String(T.conversion).replace(".", ",")} pour 100 visiteurs` : "")}</div>
        <div class="grid3">${cell("Pronos joués", nf(T.pronos))}${cell("Questions au chat", nf(T.chat))}${cell("Visiteurs 7 derniers jours", nf(last7))}</div>
        ${chart(rows)}
        <p class="note">Barres bleues : visiteurs par jour. ◆ orange : nombre d'inscriptions ce jour-là.</p>
      </section>
      <section class="panel"><h2>Comptes</h2>
        <div class="grid3">${cell("Inscrits au total", nf(C.inscrits))}${cell("Actifs 7 jours", nf(C.actifs7j), "au moins 1 prono")}${cell("Actifs 30 jours", nf(C.actifs30j))}</div>
        <div class="grid3">${cell("Sessions ouvertes", nf(C.connectes))}${cell("Pronos au total", nf(C.pronosTotal))}${cell("Ouvertures via l'appli", nf(T.appli))}</div>
      </section>
      <section class="panel"><h2>D'où viennent les visiteurs</h2>${ranking(d.provenance, SRC)}
        <p class="note">Pour suivre une publication précise, ajoute <b>?utm_source=tiktok</b> (ou facebook, instagram…) au lien de ta bio : duelprono.com/?utm_source=tiktok</p></section>
      <section class="panel"><h2>Compétitions les plus regardées</h2>${ranking(d.competitions)}</section>
      <section class="panel"><h2>Pages les plus vues</h2>${ranking(d.pages, PAGE)}</section>
      <section class="panel"><h2>Jour par jour</h2>
        <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;text-align:right">
          <thead><tr style="color:var(--muted)"><th style="text-align:left">Jour</th><th>Visit.</th><th>Nouv.</th><th>Pages</th><th>Inscr.</th><th>Pronos</th><th>Chat</th></tr></thead>
          <tbody>${table}</tbody></table></div>
        <p class="note">Visiteurs : personnes différentes dans la journée (même téléphone ou ordinateur compté une fois). Aucun cookie ni adresse n'est enregistré.</p>
      </section>`;
    bindHead();
    view.querySelectorAll("[data-j]").forEach((b) => (b.onclick = () => { jours = Number(b.dataset.j); paint(); }));
    view.querySelectorAll("tbody td:first-child").forEach((td) => (td.style.textAlign = "left"));
  }
  kit();
};
