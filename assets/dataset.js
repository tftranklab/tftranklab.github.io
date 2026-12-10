"use strict";

window.RankLabDataset = (() => {
  const serverNames = Object.freeze({
    na1: "North America", br1: "Brazil", la1: "Latin America North", la2: "Latin America South",
    euw1: "Europe West", eun1: "Europe Nordic & East", tr1: "Türkiye", ru: "Russia",
    kr: "Korea", jp1: "Japan", oc1: "Oceania", sg2: "Singapore", tw2: "Taiwan",
    vn2: "Vietnam", ph2: "Philippines", th2: "Thailand",
  });
  const tiers = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
  const id = (value, prefix) => typeof value === "string" && new RegExp("^" + prefix + "-[a-f0-9]{20}$").test(value);
  const finite = (value, low = 0, high = 1) => Number.isFinite(value) && value >= low && value <= high;
  const integer = (value, low = 0, high = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && finite(value, low, high);
  const text = (value) => typeof value === "string" && value.length > 0 && value.length <= 120;
  const utc = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace(".000Z", "Z") === value;
  const localIcon = /^assets\/champions\/\d+\.\d+\.\d+\/[\w.-]+\.(?:png|webp|jpg)$/i;
  const officialIcon = /^https:\/\/ddragon\.leagueoflegends\.com\/cdn\/\d+\.\d+\.\d+\/img\/tft-champion\/[\w.-]+\.(?:png|webp|jpg)$/i;
  const validIcon = (value) => typeof value === "string" && (localIcon.test(value) || officialIcon.test(value));
  const array = (values, test, size) => Array.isArray(values) && (size === undefined || values.length === size) && values.every(test);
  const pair = (values, low, high) => array(values, v => finite(v, low, high), 2) && values[0] <= values[1];
  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const close = (a, b) => Math.abs(a - b) <= 1e-9;
  const scope = (d) => ({ set: String(d.set), build: d.balanceId, server: d.server,
    tier: d.minSeedRank, window: String(d.windowHours), snapshot: d.windowEnd });
  const matches = (d, selection, exclude) => Object.entries(scope(d)).every(([key, value]) =>
    key === exclude || !selection[key] || selection[key] === value);

  function composition(row) {
    if (!row || !id(row.id, "c") || !text(row.name) || !integer(row.boards, 30)
        || !integer(row.lobbies, 20, row.boards) || !finite(row.score, 0, 100)
        || !finite(row.expectedPlacement, 1, 8) || !finite(row.firstPlace) || !finite(row.topFour)
        || !array(row.placementProbabilities, v => finite(v), 8)
        || !pair(row.scoreInterval, 0, 100) || !array(row.cdfIntervals, v => pair(v, 0, 1), 7)
        || !finite(row.dependencySupport, 0, row.boards)
        || !["provisional", "comparative", "supported"].includes(row.reliability)
        || (row.comparativeRank !== null && (!pair(row.comparativeRank, 1, 1000000)
          || !row.comparativeRank.every(Number.isInteger)))) return false;
    const p = row.placementProbabilities;
    const avg = sum(p.map((v, i) => v * (i + 1)));
    const cdf = row.cdfIntervals.every(([lo, hi], i) => {
      const estimate = sum(p.slice(0, i + 1));
      return estimate >= lo - 1e-9 && estimate <= hi + 1e-9;
    });
    const unit = (u) => u && text(u.name) && (u.icon === null || validIcon(u.icon));
    const rel = row.stability;
    return close(sum(p), 1) && close(row.firstPlace, p[0]) && close(row.topFour, sum(p.slice(0, 4)))
      && close(avg, row.expectedPlacement) && close((8 - avg) * 100 / 7, row.score)
      && row.score >= row.scoreInterval[0] - 1e-9 && row.score <= row.scoreInterval[1] + 1e-9 && cdf
      && array(row.core, unit) && array(row.carries, unit) && array(row.board, unit)
      && ["recurring", "aggregate"].includes(row.boardType) && array(row.principalTraits, text)
      && array(row.variants, v => v && array(v.champions, unit) && integer(v.boards, 20, row.boards)
        && integer(v.lobbies, 20, Math.min(v.boards, row.lobbies)))
      && (row.meanSimilarity === null || finite(row.meanSimilarity)) && (row.meanMargin === null || finite(row.meanMargin))
      && typeof row.pareto === "boolean"
      && (rel === null || (rel && integer(rel.draws, 1) && finite(rel.firstFrequency)
        && pair(rel.scoreRange, 0, 100) && array(rel.rankFrequencies,
          v => Array.isArray(v) && v.length === 2 && integer(v[0], 1) && finite(v[1]))
        && close(sum(rel.rankFrequencies.map(v => v[1])), 1)));
  }

  function frontier(value, ids) {
    const refs = (v) => array(v, r => ids.has(r)) && new Set(v).size === v.length;
    const intervals = value?.intervals;
    if (!array(intervals, (r) => r && Number.isFinite(r.from) && r.from >= 0
        && (r.to === null || (Number.isFinite(r.to) && r.to > r.from))
        && refs(r.groups) && r.groups.length)
        || !array(value.ties, (r) => r && Number.isFinite(r.k) && r.k >= 0
          && /^\d+(?:\/\d+)?$/.test(r.exactK) && refs(r.groups) && r.groups.length)
        || !refs(value.pureFirst)) return false;
    if (!ids.size) return !intervals.length && !value.ties.length && !value.pureFirst.length;
    return intervals.length > 0 && intervals[0].from === 0 && intervals.at(-1).to === null
      && value.ties.length === intervals.length && value.pureFirst.length > 0
      && intervals.every((r, i) => r.from === value.ties[i].k && (!i || r.from === intervals[i - 1].to));
  }

  function validate(payload) {
    if (!payload || payload.schemaVersion !== 2 || !["synthetic", "riot"].includes(payload.source)
        || !utc(payload.generatedAt) || !array(payload.datasets, d => Boolean(d)) || !payload.datasets.length) {
      throw new Error("Unrecognized dataset release");
    }
    const keys = new Set();
    const ids = new Set();
    const builds = new Map();
    for (const d of payload.datasets) {
      if (!id(d.id, "d") || !id(d.balanceId, "b") || !text(d.buildLabel) || !integer(d.set, 1, 999)
          || !(Object.hasOwn(serverNames, d.server)) || !tiers.includes(d.minSeedRank) || !integer(d.windowHours, 1, 720)
          || ![d.windowStart, d.windowEnd, d.observedFrom, d.observedTo].every(utc)
          || Date.parse(d.windowEnd) - Date.parse(d.windowStart) !== d.windowHours * 3600000
          || !(d.windowStart <= d.observedFrom && d.observedFrom <= d.observedTo && d.observedTo < d.windowEnd
            && d.windowEnd <= payload.generatedAt)
          || !integer(d.lobbies, 1) || d.boards !== 8 * d.lobbies
          || ![d.classifiedBoards, d.ambiguousBoards, d.unclassifiedBoards].every(v => integer(v, 0, d.boards))
          || d.classifiedBoards + d.ambiguousBoards + d.unclassifiedBoards !== d.boards
          || d.queue !== "Standard Ranked" || typeof d.adequate !== "boolean" || !finite(d.confidence, 0, 1)
          || !finite(d.alpha, .000001, 1000000) || (payload.source === "synthetic" ? d.balanceStatus !== "demo-reference"
            : !["reported", "unresolved"].includes(d.balanceStatus))
          || !array(d.compositions, composition)
          || sum(d.compositions.map(r => r.boards)) > d.classifiedBoards) throw new Error("Invalid dataset metadata or composition estimates");
      const tuple = JSON.stringify(scope(d));
      const build = JSON.stringify([d.set, d.buildLabel, d.balanceStatus]);
      if (ids.has(d.id) || keys.has(tuple) || (builds.has(d.balanceId) && builds.get(d.balanceId) !== build)) {
        throw new Error("Duplicate or inconsistent dataset scope");
      }
      ids.add(d.id);
      keys.add(tuple);
      builds.set(d.balanceId, build);
      const peers = new Set(d.compositions.map(r => r.id));
      const comparable = new Set(d.compositions.filter(r => r.comparativeRank).map(r => r.id));
      if (peers.size !== d.compositions.length || !frontier(d.preference, peers) || !frontier(d.comparativePreference, comparable)
          || d.compositions.some(r => [r.estimatedDominators, r.supportedDominators, r.supportedScoreOver]
            .some(list => !array(list, peer => peers.has(peer) && peer !== r.id)))) throw new Error("Invalid composition relationships");
    }
    if (!ids.has(payload.defaultDataset)) throw new Error("Unknown default dataset");
    return payload;
  }

  return Object.freeze({serverNames, tiers, scope, matches, validate, validIcon,
    rankName: (tier) => tier[0] + tier.slice(1).toLowerCase() + "+"});
})();
