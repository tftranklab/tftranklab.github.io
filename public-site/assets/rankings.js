"use strict";

(() => {
  const byId = (id) => document.getElementById(id);
  const filters = {
    build: byId("filter-build"),
    server: byId("filter-server"),
    tier: byId("filter-tier"),
    window: byId("filter-window"),
    evidence: byId("filter-evidence"),
    search: byId("comp-search"),
  };
  const table = byId("ranking-rows");
  const sortButtons = [...document.querySelectorAll("[data-sort]")];
  const serverNames = {
    na1: "North America", br1: "Brazil", la1: "Latin America North", la2: "Latin America South",
    euw1: "Europe West", eun1: "Europe Nordic & East", tr1: "Türkiye", ru: "Russia",
    kr: "Korea", jp1: "Japan", oc1: "Oceania", sg2: "Singapore", tw2: "Taiwan",
    vn2: "Vietnam", ph2: "Philippines", th2: "Thailand",
  };
  const reliabilityNames = {
    provisional: "Provisional", comparative: "Comparative evidence", supported: "Supported superiority",
  };
  const places = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
  const count = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
  const fixed = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shortDate = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric" });
  const utcDate = new Intl.DateTimeFormat("en", {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const dailyDate = (stamp) => shortDate.format(new Date(stamp));
  const scoreRange = (values) => values.map((value) => fixed.format(value)).join("–");
  const percentRange = (values) => values.map((value) => percent.format(value)).join("–");
  let payload;
  let dataset;
  let selectedName;
  let sort = { metric: "score", direction: -1 };

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function fill(select, options, preferred) {
    const entries = [...new Map(options)];
    select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
    if (entries.some(([value]) => String(value) === preferred)) select.value = preferred;
    select.disabled = entries.length === 1;
  }

  function baseBuildLabel(entry) {
    const title = "Set " + entry.set;
    if (entry.balanceStatus === "unresolved") return title + " · Build unresolved";
    if (!entry.build) return title + " · Reported build";
    return title + (entry.balanceStatus === "synthetic" ? " · Demo " : " · Build ") + entry.build;
  }

  function buildLabels() {
    const balances = new Map(payload.datasets.map((d) => [d.balanceId, baseBuildLabel(d)]));
    const titles = [...balances.values()];
    return new Map([...balances].map(([key, title]) => [
      key, titles.filter((value) => value === title).length > 1 ? title + " · Cohort " + key : title,
    ]));
  }

  function tierLabel(tier) {
    return tier[0] + tier.slice(1).toLowerCase() + "+";
  }

  function windowLabel(entry) {
    return entry.windowHours + "h · " + dailyDate(entry.windowStart) + "–" + dailyDate(entry.windowEnd);
  }

  function refreshDataset() {
    const { build, server, tier, window } = filters;
    const balances = buildLabels();
    const buildOptions = [...balances].map(([id, title]) => [id, title.replace(/ · (?:Demo|Build) (?=\d)/, " · ")]);
    fill(build, buildOptions, build.value);
    const forBuild = payload.datasets.filter((entry) => String(entry.balanceId) === build.value);
    fill(server, forBuild.map((entry) => [entry.server, serverNames[entry.server] ?? entry.server.toUpperCase()]), server.value);
    const forServer = forBuild.filter((entry) => entry.server === server.value);
    fill(tier, forServer.map((entry) => [entry.minSeedRank, tierLabel(entry.minSeedRank)]), tier.value);
    const forTier = forServer.filter((entry) => entry.minSeedRank === tier.value);
    const labels = forTier.map(windowLabel);
    fill(window, forTier.map((entry, index) => [
      entry.id, labels.indexOf(labels[index]) === labels.lastIndexOf(labels[index]) ? labels[index] :
        entry.windowHours + "h ending " + utcDate.format(new Date(entry.windowEnd)) + " UTC",
    ]), window.value);
    dataset = forTier.find((entry) => String(entry.id) === window.value);
    renderDataset(balances.get(dataset.balanceId));
    renderRankings();
  }

  function pair(label, value, annotation) {
    const entry = element("div");
    const definition = element("dd");
    if (value instanceof Node) definition.append(value);
    else definition.textContent = value;
    if (annotation) definition.append(element("small", annotation));
    entry.append(element("dt", label), definition);
    return entry;
  }

  function time(stamp) {
    const node = element("time", utcDate.format(new Date(stamp)) + " UTC");
    node.dateTime = stamp;
    return node;
  }

  function renderDataset(buildLabel) {
    const source = byId("source-tag");
    const synthetic = payload.source === "synthetic";
    source.dataset.source = payload.source;
    source.lastElementChild.textContent = synthetic ? "Synthetic demonstration" : "Historical Riot match data";
    byId("hero-context").hidden = false;
    byId("hero-build").textContent = buildLabel;
    byId("hero-window").textContent = windowLabel(dataset);
    byId("hero-lobbies").textContent = count.format(dataset.lobbies);
    byId("dataset-description").textContent = synthetic
      ? "Fictional lobbies, compositions and build labels demonstrate the rankings. Minimum seed rank describes the ladder snapshot used to select sample players."
      : "Minimum seed rank describes the ladder snapshot used to select sample players. Accepted ranked lobbies include all eight final boards.";
    const version = {
      synthetic: "Fictional balance version",
      reported: "Reported build, hotfix identity unverified",
      unresolved: "Unresolved balance version",
    }[dataset.balanceStatus];
    byId("dataset-metrics").replaceChildren(
      pair("Window opens (inclusive)", time(dataset.windowStart)),
      pair("Window closes (exclusive)", time(dataset.windowEnd)),
      pair("Dataset generated", time(payload.generatedAt)),
      pair("Balance version", version),
      pair("Final boards", count.format(dataset.boards)),
      pair("Boards classified", percent.format(dataset.classifiedShare)),
      pair("Queue", "Standard Ranked"),
      pair("Collection adequacy", synthetic ? "Demonstration only" : dataset.adequate
        ? "Precision and coverage checks passed" : "Precision and coverage checks pending or unmet"),
    );
  }

  function icon(name) {
    const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    const tone = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 6;
    const badge = element("span", initials, "comp-icon tone-" + tone);
    badge.setAttribute("aria-hidden", "true");
    return badge;
  }

  function status(row, className) {
    const badge = element("span", reliabilityNames[row.reliability], className);
    badge.dataset.reliability = row.reliability;
    return badge;
  }

  function rankingRow(row) {
    const tr = element("tr");
    const active = row.name === selectedName;
    tr.classList.toggle("selected", active);
    const compCell = element("td", undefined, "comp-cell");
    const button = element("button", undefined, "comp-button");
    button.type = "button";
    button.setAttribute("aria-controls", "distribution");
    button.setAttribute("aria-pressed", String(active));
    const label = element("span");
    label.append(element("span", row.name, "comp-name"), status(row, "row-status"));
    button.append(icon(row.name), label);
    button.addEventListener("click", () => {
      selectedName = row.name;
      renderRankings();
      if (matchMedia("(max-width: 940px)").matches) {
        const heading = byId("distribution-heading");
        heading.focus({ preventScroll: true });
        byId("distribution").scrollIntoView({ block: "start" });
      } else {
        table.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      }
    });
    compCell.append(button);
    tr.append(element("td", row.id), compCell,
      element("td", fixed.format(row.score), "score-cell"),
      element("td", fixed.format(row.expectedPlacement)),
      element("td", percent.format(row.firstPlace)),
      element("td", percent.format(row.topFour)),
      element("td", count.format(row.boards)));
    return tr;
  }

  function renderRankings() {
    const search = filters.search.value.trim().toLocaleLowerCase("en");
    const evidence = filters.evidence.value;
    const visible = dataset.compositions.filter((row) => row.name.toLocaleLowerCase("en").includes(search)
      && (evidence === "all" || (evidence === "provisional") === (row.reliability === "provisional")));
    const selected = visible.find((row) => row.name === selectedName) || visible[0];
    selectedName = selected?.name;
    const { metric, direction } = sort;
    visible.sort((a, b) => {
      const comparison = metric === "name" ? a.name.localeCompare(b.name, "en") : a[metric] - b[metric];
      return direction * comparison || a.id - b.id;
    });
    byId("result-count").textContent = visible.length === dataset.compositions.length
      ? count.format(visible.length) + (visible.length === 1 ? " published composition" : " published compositions")
      : visible.length + " of " + dataset.compositions.length + " compositions";
    sortButtons.forEach((button) => {
      const header = button.closest("th");
      if (button.dataset.sort === metric) header.setAttribute("aria-sort", direction > 0 ? "ascending" : "descending");
      else header.removeAttribute("aria-sort");
    });
    if (visible.length) table.replaceChildren(...visible.map(rankingRow));
    else {
      const row = element("tr");
      const cell = element("td", "No compositions match these filters.", "empty-row");
      cell.colSpan = 7;
      row.append(cell);
      table.replaceChildren(row);
    }
    renderDetail(selected);
  }

  function renderChart(probabilities) {
    const axis = element("div", undefined, "chart-scale");
    axis.setAttribute("aria-hidden", "true");
    const maximum = Math.max(.2, Math.ceil(Math.max(...probabilities) * 5) / 5);
    for (let i = 4; i >= 0; i--) axis.append(element("span", percent.format(maximum * i / 4)));
    const bars = element("ol", undefined, "chart-bars");
    bars.setAttribute("role", "list");
    for (const [index, probability] of probabilities.entries()) {
      const column = element("li");
      const track = element("div", undefined, "bar-track");
      track.style.setProperty("--bar-height", probability / maximum * 100 + "%");
      const bar = element("span", undefined, "bar");
      if (index < 4) bar.dataset.top = "";
      bar.setAttribute("aria-hidden", "true");
      track.append(bar, element("span", percent.format(probability), "bar-value"));
      column.append(track, element("span", places[index], "bar-label"));
      column.setAttribute("aria-label", places[index] + " place: " + percent.format(probability));
      bars.append(column);
    }
    byId("placement-chart").replaceChildren(axis, bars);
  }

  function renderDetail(row) {
    const context = byId("detail-context");
    byId("distribution-heading").textContent = row?.name ?? "No composition selected";
    byId("detail-empty").hidden = Boolean(row);
    byId("detail-body").hidden = !row;
    context.replaceChildren();
    if (!row) return;
    context.append(status(row, "evidence-badge"),
      element("span", count.format(row.boards) + " boards · " + count.format(row.lobbies) + " lobbies", "secondary"));
    renderChart(row.placementProbabilities);
    byId("detail-metrics").replaceChildren(
      pair("Expected finish", fixed.format(row.expectedPlacement)),
      pair("First place", percent.format(row.firstPlace), percentRange(row.firstPlaceInterval)),
      pair("Top four", percent.format(row.topFour), percentRange(row.topFourInterval)),
    );
    const rank = row.comparativeRank;
    const rankLabel = rank ? (rank[0] === rank[1] ? "#" + rank[0] : rank.join("–")) : "Withheld";
    byId("detail-evidence").replaceChildren(
      pair(percent.format(dataset.confidence) + " score band", scoreRange(row.scoreInterval)),
      pair("Dependency-adjusted support", count.format(row.dependencySupport)),
      pair("Comparative rank", rankLabel),
    );
    const total = row.estimatedDominators;
    const supported = row.supportedDominators;
    byId("detail-dominance").textContent = total === 0
      ? "No published composition has estimated dominance over this distribution."
      : "Estimated dominance over this distribution: " + total + " of the published peers. Supported by the bands: " + supported + ".";
  }

  async function load() {
    try {
      const response = await fetch("data/rankings.json", { credentials: "omit", cache: "no-cache" });
      if (!response.ok) throw new Error("Dataset request failed.");
      payload = await response.json();
      if (payload.schemaVersion !== 1 || !["synthetic", "riot"].includes(payload.source)
          || !Array.isArray(payload.datasets) || !payload.datasets.length) {
        throw new Error("Dataset schema mismatch.");
      }
      refreshDataset();
      byId("rankings-content").hidden = false;
      byId("load-status").textContent = "";
    } catch {
      byId("load-status").textContent = "The rankings dataset could not be loaded. Refresh the page to try again.";
      return;
    }
    for (const choice of [filters.build, filters.server, filters.tier, filters.window]) {
      choice.addEventListener("change", refreshDataset);
    }
    filters.evidence.addEventListener("change", renderRankings);
    filters.search.addEventListener("input", renderRankings);
    for (const button of sortButtons) {
      button.addEventListener("click", () => {
        const metric = button.dataset.sort;
        sort = { metric, direction: sort.metric === metric ? -sort.direction :
          (metric === "name" || metric === "expectedPlacement" ? 1 : -1) };
        renderRankings();
      });
    }
  }

  load();
})();
