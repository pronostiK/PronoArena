import { run, summary } from "./bt.mjs";
for (const code of ["B1","T1","SC0"]) { const a = run(code), b = run(code, { promus: true });
for (const S of [2024, 2025, 2026]) { const x = summary(a, r => r.S === S), y = summary(b, r => r.S === S); console.log(code, S, x.n, "actuel", x.model.toFixed(4), "avec promus", y.model.toFixed(4), "bookmakers", x.book.toFixed(4)); }
const f = r => r.date >= "2026-11-20" && r.date <= "2026-11-29"; if (code==="B1") { const x = summary(a,f), y = summary(b,f); console.log("18 matchs : justes", Math.round(x.justeM*100), "→", Math.round(y.justeM*100), "Brier", x.model.toFixed(3), "→", y.model.toFixed(3)); } }
