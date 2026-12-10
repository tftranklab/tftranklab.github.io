"use strict";

(() => {
  const {scope, matches, validate, serverNames, tiers, rankName, validIcon} = window.RankLabDataset;
  const $ = (id) => document.getElementById(id);
  const fields = ["set", "build", "server", "tier", "window", "snapshot"];
  const controls = Object.fromEntries(fields.map(key => [key, $("filter-" + key)]));
  const sortButtons = [...document.querySelectorAll("[data-sort]")];
  const statusNames = {provisional: "Provisional", comparative: "Comparative evidence", supported: "Supported superiority"};
  const places = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
  const formatter = new Intl.NumberFormat("en");
  const percentage = new Intl.NumberFormat("en", {style: "percent", maximumFractionDigits: 1});
  const percent = value => percentage.format(value);
  const number = value => formatter.format(value);
  const decimal = value => value.toFixed(2);
  const precision = value => value.toFixed(3);
  const pctRange = v => v.map(percent).join("–");
  const scoreRange = v => v.map(decimal).join("–");
  const utc = new Intl.DateTimeFormat("en", {timeZone: "UTC", month: "short", day: "numeric",
    year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  const timestamp = value => utc.format(new Date(value)) + " UTC";
  const defaultSort = () => ({metric: "objectiveRank", direction: 1});
  let release, selected, dataset, selectedComposition;
  let urlTimer, lastUrlUpdate = 0;
  let sort = defaultSort();

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function pair(label, value, help) {
    const entry = node("div");
    const detail = node("dd");
    detail.append(value);
    if (help) detail.append(node("small", help));
    entry.append(node("dt", label), detail);
    return entry;
  }

  function time(value) {
    const stamp = node("time", timestamp(value));
    stamp.dateTime = value;
    return stamp;
  }

  function fill(key, options, emptyLabel) {
    const chosen = selected[key];
    const choices = [...new Map(options)].map(([value, text]) => new Option(text, value));
    if (!choices.some(option => option.value === chosen)) choices.unshift(new Option(emptyLabel, ""));
    controls[key].replaceChildren(...choices);
    controls[key].value = chosen ?? "";
    if (controls[key].selectedIndex < 0) controls[key].value = "";
  }

  function optionList(key, values, label) {
    return values.map(value => [value, label(value) + (release.datasets.some(d =>
      matches(d, {...selected, [key]: value}, "snapshot")) ? "" : " · no match")]);
  }

  function persistFilters() {
    clearTimeout(urlTimer);
    const delay = Math.max(0, lastUrlUpdate + 150 - Date.now());
    const write = () => {
      const url = new URL(location.href);
      for (const key of fields) {
        if (selected[key]) url.searchParams.set(key, selected[key]);
        else url.searchParams.delete(key);
      }
      lastUrlUpdate = Date.now();
      if (url.href !== location.href) {
        try {
          history.replaceState(null, "", url);
        } catch (error) {
          if (error.name !== "SecurityError") throw error;
        }
      }
    };
    if (delay) urlTimer = setTimeout(write, delay);
    else write();
  }

  function updateFilters(changed, writeUrl = true) {
    let explanation = "";
    const forSet = release.datasets.filter(d => String(d.set) === selected.set);
    const forBuild = forSet.filter(d => d.balanceId === selected.build);
    if (changed === "set" && !forBuild.length) {
      const codes = new Set(forSet.map(d => d.balanceId));
      selected.build = codes.size === 1 ? [...codes][0] : "";
      selected.snapshot = "";
      if (selected.build) explanation = "Selected the only patch available for this set. ";
    }
    const candidates = selected.set && selected.build && selected.server && selected.tier && selected.window
      ? release.datasets.filter(d => matches(d, selected, "snapshot")) : [];
    if (!candidates.some(d => d.windowEnd === selected.snapshot)) {
      const prior = selected.snapshot;
      selected.snapshot = changed && candidates.length === 1 ? candidates[0].windowEnd : "";
      if (selected.snapshot && prior) explanation += "Using the only snapshot for the selected filters. ";
    }
    const sets = [...new Set(release.datasets.map(d => String(d.set)))].sort((a, b) => b - a);
    const servers = [...new Set(release.datasets.map(d => d.server))].sort((a, b) =>
      serverNames[a].localeCompare(serverNames[b], "en"));
    const ranks = tiers.filter(t => release.datasets.some(d => d.minSeedRank === t));
    const windows = [...new Set(release.datasets.map(d => String(d.windowHours)))].sort((a, b) => a - b);
    fill("set", sets.map(value => [value, "Set " + value]), "Choose a set");
    fill("build", forSet.map(d => [d.balanceId, d.buildLabel]), "Choose a patch or build");
    fill("server", optionList("server", servers, value => serverNames[value]), "Choose a server");
    fill("tier", optionList("tier", ranks, rankName), "Choose a minimum rank");
    fill("window", optionList("window", windows, value => value + " hours"), "Choose a duration");
    fill("snapshot", candidates.map(d => [d.windowEnd, timestamp(d.windowEnd)]),
      candidates.length ? "Choose a snapshot" : "No matching snapshot");
    dataset = candidates.find(d => d.windowEnd === selected.snapshot);

    $("filter-status").textContent = explanation + (dataset
      ? "Snapshot ending " + timestamp(dataset.windowEnd) + "."
      : candidates.length ? "Choose a snapshot to see rankings."
        : "Options marked “no match” have no snapshot with the other selected filters.");
    renderDataset();
    if (writeUrl) persistFilters();
  }

  function showEmpty() {
    const patch = release.datasets.find(d => d.balanceId === selected.build)?.buildLabel;
    const context = [selected.set && "Set " + selected.set, patch,
      serverNames[selected.server], tiers.includes(selected.tier) && rankName(selected.tier),
      selected.window && selected.window + " hours"].filter(Boolean);
    $("empty-heading").textContent = dataset ? "No compositions available for publication" : "No matching dataset";
    $("empty-message").textContent = dataset
      ? "This snapshot is published without composition estimates. Rows need a matched champion catalog and at least 30 boards, 20 lobbies and 20 distinct participants."
      : (context.length ? context.join(" · ") + ". " : "")
        + "Choose an available snapshot or select one of the nearby combinations.";
    const alternatives = $("available-datasets");
    alternatives.replaceChildren();
    if (dataset) return;
    const nearby = release.datasets.map(d => ({d, gaps: fields.slice(0, -1).filter(key =>
      selected[key] && selected[key] !== scope(d)[key]).length})).sort((a, b) => a.gaps - b.gaps);
    for (const {d} of nearby.slice(0, 4)) {
      const button = node("button", ["Set " + d.set, d.buildLabel, serverNames[d.server], rankName(d.minSeedRank),
        d.windowHours + " h", timestamp(d.windowEnd)].join(" · "), "text-button");
      button.type = "button";
      button.addEventListener("click", () => {
        selected = scope(d);
        updateFilters(null);
        controls.snapshot.focus();
      });
      const item = node("li");
      item.append(button);
      alternatives.append(item);
    }
  }

  function renderDataset() {
    const synthetic = release.source === "synthetic";
    const source = $("source-tag");
    source.dataset.source = release.source;
    source.lastElementChild.textContent = synthetic ? "Synthetic demonstration" : "Historical Riot match aggregates";
    $("hero-description-text").textContent = synthetic
      ? "Official TFT sets and champions, with simulated lobbies and statistics. For demonstration only."
      : "Compare recurring Teamfight Tactics compositions using final-board placement distributions.";
    $("rankings-content").hidden = false;
    $("hero-context").hidden = !dataset;
    $("hero-context").dataset.dataset = dataset?.id ?? "";
    $("dataset-results").hidden = !dataset?.compositions.length;
    $("population-empty").hidden = Boolean(dataset?.compositions.length);
    if (!dataset?.compositions.length) {
      showEmpty();
      $("ranking-rows").replaceChildren();
      renderDetail(null);
    }
    if (!dataset) {
      $("dataset-description").textContent = "Choose an available snapshot to see its source and coverage.";
      for (const id of ["hero-build", "hero-population", "hero-window", "hero-lobbies", "dataset-freshness",
        "dataset-metrics", "pareto-list", "frontier-optimal"]) {
        $(id).replaceChildren();
      }
      return;
    }
    const d = dataset;
    const title = "Set " + d.set + " · " + d.buildLabel;
    $("hero-build").textContent = title;
    $("hero-population").textContent = serverNames[d.server] + " · " + rankName(d.minSeedRank);
    $("hero-window").textContent = d.windowHours + " h ending " + timestamp(d.windowEnd);
    $("hero-lobbies").textContent = number(d.lobbies);
    $("dataset-description").textContent = synthetic
      ? "The seed rank applies to the simulated ladder population. Each accepted lobby contributes all eight final boards."
      : "The seed rank is measured on ladder retrieval. Each accepted lobby contributes all eight final boards.";
    $("dataset-freshness").textContent = synthetic
      ? "Patch dates identify the game content used for the demo. The observation dates and every measured outcome are simulated."
      : (d.balanceStatus === "reported"
        ? "The match service reported this build. The exact balance hotfix is unverified."
        : "The match version does not resolve the balance build. This cohort may include multiple balance states.");
    $("dataset-metrics").replaceChildren(
      pair("Set and patch/build", title),
      pair("Server and minimum seed rank", serverNames[d.server] + " · " + rankName(d.minSeedRank)),
      pair("Window start (inclusive)", time(d.windowStart)),
      pair("Window end (exclusive)", time(d.windowEnd)),
      pair("First and last qualifying lobby", time(d.observedFrom), timestamp(d.observedTo)),
      pair("Aggregate file generated", time(release.generatedAt)),
      pair("Queue", d.queue),
      pair("Final boards", number(d.boards)),
      pair("Classified", number(d.classifiedBoards), percent(d.classifiedBoards / d.boards)),
      pair("Ambiguous", number(d.ambiguousBoards), percent(d.ambiguousBoards / d.boards)),
      pair("Unclassified", number(d.unclassifiedBoards), percent(d.unclassifiedBoards / d.boards)),
      pair("Collection adequacy", synthetic ? "Simulated cohort" : d.adequate
        ? "Precision and coverage checks passed" : "Precision and coverage criteria unmet"),
    );
    if (!d.compositions.length) return;
    $("frontier-description").textContent = synthetic
      ? "These are point estimates from synthetic observations. The frontiers illustrate how the comparison works."
      : "These are historical point estimates. An optimality interval does not establish superiority.";
    renderRankings();
    renderFrontier();
  }

  function status(row, className) {
    const badge = node("span", statusNames[row.reliability], className);
    badge.dataset.reliability = row.reliability;
    return badge;
  }

  function icon(unit) {
    if (!unit || !validIcon(unit.icon)) return null;
    const img = node("img", undefined, "champion-icon");
    img.alt = "";
    img.width = 38;
    img.height = 38;
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove(), {once: true});
    img.src = unit.icon;
    return img;
  }

  function selectComposition(row, focusDetail) {
    selectedComposition = row.id;
    renderRankings();
    if (focusDetail) {
      $("distribution-heading").focus({preventScroll: true});
      $("distribution").scrollIntoView({block: "start"});
    } else $("ranking-rows").querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
  }

  function rankingRow(row, mode) {
    const tr = node("tr");
    tr.dataset.composition = row.id;
    const active = row.id === selectedComposition;
    tr.classList.toggle("selected", active);
    const compCell = node("td", undefined, "comp-cell");
    const button = node("button", undefined, "comp-button");
    button.type = "button";
    button.setAttribute("aria-controls", "distribution");
    button.setAttribute("aria-pressed", String(active));
    const label = node("span");
    label.append(node("span", row.name, "comp-name"), status(row, "row-status"));
    const portrait = icon(row.carries[0] ?? row.core[0]);
    if (portrait) button.append(portrait);
    button.append(label);
    button.addEventListener("click", () => selectComposition(row, matchMedia("(max-width: 940px)").matches));
    compCell.append(button);
    const score = node("td", decimal(row.score), "score-cell");
    if (mode === "custom") score.append(node("small", decimal(row.objectiveValue) + " weighted", "weighted-score"));
    tr.append(node("td", String(row.objectiveRank)), compCell, score,
      node("td", decimal(row.expectedPlacement)), node("td", percent(row.firstPlace)),
      node("td", percent(row.topFour)), node("td", number(row.boards)));
    return tr;
  }

  function renderRankings() {
    const mode = document.querySelector('input[name="objective"]:checked').value;
    const w = mode === "custom" ? Number($("objective-weight").value) / 100 : Number(mode === "first");
    $("weight-control").hidden = mode !== "custom";
    $("weight-value").value = percent(w);
    $("objective-description").textContent = {
      placement: "The competitive superiority score gives equal weight to each opponent outplaced.",
      first: "Order by the Bayesian-adjusted chance of finishing first.",
      custom: "Blend the placement score with the chance of first place. A 100% weight uses first-place probability alone.",
    }[mode];
    const rows = dataset.compositions.map(row => ({...row, objectiveValue: (1 - w) * row.score + w * row.firstPlace * 100}))
      .sort((a, b) => b.objectiveValue - a.objectiveValue || a.id.localeCompare(b.id));
    for (const [i, row] of rows.entries()) {
      row.objectiveRank = i > 0 && Math.abs(row.objectiveValue - rows[i - 1].objectiveValue) <= 1e-10
        ? rows[i - 1].objectiveRank : i + 1;
    }
    const query = $("comp-search").value.trim().toLocaleLowerCase("en");
    const evidence = $("filter-evidence").value;
    const visible = rows.filter(row => (evidence === "all" || row.reliability === evidence
        || (evidence === "comparative" && row.reliability === "supported"))
      && [row.name, ...row.core.map(u => u.name), ...row.carries.map(u => u.name), ...row.principalTraits]
        .some(text => text.toLocaleLowerCase("en").includes(query)));
    const {metric, direction} = sort;
    visible.sort((a, b) => {
      const cmp = metric === "name" ? a.name.localeCompare(b.name, "en") : a[metric] - b[metric];
      return direction * cmp || a.objectiveRank - b.objectiveRank || a.id.localeCompare(b.id);
    });
    const chosen = visible.find(row => row.id === selectedComposition) ?? visible[0];
    selectedComposition = chosen?.id;
    $("result-count").textContent = visible.length === rows.length
      ? number(rows.length) + (rows.length === 1 ? " published composition" : " published compositions")
      : visible.length + " of " + rows.length + " compositions shown";
    for (const button of sortButtons) {
      const header = button.closest("th");
      if (button.dataset.sort === metric) header.setAttribute("aria-sort", direction > 0 ? "ascending" : "descending");
      else header.removeAttribute("aria-sort");
    }
    if (visible.length) $("ranking-rows").replaceChildren(...visible.map(row => rankingRow(row, mode)));
    else {
      const empty = node("tr");
      const cell = node("td", "No compositions match your search and evidence filter.", "empty-row");
      cell.colSpan = 7;
      empty.append(cell);
      $("ranking-rows").replaceChildren(empty);
    }
    renderDetail(chosen);
  }

  function renderChart(probabilities) {
    const axis = node("div", undefined, "chart-scale");
    axis.setAttribute("aria-hidden", "true");
    const maximum = Math.max(.2, Math.ceil(Math.max(...probabilities) * 5) / 5);
    for (let i = 4; i >= 0; i--) {
      const tick = node("span", undefined, "chart-tick");
      tick.append(node("span", percent(maximum * i / 4)));
      axis.append(tick);
    }
    const bars = node("ol", undefined, "chart-bars");
    bars.setAttribute("role", "list");
    for (const [i, probability] of probabilities.entries()) {
      const column = node("li");
      const xmlns = "http://www.w3.org/2000/svg";
      const track = document.createElementNS(xmlns, "svg");
      track.setAttribute("class", "bar-track");
      track.setAttribute("viewBox", "0 0 100 100");
      track.setAttribute("preserveAspectRatio", "none");
      track.setAttribute("aria-hidden", "true");
      const bar = document.createElementNS(xmlns, "rect");
      const height = probability / maximum * 100;
      bar.setAttribute("class", "bar");
      bar.setAttribute("x", "13");
      bar.setAttribute("width", "74");
      bar.setAttribute("rx", "18");
      bar.setAttribute("ry", "8");
      bar.setAttribute("y", String(100 - height));
      bar.setAttribute("height", String(height));
      if (i < 4) bar.setAttribute("data-top", "");
      track.append(bar);
      column.append(track, node("span", percent(probability), "bar-value"), node("span", places[i], "bar-label"));
      column.setAttribute("aria-label", places[i] + " place, " + percent(probability));
      bars.append(column);
    }
    $("placement-chart").replaceChildren(axis, bars);
  }

  function unitList(units) {
    return units.map(unit => {
      const el = node("li");
      const portrait = icon(unit);
      if (portrait) el.append(portrait);
      el.append(node("span", unit.name));
      return el;
    });
  }

  function peerNames(ids) {
    const peers = new Map(dataset.compositions.map(row => [row.id, row.name]));
    return ids.length ? ids.map(id => peers.get(id)).join(", ") : "None among published peers";
  }

  function renderDetail(row) {
    $("detail-empty").hidden = Boolean(row);
    $("detail-body").hidden = !row;
    $("distribution-heading").textContent = row?.name ?? "Composition details";
    const context = $("detail-context");
    context.replaceChildren();
    if (!row) return;
    const synthetic = release.source === "synthetic";
    context.append(status(row, "evidence-badge"), node("span",
      number(row.boards) + " boards · " + number(row.lobbies) + " lobbies", "secondary"));
    if (synthetic) context.append(node("span", "Simulated estimates", "secondary"));
    const unitNames = units => units.length ? units.map(unit => unit.name).join(", ") : "Unavailable";
    $("board-description").textContent = row.board.length
      ? row.boardType === "recurring" ? "Recurring lineup from the selected cohort." : "Frequently assigned champions across supporting lobbies."
      : "Lineup withheld due to limited support or unavailable catalog names.";
    $("composition-board").replaceChildren(...unitList(row.board));
    $("composition-identity").replaceChildren(
      pair("Core champions", unitNames(row.core)),
      pair("Primary carry", row.carries[0]?.name ?? "Undetermined"),
      pair("Secondary carry", row.carries[1]?.name ?? "Undetermined"),
      pair("Principal traits", row.principalTraits.join(", ") || "Undetermined"),
    );
    const variants = row.variants.map(v => node("li", unitNames(v.champions) + " · "
      + number(v.boards) + " boards across " + number(v.lobbies) + " lobbies"));
    $("composition-variants").replaceChildren(...(variants.length ? variants :
      [node("li", "No variants with enough supporting lobbies to publish.")]));
    renderChart(row.placementProbabilities);
    $("detail-metrics").replaceChildren(pair("Expected finish", decimal(row.expectedPlacement)),
      pair("First place", percent(row.firstPlace), pctRange(row.cdfIntervals[0])),
      pair("Top four", percent(row.topFour), pctRange(row.cdfIntervals[3])));
    const rank = row.comparativeRank;
    $("detail-evidence").replaceChildren(
      pair(percent(dataset.confidence) + " score band", scoreRange(row.scoreInterval)),
      pair("Dependency-adjusted support", decimal(row.dependencySupport)),
      pair("Published comparative rank", rank ? rank.join("–") : "Withheld"),
      pair("Mean similarity / assignment margin", [row.meanSimilarity, row.meanMargin]
        .map(v => v === null ? "Unavailable" : precision(v)).join(" / ")),
    );
    $("detail-dominance").replaceChildren(pair("Estimated dominators", peerNames(row.estimatedDominators)),
      pair("Band-supported dominators", peerNames(row.supportedDominators)),
      pair("Band-supported score lead over", peerNames(row.supportedScoreOver)),
      pair("Pareto frontier", row.pareto ? "On the estimated frontier" : "Outside the estimated frontier"));
    let cumulative = 0;
    $("cdf-rows").replaceChildren(...row.cdfIntervals.map((band, i) => {
      cumulative += row.placementProbabilities[i];
      const tr = node("tr");
      const label = node("th", places[i] + " or better");
      label.scope = "row";
      tr.append(label, node("td", percent(cumulative)), node("td", pctRange(band)));
      return tr;
    }));
    const stability = row.stability;
    $("stability-description").textContent = stability
      ? number(stability.draws) + " reweightings across classified groups. First-rank frequency " + percent(stability.firstFrequency)
        + ". Central 95% score range " + scoreRange(stability.scoreRange) + "."
      : "Rank stability was unavailable for this composition.";
    $("rank-stability").replaceChildren(...(stability?.rankFrequencies ?? []).map(([r, f]) =>
      node("li", "Rank " + r + " · " + percent(f))));
  }

  function renderFrontier() {
    const list = $("pareto-list");
    list.replaceChildren();
    for (const row of dataset.compositions.filter(r => r.pareto)) {
      const li = node("li", row.name + " · " + decimal(row.expectedPlacement) + " expected · " + percent(row.firstPlace) + " first");
      li.dataset.composition = row.id;
      list.append(li);
    }
    const container = $("frontier-optimal");
    container.replaceChildren();
    const frontier = $("frontier-pool").value === "comparative" ? dataset.comparativePreference : dataset.preference;
    if (!frontier.intervals.length) {
      container.append(node("p", "No compositions met the precision criteria for this frontier.", "secondary"));
      return;
    }
    const weight = k => k === null ? "100%" : new Intl.NumberFormat("en", {style: "percent",
      maximumSignificantDigits: 6}).format(k / (7 + k));
    const intervals = node("ol", undefined, "frontier-intervals");
    for (const i of frontier.intervals) {
      const li = node("li");
      li.append(node("strong", weight(i.from) + " to " + weight(i.to)), node("span", peerNames(i.groups)));
      intervals.append(li);
    }
    const ties = node("details");
    ties.append(node("summary", "Exact switch points"));
    const points = node("ul");
    for (const t of frontier.ties) points.append(node("li", "k = " + t.exactK + " (" + weight(t.k) + ") · " + peerNames(t.groups)));
    ties.append(node("p", "The extra first-place bonus k maps to weight k ÷ (7 + k). The intervals above use rounded weights.", "secondary"), points);
    container.append(intervals, node("p", "100% first place · " + peerNames(frontier.pureFirst), "pure-first"), ties);
  }

  async function load() {
    $("load-retry").hidden = true;
    $("load-status").textContent = "Loading the aggregate rankings…";
    try {
      const response = await fetch("data/rankings-v2.json", {credentials: "omit", cache: "no-cache",
        signal: AbortSignal.timeout(12000)});
      if (!response.ok) throw new Error("Dataset request failed");
      release = validate(await response.json());
      const params = new URLSearchParams(location.search);
      selected = scope(release.datasets.find(d => d.id === release.defaultDataset));
      if (fields.some(key => params.has(key))) {
        const allowed = key => new Set(release.datasets.map(d => scope(d)[key]));
        selected = Object.fromEntries(fields.map(key => [key, allowed(key).has(params.get(key)) ? params.get(key) : ""]));
      }
      updateFilters(null, false);
      $("load-status").textContent = "";
      if (location.hash === "#dataset") $("dataset").scrollIntoView({block: "start"});
    } catch {
      $("rankings-content").hidden = true;
      $("hero-context").hidden = true;
      $("load-status").textContent = "The aggregate rankings could not be loaded or verified.";
      $("load-retry").hidden = false;
    }
  }

  for (const key of fields) controls[key].addEventListener("change", () => {
    selected[key] = controls[key].value;
    updateFilters(key);
  });
  $("reset-dataset").addEventListener("click", () => {
    selected = scope(release.datasets.find(d => d.id === release.defaultDataset));
    updateFilters(null);
  });
  for (const input of document.querySelectorAll('input[name="objective"]')) input.addEventListener("change", () => {
    sort = defaultSort();
    renderRankings();
  });
  $("objective-weight").addEventListener("input", () => {
    sort = defaultSort();
    renderRankings();
  });
  $("filter-evidence").addEventListener("change", renderRankings);
  $("comp-search").addEventListener("input", renderRankings);
  $("frontier-pool").addEventListener("change", renderFrontier);
  $("load-retry").addEventListener("click", load);
  for (const button of sortButtons) button.addEventListener("click", () => {
    const metric = button.dataset.sort;
    sort = {metric, direction: sort.metric === metric ? -sort.direction
      : ["name", "expectedPlacement", "objectiveRank"].includes(metric) ? 1 : -1};
    renderRankings();
  });
  load();
})();
