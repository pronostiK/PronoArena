// ============================================================
// DUEL PRONO — Tableau de bord privé de l'éditeur (15/12/2026)
// - POST /hit : le site signale une page vue. Aucune adresse IP ni identifiant n'est stocké : le navigateur dit lui-même
//   s'il s'agit de sa 1re visite du jour (localStorage) et d'où il vient (TikTok, Facebook, Google…). Seuls des compteurs
//   par jour sont gardés (table stats_jour), effacés après 400 jours.
// - GET /admin/stats : réservé aux comptes administrateurs (ADMIN_HASHES : empreinte SHA-256 du pseudo en minuscules,
//   jamais le pseudo lui-même dans le dépôt).
// ============================================================
import { HttpError, sha256 } from "./arena.js";
import { LEAGUES } from "./config.js";

// Empreintes des pseudos administrateurs (sha256 du pseudo en minuscules)
export const ADMIN_HASHES = new Set(["f0f4c97e9053b24b871477661614831a5ca1cbe75412baf5f36e231c56d3bd9a"]);
export const isAdmin = async (user) => !!user && ADMIN_HASHES.has(await sha256(String(user.pseudo || "").toLowerCase()));

const DAY = 86400000;
export const parisDay = (ts) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(ts));
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS stats_jour (jour TEXT NOT NULL, cle TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (jour, cle))",
];
const ready = new WeakSet();
async function schema(db) {
  if (ready.has(db)) return;
  for (const q of SCHEMA) await db.prepare(q).run();
  ready.add(db);
}

// Pages suivies (rien d'autre n'est accepté : pas de texte libre dans la base)
const PAGES = new Set(["duels", "duel", "ligue", "verdict", "arene", "compte", "doc", "autre"]);
// Provenance : réseau social ou moteur de recherche, déduit du site d'où vient le visiteur ou du paramètre ?utm_source=
export function sourceOf(ref, utm) {
  if (String(utm || "").toLowerCase() === "defi") return "defi"; // lien « Défie un pote » partagé par un joueur
  const s = `${String(utm || "")} ${String(ref || "")}`.toLowerCase();
  if (!s.trim()) return "direct";
  for (const [k, re] of [["tiktok", /tiktok/], ["facebook", /facebook|fb\.|messenger/], ["instagram", /instagram/], ["google", /google\./], ["youtube", /youtube|youtu\.be/], ["x", /twitter|t\.co\b|\bx\.com/], ["whatsapp", /whatsapp|wa\.me/], ["snapchat", /snapchat/], ["bing", /bing\./]]) if (re.test(s)) return k;
  if (/duelprono\./.test(s)) return "direct";
  return "autre";
}

export async function recordHit(env, body, now = Date.now()) {
  const db = env.DB;
  if (!db) return { success: true };
  await schema(db);
  const jour = parisDay(now);
  const page = PAGES.has(body?.page) ? body.page : "autre";
  const keys = ["vues", `page:${page}`];
  const lg = parseInt(body?.ligue);
  if (LEAGUES[lg] && (page === "ligue" || page === "duel")) keys.push(`ligue:${lg}`);
  if (body?.nouveauJour === true) { keys.push("visiteurs", `src:${sourceOf(body.ref, body.utm)}`); if (body?.premiere === true) keys.push("nouveaux"); }
  if (body?.appli === true && body?.nouveauJour === true) keys.push("appli");
  await db.batch(keys.map((k) => db.prepare("INSERT INTO stats_jour (jour, cle, n) VALUES (?1, ?2, 1) ON CONFLICT (jour, cle) DO UPDATE SET n = n + 1").bind(jour, k)));
  // Ménage : au plus une fois par jour et par instance
  if (!recordHit.menage || recordHit.menage !== jour) { recordHit.menage = jour; await db.prepare("DELETE FROM stats_jour WHERE jour < ?1").bind(parisDay(now - 400 * DAY)).run().catch(() => {}); }
  return { success: true };
}

export async function adminStats(env, user, now = Date.now(), days = 30) {
  if (!(await isAdmin(user))) throw new HttpError(403, "Page réservée à l'éditeur du site.");
  const db = env.DB;
  await schema(db);
  days = Math.min(365, Math.max(7, parseInt(days) || 30));
  const from = parisDay(now - (days - 1) * DAY), since = now - days * DAY;
  const [st, ins, pr, ch, tot] = await db.batch([
    db.prepare("SELECT jour, cle, n FROM stats_jour WHERE jour >= ?1").bind(from),
    db.prepare("SELECT cree_le FROM joueurs WHERE cree_le >= ?1").bind(since),
    db.prepare("SELECT maj_le, joueur_id, points FROM pronos WHERE maj_le >= ?1").bind(since),
    db.prepare("SELECT cle, n FROM limites WHERE cle LIKE 'chat:site:%'"),
    db.prepare(`SELECT (SELECT COUNT(*) FROM joueurs) AS joueurs, (SELECT COUNT(*) FROM pronos) AS pronos,
      (SELECT COUNT(DISTINCT joueur_id) FROM pronos WHERE maj_le >= ?1) AS actifs7, (SELECT COUNT(DISTINCT joueur_id) FROM pronos WHERE maj_le >= ?2) AS actifs30,
      (SELECT COUNT(DISTINCT joueur_id) FROM sessions WHERE expire_le > ?3) AS connectes`).bind(now - 7 * DAY, now - 30 * DAY, now),
  ]);
  const jours = [];
  for (let i = days - 1; i >= 0; i--) jours.push(parisDay(now - i * DAY));
  const row = () => ({ visiteurs: 0, nouveaux: 0, vues: 0, inscriptions: 0, pronos: 0, chat: 0 });
  const byDay = Object.fromEntries(jours.map((j) => [j, row()]));
  const sum = {};
  for (const r of st.results) {
    const d = byDay[r.jour];
    if (d && ["visiteurs", "nouveaux", "vues"].includes(r.cle)) d[r.cle] += r.n;
    sum[r.cle] = (sum[r.cle] || 0) + r.n;
  }
  for (const r of ins.results) { const d = byDay[parisDay(r.cree_le)]; if (d) d.inscriptions++; }
  for (const r of pr.results) { const d = byDay[parisDay(r.maj_le)]; if (d) d.pronos++; }
  for (const r of ch.results) { const d = byDay[r.cle.slice(10)]; if (d) d.chat += r.n; }
  const pick = (pre, name = (k) => k) => Object.entries(sum).filter(([k]) => k.startsWith(pre)).map(([k, n]) => ({ nom: name(k.slice(pre.length)), n })).sort((a, b) => b.n - a.n);
  const T = tot.results[0] || {};
  const total = (k) => Object.values(byDay).reduce((s, d) => s + d[k], 0);
  const visiteurs = total("visiteurs");
  return {
    success: true, periodeJours: days, depuis: from,
    totaux: {
      visiteurs, nouveaux: total("nouveaux"), vues: total("vues"), inscriptions: total("inscriptions"), pronos: total("pronos"), chat: total("chat"),
      appli: sum.appli || 0,
      conversion: visiteurs ? Math.round((1000 * total("inscriptions")) / visiteurs) / 10 : null, // inscriptions pour 100 visiteurs
    },
    comptes: { inscrits: T.joueurs || 0, actifs7j: T.actifs7 || 0, actifs30j: T.actifs30 || 0, connectes: T.connectes || 0, pronosTotal: T.pronos || 0 },
    parJour: jours.map((j) => ({ jour: j, ...byDay[j] })),
    provenance: pick("src:"),
    pages: pick("page:"),
    competitions: pick("ligue:", (id) => LEAGUES[id]?.name || id).slice(0, 12),
    mesureDepuis: Object.keys(sum).length ? st.results.reduce((m, r) => (r.jour < m ? r.jour : m), "9999") : null,
  };
}
