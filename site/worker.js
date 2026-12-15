// Site Duel Prono : les fichiers du dossier public/ sont servis tels quels.
// Seule exception (« Défie un pote », 15/12/2026) : duelprono.com/defi/<ligue>/<match>?de=<pseudo>&c=<1|N|2>
// renvoie une petite page avec un bel aperçu pour WhatsApp, Snapchat, Messenger (balises og:),
// puis envoie aussitôt le visiteur sur la page du match.
const API = "https://api.duelprono.com";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export async function defiPage(url, fetcher = fetch) {
  const m = url.pathname.match(/^\/defi\/(\d{1,6})\/([A-Za-z0-9:_.-]{1,40})\/?$/);
  if (!m) return null;
  const [, lg, id] = m;
  const de = url.searchParams.get("de") || "";
  const pseudo = /^[\p{L}\p{N}_-]{3,16}$/u.test(de) ? de : "";
  const c = ["1", "N", "2"].includes(url.searchParams.get("c")) ? url.searchParams.get("c") : "";
  let D = "", E = "";
  try {
    const r = await fetcher(`${API}/league-predictions?leagueId=${lg}`, { cf: { cacheTtl: 300 } });
    if (r.ok) {
      const p = ((await r.json()).predictions || []).find((x) => String(x.matchId) === id);
      if (p) { D = p.teams?.domicile?.name || ""; E = p.teams?.exterieur?.name || ""; }
    }
  } catch { /* aperçu générique */ }
  const q = new URLSearchParams({ utm_source: "defi" });
  if (pseudo) { q.set("defi", pseudo); if (c) q.set("c", c); }
  const cible = `/?${q}#/duel/${lg}/${encodeURIComponent(id)}`;
  const choix = c === "1" ? D : c === "2" ? E : c === "N" ? "le match nul" : "";
  const titre = D && E ? `⚔️ ${D} – ${E} : ${pseudo ? `${pseudo} te défie` : "relève le défi"} !` : `⚔️ ${pseudo ? `${pseudo} te défie` : "Un ami te défie"} sur Duel Prono !`;
  const desc = `${pseudo && choix ? `Son choix : ${choix}. ` : ""}Et toi, quel camp tu choisis ? Jeu gratuit, sans mise ni gain.`;
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titre)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="Duel Prono">
<meta property="og:title" content="${esc(titre)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="https://duelprono.com/icons/icon-512.png"><meta property="og:url" content="${esc(url.origin + url.pathname + url.search)}">
<meta name="twitter:card" content="summary"><meta http-equiv="refresh" content="0;url=${esc(cible)}">
</head><body style="background:#0b0d12;color:#f2f2f2;font-family:sans-serif;text-align:center;padding:40px">
<p>${esc(titre)}</p><p><a style="color:#ff8a00" href="${esc(cible)}">Ouvrir le duel</a></p>
<script>location.replace(${JSON.stringify(cible)})</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/defi/")) {
      const r = await defiPage(url);
      if (r) return r;
      return Response.redirect(url.origin + "/", 302);
    }
    return env.ASSETS.fetch(request);
  },
};
