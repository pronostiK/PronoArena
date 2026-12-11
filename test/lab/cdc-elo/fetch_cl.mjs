import fs from "node:fs";
const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", Accept: "application/json" };
const days = [];
const add = (a, b) => { if (a > b) return; for (let d = new Date(a); d <= new Date(b); d = new Date(+d + 86400000)) { const w = d.getUTCDay(); if (w === 2 || w === 3 || w === 4 || (w === 6 && d.getUTCMonth() >= 4)) days.push(d.toISOString().slice(0, 10)); } };
// Toutes les saisons depuis 2024-25, jusqu'à aujourd'hui (10/12/2026 : plus de date de fin écrite en dur)
const today = new Date().toISOString().slice(0, 10);
for (let y = 2024; y <= new Date().getUTCFullYear(); y++) { const fin = `${y + 1}-06-01`; add(`${y}-09-01`, fin < today ? fin : today); }
const recent = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10); // les 7 derniers jours sont toujours relus (matchs pas encore finis au relevé précédent)
// 11/12/2026 : SLUG = compétition ESPN (uefa.champions par défaut, uefa.europa, uefa.europa.conf), FILE = fichier de sortie
const SLUG = process.env.SLUG || "uefa.champions", FILE = process.env.FILE || "data/cl.json";
const out = {}; try { Object.assign(out, JSON.parse(fs.readFileSync(FILE))); } catch {}
let n = 0;
for (const d of days) {
  if (out[d] && d < recent) continue;
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${SLUG}/scoreboard?dates=${d.replace(/-/g, "")}`, { headers: H });
  if (r.status === 403) { console.log("403 à", d); await new Promise(r => setTimeout(r, 20000)); continue; }
  if (!r.ok) { console.log(d, r.status); continue; }
  const j = await r.json();
  out[d] = (j.events || []).map(ev => { const c = ev.competitions?.[0]; const h = c?.competitors?.find(x => x.homeAway === "home"), a = c?.competitors?.find(x => x.homeAway === "away"); return { id: ev.id, ts: Date.parse(ev.date), done: !!ev.status?.type?.completed, st: ev.status?.type?.name, h: h?.team?.displayName, a: a?.team?.displayName, hg: parseInt(h?.score), ag: parseInt(a?.score), nm: ev.name }; });
  if (++n % 20 === 0) fs.writeFileSync(FILE, JSON.stringify(out));
  await new Promise(r => setTimeout(r, 350));
}
fs.writeFileSync(FILE, JSON.stringify(out));
console.log("fini", Object.keys(out).length, "jours", Object.values(out).flat().length, "matchs");
