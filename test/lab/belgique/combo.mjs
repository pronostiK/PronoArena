import { run, summary } from "./bt.mjs";
import { MODEL } from "../../../src/config.js";
const base = { ...MODEL, eloMix: { ...MODEL.eloMix } };
const reset = () => { Object.assign(MODEL, base); MODEL.eloMix = { ...base.eloMix }; };
const C = { I2: ["I1", { a: 0.55, pm: 10, rw: 1 }], SP2: ["SP1", { a: 0.55, pm: 10, rw: 1 }], D2: ["D1", { pm: 10, rw: 1, promus: true }] };
for (const [code, [top, t]] of Object.entries(C)) {
  for (const [nm, on] of [["actuel", false], ["combiné", true]]) { reset(); if (on) { if (t.a) MODEL.eloMix.alpha = t.a; MODEL.priorMatches = t.pm; MODEL.recentWeight = t.rw; }
    const r = run(code, on && t.promus ? { promus: true, top } : {}); const s = (S) => { const x = summary(r, (y) => y.S === S); return x.model.toFixed(4) + " (" + Math.round(x.justeM * 100) + "%)"; };
    console.log(code.padEnd(4), nm.padEnd(8), s(2024), s(2025), s(2026), "| bookmakers 26-27", summary(r, (y) => y.S === 2026).book.toFixed(4)); }
}
