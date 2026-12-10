import { run, summary } from "./bt.mjs";
for (const code of process.argv.slice(2)) { const a = run(code), b = run(code, { promus: true }); let win = 0;
  for (const S of [2024, 2025, 2026]) { const x = summary(a, r => r.S === S), y = summary(b, r => r.S === S); if (y.model < x.model) win++; console.log(code, S, x.n, "actuel", x.model.toFixed(4), "promus", y.model.toFixed(4), "bookmakers", x.book.toFixed(4)); }
  console.log(code, win === 3 ? "→ MEILLEUR PARTOUT" : `→ meilleur ${win}/3, non retenu`); }
