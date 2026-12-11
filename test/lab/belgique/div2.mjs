import { run, summary } from "./bt.mjs";
import { MODEL } from "../../../src/config.js";
const base = { ...MODEL, eloMix: { ...MODEL.eloMix } };
const reset = () => { Object.assign(MODEL, base); MODEL.eloMix = { ...base.eloMix }; };
const V = [
  ["actuel", {}, () => {}],
  ["promus seuls (relégués exclus)", { promus: true, top: "TOP" }, () => {}],
  ["Elo 40 %", {}, () => (MODEL.eloMix.alpha = 0.4)],
  ["Elo 55 %", {}, () => (MODEL.eloMix.alpha = 0.55)],
  ["lissage 10", {}, () => (MODEL.priorMatches = 10)],
  ["lissage 3", {}, () => (MODEL.priorMatches = 3)],
  ["récents ×1", {}, () => (MODEL.recentWeight = 1)],
  ["récents ×2", {}, () => (MODEL.recentWeight = 2)],
];
for (const [code, top] of [["I2", "I1"], ["SP2", "SP1"], ["D2", "D1"]]) {
  for (const [nm, o, set] of V) { reset(); set(); const r = run(code, { ...o, top: o.top ? top : undefined });
    const s = (S) => summary(r, (x) => x.S === S).model.toFixed(4); console.log(code.padEnd(4), nm.padEnd(32), s(2024), s(2025), s(2026)); }
  reset();
}
