// Monde simulé : championnats, coupes, deux saisons, fausses API football-data et ESPN, faux cache KV.
export const NOW = Date.UTC(2026, 10, 10, 17, 0); // 10 nov. 2026
export const SIM = { spDown: false, scDown: false, sdDown: false, sd429: false, sdAuth: null, spAuth: null, now: NOW, fdDown: new Set(), espnBlocked: false, mails: [], mailDown: false };
const isDone = (x) => x.ts + 2 * 3600000 < SIM.now;
const isLive = (x) => x.ts <= SIM.now && !isDone(x);
const DAY = 86400000;

let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pois = (l) => { let k = 0, p = Math.exp(-l), s = p, u = rnd(); while (u > s) { k++; p *= l / k; s += p; } return k; };

// Équipes : id -> force réelle ; même id dans le championnat et en coupe (comme les vraies API)
export const STRENGTH = {};
function teams(prefix, n, top, coef) {
  const ids = [];
  for (let i = 0; i < n; i++) { const id = `${prefix}${i}`; STRENGTH[id] = (top - (top - 0.6) * (i / (n - 1))) * coef; ids.push(id); }
  return ids;
}
export const LEAGUE_TEAMS = {
  "fd:FL1": teams("1", 18, 2.2, 0.88), "fd:PL": teams("2", 20, 2.0, 1.0), "fd:PD": teams("3", 20, 2.1, 0.96),
  "fd:SA": teams("4", 20, 1.9, 0.94), "fd:BL1": teams("5", 18, 2.1, 0.94), "fd:PPL": teams("6", 18, 2.0, 0.84),
  "fd:DED": teams("7", 18, 2.0, 0.82), "fd:ELC": teams("8", 24, 1.6, 0.7), "fd:BSA": teams("9", 20, 1.7, 0.75),
  "espn:fra.2": teams("e1", 18, 1.6, 0.7), "espn:ksa.1": teams("k1", 18, 1.7, 0.72), "espn:ita.2": teams("i2", 20, 1.6, 0.7),
  "espn:ger.2": teams("g2", 18, 1.6, 0.7), "espn:esp.2": teams("s2", 22, 1.5, 0.7),
};
// SportAPI : Turquie (16), Belgique (5), Écosse (88) — identifiants d'équipes propres à ce fournisseur
for (const [id, n] of [[16, 18], [5, 16], [88, 12]]) LEAGUE_TEAMS[`sp:${id}`] = teams(`s${id}_`, n, 1.8, 0.75);
// ESPN domestiques : on réutilise d'autres ids (fournisseur différent)
for (const k of ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "por.1", "ned.1", "bel.1", "tur.1", "sco.1", "eng.2", "bra.1"]) LEAGUE_TEAMS[`espn:${k}`] = teams(`x${k.replace(".", "")}_`, 18, 1.9, 0.85);
// 3e et 4e divisions anglaises (FA Cup)
LEAGUE_TEAMS["espn:eng.3"] = teams("x3_", 24, 1.4, 0.45); LEAGUE_TEAMS["espn:eng.4"] = teams("x4_", 24, 1.3, 0.33);

const expected = (h, a) => [1.45 * STRENGTH[h] / STRENGTH[a] ** 0.8, 1.15 * STRENGTH[a] / STRENGTH[h] ** 0.8];

function roundRobin(ids, start, end, rounds) {
  const out = []; let id = 0;
  const pairs = []; for (const h of ids) for (const a of ids) if (h !== a) pairs.push([h, a]);
  pairs.sort(() => rnd() - 0.5);
  const use = pairs.slice(0, Math.floor(pairs.length * rounds));
  use.forEach(([h, a], i) => { out.push({ h, a, ts: start + Math.floor((i / use.length) * (end - start)) }); });
  return out;
}

function playSeason(ids, start, end, rounds, cutoff) {
  return roundRobin(ids, start, end, rounds).map((m, i) => {
    const [lh, la] = expected(m.h, m.a);
    return { id: `${m.h}-${m.a}-${start}-${i}`, ...m, hg: pois(lh), ag: pois(la) };
  });
}

export const DB = {}; // "src@season" -> matches
for (const [src, ids] of Object.entries(LEAGUE_TEAMS)) {
  DB[`${src}@2025`] = playSeason(ids, Date.UTC(2025, 7, 10), Date.UTC(2026, 4, 25), 1, NOW);
  DB[`${src}@2026`] = playSeason(ids, Date.UTC(2026, 7, 10), Date.UTC(2027, 4, 25), 1, NOW);
}
// Coupes : 36 équipes tirées des championnats, phase de ligue (8 matchs chacune, 4 joués)
function cup(fromLeagues, n) {
  const ids = fromLeagues.flatMap((l) => LEAGUE_TEAMS[l].slice(0, Math.ceil(n / fromLeagues.length))).slice(0, n);
  return playSeason(ids, Date.UTC(2026, 8, 15), Date.UTC(2027, 0, 30), 8 / (n - 1), NOW);
}
// Sources de secours ESPN : exactement les mêmes matchs que football-data, avec des identifiants ESPN
const MIRROR = { "fd:FL1": "espn:fra.1", "fd:PL": "espn:eng.1", "fd:PD": "espn:esp.1", "fd:SA": "espn:ita.1", "fd:BL1": "espn:ger.1", "fd:PPL": "espn:por.1", "fd:DED": "espn:ned.1", "fd:ELC": "espn:eng.2", "fd:BSA": "espn:bra.1" };
for (const [fd, es] of Object.entries(MIRROR)) {
  LEAGUE_TEAMS[es] = LEAGUE_TEAMS[fd].map((id) => { STRENGTH["e" + id] = STRENGTH[id]; return "e" + id; });
  for (const y of [2025, 2026]) DB[`${es}@${y}`] = DB[`${fd}@${y}`].map((m) => ({ ...m, id: "E" + m.id, h: "e" + m.h, a: "e" + m.a }));
}
// Coupes nationales (ESPN) : clubs des championnats suivis + petits clubs amateurs (aucun championnat suivi)
export const AMATEURS = {};
function nationalCup(code, leagues) {
  const am = Array.from({ length: 8 }, (_, i) => { const id = `am_${code}_${i}`; STRENGTH[id] = 0.35; return id; });
  AMATEURS[code] = new Set(am);
  const ids = [...leagues.flatMap((l) => LEAGUE_TEAMS[l].slice(0, 5)), ...am];
  // comme en vrai, les tours se jouent en semaine, le soir, tous à la même heure (un mercredi sur deux, 20 h UTC)
  const WEEK = 7 * 86400000, W0 = Date.UTC(2026, 8, 30, 20); // mercredi 30/09/2026
  return playSeason(ids, Date.UTC(2026, 9, 1), Date.UTC(2027, 3, 30), 0.25, NOW).map((m) => ({ ...m, id: `${code}-${m.id}`, ts: W0 + Math.round((m.ts - W0) / (2 * WEEK)) * 2 * WEEK }));
}
DB["espn:esp.copa_del_rey@2026"] = nationalCup("cdr", ["espn:esp.1", "espn:esp.2"]);
DB["espn:ita.coppa_italia@2026"] = nationalCup("ci", ["espn:ita.1", "espn:ita.2"]);
DB["espn:eng.fa@2026"] = nationalCup("fa", ["espn:eng.1", "espn:eng.2", "espn:eng.3", "espn:eng.4"]);
DB["espn:eng.league_cup@2026"] = nationalCup("lc", ["espn:eng.1", "espn:eng.2", "espn:eng.3", "espn:eng.4"]);
DB["fd:CL@2026"] = cup(["fd:PL", "fd:PD", "fd:SA", "fd:BL1", "fd:FL1", "fd:PPL", "fd:DED"], 36);
DB["espn:uefa.champions@2026"] = cup(["espn:eng.1", "espn:esp.1", "espn:ita.1", "espn:ger.1", "espn:fra.1"], 36);
DB["espn:uefa.europa@2026"] = cup(["espn:eng.1", "espn:esp.1", "espn:ita.1", "espn:ger.1", "espn:fra.1", "espn:por.1", "espn:ned.1", "espn:bel.1", "espn:tur.1"], 36);
DB["espn:uefa.europa.conf@2026"] = cup(["espn:bel.1", "espn:sco.1", "espn:tur.1", "espn:ned.1"], 36);
DB["espn:uefa.nations@2026"] = playSeason(Array.from({ length: 16 }, (_, i) => { STRENGTH[`n${i}`] = 2 - i * 0.08; return `n${i}`; }), Date.UTC(2026, 8, 5), Date.UTC(2027, 2, 30), 0.4, NOW);
// CAN (SportAPI, compétition 72) : deux groupes de 4 sélections africaines, matchs aller-retour
const AFRICA = ["Egypt", "Morocco", "Senegal", "Nigeria", "Cameroon", "Ghana", "Tunisia", "Mali"];
AFRICA.forEach((_, i) => { STRENGTH[`c${i}`] = 2 - i * 0.12; });
DB["sp:72@2026"] = [["c0", "c2", "c4", "c6"], ["c1", "c3", "c5", "c7"]].flatMap((g, gi) => playSeason(g, Date.UTC(2026, 8, 3), Date.UTC(2026, 11, 20), 1, NOW).map((m) => ({ ...m, id: `can${gi}${m.id}` })));
// Un match en cours pour tester le "direct"
DB["fd:FL1@2026"].find((m) => m.ts > NOW).ts = NOW - 30 * 60000;

export const calls = { fd: 0, espn: 0, h2h: 0, sp: 0 };
// Cartons jaunes, rouges, fautes, hors-jeu, corners d'une équipe dans un match (déterministe, pour vérifier l'affichage)
export function simBox(id, side) {
  let h = side === "home" ? 7 : 13; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return [h % 5, h % 11 === 0 ? 1 : 0, 8 + (h % 10), h % 4, 2 + (h % 7)];
}
// Ligue des Nations simulée : de vraies sélections (les notes Elo se retrouvent par le nom)
export const NATIONS = ["Spain", "France", "England", "Portugal", "Netherlands", "Belgium", "Italy", "Germany", "Croatia", "Denmark", "Turkey", "Switzerland", "Czechia", "Bosnia-Herzegovina", "Norway", "San Marino"];
const AFRICA_NAMES = AFRICA;
// Sources de secours ESPN (ids « e… ») : même club que chez football-data, écrit autrement (comme en vrai : « Équipe 12 » / « Equipe 12 FC »)
const teamName = (id) => (/^n\d+$/.test(id) ? NATIONS[+id.slice(1)] : /^c\d+$/.test(id) ? AFRICA_NAMES[+id.slice(1)] : /^e\d+$/.test(id) ? `Equipe ${id.slice(1)} FC` : `Équipe ${id}`);
export function installFetch() {
  globalThis.fetch = async (url, opts) => {
    const u = new URL(url);
    let m;
    if ((m = u.pathname.match(/\/v4\/matches\/(.+)\/head2head/))) {
      calls.h2h++;
      const [h, a] = m[1].split("-");
      const all = Object.values(DB).flat().filter((x) => isDone(x) && ((x.h === h && x.a === a) || (x.h === a && x.a === h)));
      return { ok: true, json: async () => ({ matches: all.map((x) => ({ status: "FINISHED", utcDate: new Date(x.ts).toISOString(), homeTeam: { id: x.h, name: `Équipe ${x.h}` }, awayTeam: { id: x.a, name: `Équipe ${x.a}` }, score: { fullTime: { home: x.hg, away: x.ag } } })) }) };
    }
    if ((m = u.pathname.match(/\/v4\/competitions\/(\w+)\/matches/))) {
      calls.fd++;
      if (SIM.fdDown.has(m[1])) return { ok: false, status: 503 };
      const list = DB[`fd:${m[1]}@${u.searchParams.get("season")}`];
      if (!list) return { ok: false, status: 404 };
      return { ok: true, json: async () => ({ matches: list.map((x) => ({ id: x.id, utcDate: new Date(x.ts).toISOString(), status: isDone(x) ? "FINISHED" : isLive(x) ? "IN_PLAY" : "TIMED", homeTeam: { id: x.h, name: `Équipe ${x.h}`, crest: `${x.h}.png` }, awayTeam: { id: x.a, name: `Équipe ${x.a}`, crest: `${x.a}.png` }, score: { fullTime: { home: isDone(x) ? x.hg : null, away: isDone(x) ? x.ag : null } } })) }) };
    }
    if ((m = u.pathname.match(/^\/api\/fixtures\/date\/(\d{4}-\d{2}-\d{2})$/)) && u.hostname === "sportapi.ai") {
      calls.sp++; SIM.spAuth = opts?.headers?.["X-Api-Key"];
      if (SIM.spDown) return { ok: false, status: 429 };
      // Comme le vrai SportAPI : toutes les compétitions du jour dans la même réponse (+ des compétitions qu'on ne suit pas)
      const rows = [];
      for (const [k, list] of Object.entries(DB)) {
        if (!k.startsWith("sp:")) continue;
        const lid = Number(k.slice(3).split("@")[0]);
        for (const x of list) if (new Date(x.ts).toISOString().slice(0, 10) === m[1]) rows.push({ id: x.id, league_id: lid, status: isDone(x) ? "FT" : isLive(x) && !(x.lateUntil && SIM.now < x.lateUntil) ? "LIVE" : "Scheduled", kickoff_utc: new Date(x.ts).toISOString(), home_id: x.h, away_id: x.a, home_team: teamName(x.h), away_team: teamName(x.a), home_logo: `${x.h}.png`, away_logo: `${x.a}.png`, home_score: isDone(x) ? x.hg : isLive(x) && !(x.lateUntil && SIM.now < x.lateUntil) ? x.lh ?? 0 : null, away_score: isDone(x) ? x.ag : isLive(x) && !(x.lateUntil && SIM.now < x.lateUntil) ? x.la ?? 0 : null, minute: isLive(x) ? (x.ht ? "HT" : 30) : null });
      }
      rows.push({ id: "z" + m[1], league_id: 999, status: "FT", kickoff_utc: m[1] + "T12:00:00Z", home_id: "q1", away_id: "q2", home_team: "Autre A", away_team: "Autre B", home_score: 1, away_score: 0 });
      return { ok: true, json: async () => ({ success: true, date: m[1], data: rows }) };
    }
    if (u.hostname === "sportscore.com" && (m = u.pathname.match(/^\/api\/v1\/fixtures\/$/))) {
      // SportScore : une compétition et un jour par appel ; noms d'équipes écrits autrement que chez SportAPI (suffixe « KV »)
      calls.sc = (calls.sc || 0) + 1; SIM.scAuth = opts?.headers?.["X-Api-Key"] ?? null;
      if (SIM.scDown) return { ok: false, status: 503 };
      const lid = { "belgian-pro-league": 5, "scottish-premiership": 88, "caf-africa-cup-of-nations": 72, "turkish-super-league": 16 }[u.searchParams.get("competition")], day = u.searchParams.get("date");
      const rows = (DB[`sp:${lid}@2026`] || []).filter((x) => new Date(x.ts).toISOString().slice(0, 10) === day).map((x) => {
        const late = x.lateUntil && SIM.now < x.lateUntil, live = isLive(x) && !late;
        return { home: teamName(x.h) + (lid === 5 ? " KV" : ""), away: teamName(x.a) + (lid === 5 ? " KV" : ""), home_logo: `https://sportscore.com/media/logos/club-${x.h}.png`, away_logo: `https://sportscore.com/media/logos/club-${x.a}.png`, home_score: isDone(x) ? String(x.hg) : live ? String(x.lh ?? 0) : null, away_score: isDone(x) ? String(x.ag) : live ? String(x.la ?? 0) : null,
          status: isDone(x) ? "finished" : live ? "live" : "upcoming", status_text: isDone(x) ? "Ended" : live ? (x.ht ? "Half time" : x.second ? "2nd half" : "1st half") : "Not started", time: new Date(x.ts).toISOString().replace("Z", "+00:00"), competition: lid === 16 ? "Süper Lig" : "x" };
      });
      return { ok: true, json: async () => ({ sport: "football", date: day, count: rows.length, matches: rows }) };
    }
    if (u.hostname === "api.soccer-data.co") {
      // Soccer Data (xG) : compétitions, matchs terminés, xG par match
      calls.sd = (calls.sd || 0) + 1; SIM.sdAuth = opts?.headers?.["X-Api-Key"] ?? null;
      if (SIM.sd429) return { ok: false, status: 429 };
      if (SIM.sdDown) return { ok: false, status: 503 };
      const SD = { PL: ["Premier League", "England"], PD: ["La Liga", "Spain"], SA: ["Serie A", "Italy"], BL1: ["Bundesliga", "Germany"], FL1: ["Ligue 1", "France"] };
      const sdName = (id) => `Équipe ${id} FC`;
      if ((m = u.pathname.match(/^\/v1\/competitions$/))) {
        const q = (u.searchParams.get("search") || "").toLowerCase().replace("laliga", "la liga");
        const hit = Object.entries(SD).filter(([, [n, c]]) => n.toLowerCase() === q && c === u.searchParams.get("country"));
        return { ok: true, json: async () => ({ data: hit.map(([code, [n, c]]) => ({ id: `competition_${code}`, name: n, country: c, type: "league", xg_available: true })), meta: { page: 1, total: hit.length } }) };
      }
      if ((m = u.pathname.match(/^\/v1\/competitions\/competition_(\w+)$/))) return { ok: true, json: async () => ({ data: { id: `competition_${m[1]}`, current_season_id: `season_${m[1]}` } }) };
      if (u.pathname === "/v1/matches") {
        const code = String(u.searchParams.get("competition_id")).replace("competition_", "");
        const list = (DB[`fd:${code}@2026`] || []).filter(isDone).sort((a, b) => b.ts - a.ts).slice(0, 100);
        return { ok: true, json: async () => ({ data: list.map((x) => ({ id: `match_${x.id}`, utc_date: new Date(x.ts).toISOString(), status: "finished", home_team: { id: x.h, name: sdName(x.h) }, away_team: { id: x.a, name: sdName(x.a) }, xg_available: true })) }) };
      }
      if ((m = u.pathname.match(/^\/v1\/matches\/match_(.+)\/stats$/))) {
        const x = Object.entries(DB).filter(([k]) => k.startsWith("fd:")).flatMap(([, v]) => v).find((y) => String(y.id) === m[1]);
        if (!x) return { ok: false, status: 404 };
        return { ok: true, json: async () => ({ data: { overview: { expected_goals: { all: { home: Math.round((0.7 + 0.5 * x.hg) * 100) / 100, away: Math.round((0.5 + 0.5 * x.ag) * 100) / 100 } } } } }) };
      }
      return { ok: false, status: 404 };
    }
    if (u.hostname === "sports.bzzoiro.com") {
      // Bzzoiro (xG) : ligues, saisons, matchs terminés, stats par match
      calls.bz = (calls.bz || 0) + 1; SIM.bzAuth = opts?.headers?.Authorization ?? null;
      if (SIM.bz429) return { ok: false, status: 429 };
      if (SIM.bzDown) return { ok: false, status: 503 };
      const BZ = { PL: [1, "Premier League", "England"], PD: [2, "La Liga", "Spain"], SA: [3, "Serie A", "Italy"], BL1: [4, "Bundesliga", "Germany"], FL1: [5, "Ligue 1", "France"], FL2: [89, "Ligue 2", "France"] };
      // Ligue 2 : matchs de la source ESPN fra.2, mêmes noms qu'ESPN ; comme en vrai (sonde du 20/11) : effectifs tous « available », compo probable pour chaque match
      const l2 = (code) => code === "FL2";
      const bzList = (code) => (l2(code) ? DB["espn:fra.2@2026"] : DB[`fd:${code}@2026`]) || [];
      const bzTid = (code, id) => (l2(code) ? 7000 + Number(String(id).replace(/\D/g, "")) : 5000 + Number(id));
      const bzName = (id) => (/^e\d+$/.test(id) ? teamName(id) : `Équipe ${id} FC`);
      if (u.pathname === "/api/v2/leagues/") {
        const rows = Object.values(BZ).filter(([, , c]) => c === u.searchParams.get("country")).map(([id, n]) => ({ id, name: n, is_women: false }));
        rows.push({ id: 99, name: "Premier League", is_women: true });
        return { ok: true, json: async () => ({ results: rows }) };
      }
      if ((m = u.pathname.match(/^\/api\/v2\/leagues\/(\d+)\/seasons\/$/))) return { ok: true, json: async () => ({ results: [{ id: 100 + Number(m[1]), year: 2025 }, { id: 200 + Number(m[1]), year: 2026 }] }) };
      // Absents : matchs à venir (date_from / date_to) et effectifs
      if (u.pathname === "/api/v2/events/" && u.searchParams.get("date_from")) {
        calls.bzAbs = (calls.bzAbs || 0) + 1;
        const code = Object.entries(BZ).find(([, v]) => v[0] === Number(u.searchParams.get("league_id")))?.[0];
        const f = Date.parse(u.searchParams.get("date_from") + "T00:00:00Z"), to = Date.parse(u.searchParams.get("date_to") + "T00:00:00Z") + DAY;
        const list = bzList(code).filter((x) => !isDone(x) && x.ts >= f && x.ts < to);
        return { ok: true, json: async () => ({ results: list.map((x) => ({ id: x.id, event_date: new Date(x.ts).toISOString(), status: "notstarted", home_team: bzName(x.h), away_team: bzName(x.a), home_team_id: bzTid(code, x.h), away_team_id: bzTid(code, x.a) })) }) };
      }
      if ((m = u.pathname.match(/^\/api\/v2\/events\/([^/]+)\/lineups\/$/))) {
        calls.bzAbs = (calls.bzAbs || 0) + 1; calls.bzLineups = (calls.bzLineups || 0) + 1;
        const x = (DB["espn:fra.2@2026"] || []).find((y) => String(y.id) === m[1]);
        if (!x) return { ok: false, status: 404 };
        const POSL = ["G", "D", "D", "D", "D", "M", "M", "M", "F", "F", "F"], PRE = ["Lucas", "Hugo", "Théo", "Nathan", "Enzo", "Louis", "Jules", "Adam", "Noah", "Sacha", "Tom"];
        const side = (id, k) => ({ team_id: bzTid("FL2", id), team_name: bzName(id), formation: k ? "4-3-3" : "4-2-3-1", confidence: k ? 0.682 : 0.655,
          players: POSL.map((q, i) => ({ id: i, name: `${PRE[i]} Probable${i + 1}`, short_name: `${PRE[i][0]}. Probable${i + 1}`, position: q, jersey_number: i + 1, ai_score: 0.5 })), substitutes: [] });
        return { ok: true, json: async () => ({ event_id: x.id, lineup_status: "predicted", beta: true, lineups: { home: side(x.h, 0), away: side(x.a, 1) }, unavailable_players: { home: [], away: [] }, updated_at: new Date(SIM.now).toISOString() }) };
      }
      if ((m = u.pathname.match(/^\/api\/v2\/teams\/(\d+)\/squad\/$/))) {
        calls.bzAbs = (calls.bzAbs || 0) + 1; calls.bzSquad = (calls.bzSquad || 0) + 1;
        const id = Number(m[1]);
        if (id >= 7000) return { ok: true, json: async () => ({ count: 2, players: [1, 2].map((i) => ({ id: id * 100 + i, name: `X Y${i}`, short_name: `X. Y${i}`, availability: "available", position: "M" })), team_id: id }) };
        const PRE = ["Lucas", "Hugo", "Théo", "Nathan", "Enzo", "Louis", "Jules"], NOM = ["Martin", "Bernard", "Petit", "Durand", "Moreau", "Laurent", "Garnier"];
        const POSB = ["G", "G", "D", "D", "M", "F"];
        // Le n° 3 est le titulaire n° 9 du dernier match (onze simulé « J. Joueur1…11 ») pour une équipe sur deux
        const nm = (i) => (i === 3 && id % 2 === 0 ? ["Jean Joueur9", "J. Joueur9"] : [`${PRE[(id + i) % 7]} ${NOM[(id * 3 + i) % 7]}`, `${PRE[(id + i) % 7][0]}. ${NOM[(id * 3 + i) % 7]}`]);
        const p = (i, availability, injury_type = "", ret = null) => ({ id: id * 100 + i, name: nm(i)[0], short_name: nm(i)[1], availability, injury_type, injury_expected_return: ret, position: POSB[i], jersey_number: i });
        const squad = [p(1, "available"), p(2, "available"), ...(id % 3 === 0 ? [p(3, "injured", "Ankle Injury")] : [p(3, "injured", "Knee Injury", "2026-12-01"), p(4, "doubtful", "Hamstring"), p(5, "suspended", "Red card")])];
        return { ok: true, json: async () => ({ count: squad.length, players: squad, team_id: id }) }; // forme réelle de Bzzoiro
      }
      if (u.pathname === "/api/v2/events/") {
        const code = Object.entries(BZ).find(([, v]) => v[0] === Number(u.searchParams.get("league_id")))?.[0];
        const off = Number(u.searchParams.get("offset") || 0), lim = Number(u.searchParams.get("limit") || 200);
        const yr = Number(u.searchParams.get("season_id")) < 200 ? 2025 : 2026; // saisons : 100 + id = 2025, 200 + id = 2026
        const all = (DB[`fd:${code}@${yr}`] || []).filter(isDone).sort((a, b) => b.ts - a.ts);
        const page = all.slice(off, off + lim);
        return { ok: true, json: async () => ({ results: page.map((x) => ({ id: x.id, event_date: new Date(x.ts).toISOString(), home_team: bzName(x.h), away_team: bzName(x.a), home_score: x.hg, away_score: x.ag, has_xg: true })), next: off + lim < all.length ? "more" : null }) };
      }
      if ((m = u.pathname.match(/^\/api\/v2\/events\/(.+)\/stats\/$/))) {
        const x = Object.entries(DB).filter(([k]) => k.startsWith("fd:")).flatMap(([, v]) => v).find((y) => String(y.id) === m[1]);
        if (!x) return { ok: false, status: 404 };
        const est = SIM.bzEstimated;
        return { ok: true, json: async () => ({ stats: { home: { xg: { actual: Math.round((0.9 + 0.4 * x.hg) * 100) / 100, estimated: est } }, away: { xg: { actual: Math.round((0.6 + 0.4 * x.ag) * 100) / 100, estimated: est } } }, shotmap: [] }) };
      }
      return { ok: false, status: 404 };
    }
    if (u.hostname === "api.resend.com") { const b = JSON.parse(opts?.body || "{}"); SIM.mails.push({ ...b, auth: opts?.headers?.Authorization }); return { ok: !SIM.mailDown, status: SIM.mailDown ? 500 : 200, json: async () => ({ id: "m" + SIM.mails.length }) }; }
    // football-data.co.uk : CSV des résultats avec corners (noms écrits autrement que chez le robot, comme en vrai)
    if (u.hostname === "www.football-data.co.uk" && (m = u.pathname.match(/^\/mmz4281\/(\d{2})\d{2}\/(\w+)\.csv$/))) {
      calls.csv = (calls.csv || 0) + 1;
      const src = { F1: "fd:FL1", E0: "fd:PL", SP1: "fd:PD", I1: "fd:SA", D1: "fd:BL1", N1: "fd:DED", E1: "fd:ELC", F2: "espn:fra.2" }[m[2]];
      const list = src && DB[`${src}@20${m[1]}`];
      if (!list || SIM.csvDown) return { ok: false, status: 404 };
      const d2 = (ts) => { const d = new Date(ts); return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`; };
      const nm = (id) => (SIM.csvRename?.[id] ?? `Club ${id}`);
      const rows = list.filter(isDone).map((x) => [d2(x.ts), nm(x.h), nm(x.a), x.hg, x.ag, 2 + ((x.hg * 3 + x.ag + x.ts / 3600000) % 7 | 0), 1 + ((x.ag * 3 + x.hg + x.ts / 7200000) % 6 | 0)]);
      const text = "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC\n" + rows.map((r) => [m[2], ...r].join(",")).join("\n");
      return { ok: true, status: 200, text: async () => text };
    }
    if (u.hostname === "raw.githubusercontent.com") { calls.seed = (calls.seed || 0) + 1; return { ok: false, status: 404 }; }
    if (SIM.espnBlocked && u.hostname.includes("espn")) { calls.espnRefus = (calls.espnRefus || 0) + 1; return { ok: false, status: 403 }; }
    if ((m = u.pathname.match(/\/soccer\/([\w.]+)\/summary/))) {
      calls.compos = (calls.compos || 0) + 1;
      const ev = Object.values(DB).flat().find((x) => x.id === u.searchParams.get("event"));
      if (!ev) return { ok: false, status: 404 };
      if (SIM.noRostersL2 && m[1] === "fra.2") return { ok: true, json: async () => ({ rosters: [], boxscore: { teams: [] } }) }; // Ligue 2 sans onze (constaté sur le vrai site le 20/11)
      const POS = ["G", "RB", "CD-R", "CD-L", "LB", "DM", "CM-R", "CM-L", "RW", "LW", "F"];
      const roster = (id, side) => ({ homeAway: side, formation: "4-3-3", team: { id }, roster: POS.map((q, i) => ({ starter: true, jersey: String(i + 1), formationPlace: i + 1, position: { abbreviation: q }, athlete: { shortName: `J. Joueur${i + 1}`, displayName: `Jean Joueur${i + 1}` } })).concat([{ starter: false, jersey: "12", athlete: { shortName: "Remplaçant" } }]) });
      // Chiffres du match (cartons, fautes, hors-jeu, corners), comme la vraie fiche ESPN : chaînes de caractères, équipe à domicile pas toujours en premier
      const box = (id, side) => ({ homeAway: side, team: { id }, statistics: SIM.noBox ? [] : simBox(ev.id, side).map((v, i) => ({ name: ["yellowCards", "redCards", "foulsCommitted", "offsides", "wonCorners"][i], displayValue: String(v) })).concat([{ name: "possessionPct", displayValue: "50" }]) });
      return { ok: true, json: async () => ({ rosters: [roster(ev.h, "home"), roster(ev.a, "away")], boxscore: { teams: [box(ev.a, "away"), box(ev.h, "home")] } }) };
    }
    if ((m = u.pathname.match(/\/soccer\/([\w.]+)\/scoreboard/))) {
      calls.espn++;
      const parts = u.searchParams.get("dates").split("-").map((d) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)));
      const [f, t] = [parts[0], parts[1] ?? parts[0]];
      if (parts.length > 1) return { ok: false, status: 400 }; // comme le vrai ESPN : un seul jour par appel
      const list = [...(DB[`espn:${m[1]}@2025`] || []), ...(DB[`espn:${m[1]}@2026`] || [])].filter((x) => x.ts >= f && x.ts < t + DAY);
      return { ok: true, json: async () => ({ events: list.map((x) => ({ id: x.id, date: new Date(x.ts).toISOString(), status: { displayClock: isLive(x) ? x.clock || "30'" : "0'", type: { name: isDone(x) ? "STATUS_FULL_TIME" : isLive(x) ? (x.ht ? "STATUS_HALFTIME" : "STATUS_IN_PROGRESS") : "STATUS_SCHEDULED", state: isDone(x) ? "post" : isLive(x) ? "in" : "pre", completed: isDone(x) } }, competitions: [{ competitors: [{ id: x.h, homeAway: "home", score: isDone(x) ? String(x.hg) : String((isLive(x) && x.lh) || 0), team: { displayName: x.hn || teamName(x.h), logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${x.h}.png` } }, { id: x.a, homeAway: "away", score: isDone(x) ? String(x.ag) : String((isLive(x) && x.la) || 0), team: { displayName: x.an || teamName(x.a), logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${x.a}.png` } }] }] })) }) };
    }
    throw new Error("URL inattendue " + url);
  };
}

export function makeKV() {
  const store = new Map(); const stats = { reads: 0, writes: 0 };
  return { store, stats, PRONO_CACHE: {
    get: async (k) => { stats.reads++; return store.get(k) ?? null; },
    put: async (k, v) => { stats.writes++; store.set(k, v); },
    delete: async (k) => { store.delete(k); },
  } };
}

// Fausse base D1 : un vrai SQLite en mémoire (le même moteur que D1), avec le schéma du dépôt
export async function makeD1() {
  const { DatabaseSync } = await import("node:sqlite");
  const fs = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const stats = { queries: 0 };
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    _run() {
      stats.queries++;
      const s = db.prepare(sql);
      if (/^\s*(SELECT|WITH)/i.test(sql)) return { results: s.all(...args), meta: {} };
      const r = s.run(...args);
      return { results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    async all() { return this._run(); },
    async run() { return this._run(); },
    async first() { return this._run().results[0] ?? null; },
  });
  return { stats, raw: db, DB: { prepare: (sql) => stmt(sql), batch: async (list) => list.map((s) => s._run()) } };
}
