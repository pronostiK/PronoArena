// Duel Prono — tableau de bord de l'éditeur (15/12/2026). Chargé seulement sur #/tableau-de-bord, pour les comptes administrateurs.
// Visites : compteurs anonymes envoyés par le site (aucun cookie, aucune adresse). Comptes, pronos, chat : lus dans la base.
window.DP_TABLEAU = function (view, { call, esc }) {
  let jours = 30;
  const nf = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
  const cell = (label, value, hint) => `<div class="cell"><small>${esc(label)}</small><b>${value}</b>${hint ? `<small>${esc(hint)}</small>` : ""}</div>`;
  const SRC = { tiktok: "TikTok", facebook: "Facebook", instagram: "Instagram", google: "Google", youtube: "YouTube", x: "X (Twitter)", whatsapp: "WhatsApp", snapchat: "Snapchat", bing: "Bing", direct: "Accès direct ou favori", autre: "Autre site" };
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

  async function paint() {
    view.innerHTML = `<div class="list"><div class="skel"></div></div>`;
    let d;
    try { d = await call(`/admin/stats?jours=${jours}`); }
    catch (e) { view.innerHTML = `<section class="hero"><p class="kicker">Tableau de bord</p><h1>Accès refusé</h1><p>${esc(e.message)}</p></section>`; return; }
    const T = d.totaux, C = d.comptes, rows = d.parJour;
    const today = rows[rows.length - 1] || {}, last7 = rows.slice(-7).reduce((s, r) => s + r.visiteurs, 0);
    const table = rows.slice().reverse().map((r) => `<tr><td>${short(r.jour)}</td><td>${nf(r.visiteurs)}</td><td>${nf(r.nouveaux)}</td><td>${nf(r.vues)}</td><td>${nf(r.inscriptions)}</td><td>${nf(r.pronos)}</td><td>${nf(r.chat)}</td></tr>`).join("");
    view.innerHTML = `
      <div class="back"><a href="#/compte" aria-label="Retour au compte"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></a><span>Tableau de bord</span></div>
      <section class="hero"><p class="kicker">Réservé à l'éditeur</p><h1>Tableau de bord</h1>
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
    view.querySelectorAll("[data-j]").forEach((b) => (b.onclick = () => { jours = Number(b.dataset.j); paint(); }));
    view.querySelectorAll("tbody td:first-child").forEach((td) => (td.style.textAlign = "left"));
  }
  paint();
};
