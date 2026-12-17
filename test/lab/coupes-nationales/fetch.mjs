// Télécharge jour par jour les scoreboards ESPN (sortie : raw/<ligue>.jsonl, une ligne par match)
import fs from "node:fs";
const OUT = process.argv[2];
const LEAGUES = process.env.LEAGUES ? process.env.LEAGUES.split(",") : ["esp.copa_del_rey", "ita.coppa_italia", "eng.fa", "esp.1", "esp.2", "ita.1", "ita.2", "eng.1", "eng.2", "eng.3", "eng.4"];
const start = process.env.START ? Date.parse(process.env.START) : Date.UTC(2024, 6, 1), end = process.env.END ? Date.parse(process.env.END) : Date.UTC(2026, 11, 15);
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
const jobs = [];
for (const l of LEAGUES) for (let t = start; t <= end; t += 86400000) jobs.push([l, t]);
const done = new Set(fs.existsSync(`${OUT}/done.txt`) ? fs.readFileSync(`${OUT}/done.txt`, "utf8").split("\n") : []);
let i = 0, n = 0, err = 0;
async function worker() {
  while (i < jobs.length) {
    const [l, t] = jobs[i++]; const k = `${l} ${ymd(t)}`; if (done.has(k)) continue;
    for (let a = 0; a < 4; a++) {
      try {
        const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l}/scoreboard?dates=${ymd(t)}`, { headers: { Accept: "application/json" } });
        if (!r.ok) throw new Error(r.status);
        const d = await r.json(); const lines = [];
        for (const ev of d.events || []) {
          const c = ev.competitions?.[0]; const h = c?.competitors?.find((x) => x.homeAway === "home"), w = c?.competitors?.find((x) => x.homeAway === "away");
          if (!h || !w) continue;
          lines.push(JSON.stringify({ l, id: ev.id, ts: Date.parse(ev.date), st: ev.status?.type?.name, done: !!ev.status?.type?.completed, neutral: !!c.neutralSite, h: [h.id, h.team?.displayName], a: [w.id, w.team?.displayName], hg: +h.score, ag: +w.score, hs: h.shootoutScore ?? null, as: w.shootoutScore ?? null }));
        }
        if (lines.length) fs.appendFileSync(`${OUT}/${l}.jsonl`, lines.join("\n") + "\n");
        fs.appendFileSync(`${OUT}/done.txt`, k + "\n"); n++; break;
      } catch (e) { if (a === 3) { err++; fs.appendFileSync(`${OUT}/errors.txt`, k + " " + e.message + "\n"); } else await new Promise((r) => setTimeout(r, 2000 * (a + 1))); }
    }
    if (n % 500 === 0) console.log(new Date().toISOString().slice(11, 19), n, "/", jobs.length, "erreurs", err);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log("FINI", n, "erreurs", err);
