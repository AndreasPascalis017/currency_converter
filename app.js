const DEFAULT_FROM = "USD";
const DEFAULT_TO = "EUR";

const QUICK_AMOUNTS = [10, 50, 100, 1000];
const currencyCombos = [];

const form = document.querySelector("#converter");
const amountInput = document.querySelector("#amount");
const fromCombo = createCombo(
  document.querySelector("#from"),
  document.querySelector("#from-list")
);
const toCombo = createCombo(
  document.querySelector("#to"),
  document.querySelector("#to-list")
);
const swapButton = document.querySelector("#swap");
const convertButton = document.querySelector("#convert");
const status = document.querySelector("#status");
const result = document.querySelector("#result");
const statsTitle = document.querySelector("#stats-title");
const statsSubtitle = document.querySelector("#stats-subtitle");
const statsPanel = document.querySelector("#stats-panel");
const statsStatus = document.querySelector("#stats-status");
const statsSummary = document.querySelector("#stats-summary");
const statsChart = document.querySelector("#stats-chart");
const statsAxis = document.querySelector("#stats-axis");
const statsHint = document.querySelector("#stats-hint");
const intervalButtons = [...document.querySelectorAll(".interval")];

const INTERVAL_HINTS = {
  day: "Each point is one hour today.",
  month: "Each point is one day.",
  year: "Each point is about one month apart.",
};

const historyCache = new Map();
let historyRequest = 0;
let selectedInterval = "month";

function setBusy(busy) {
  convertButton.disabled = busy;
  swapButton.disabled = busy;
  fromCombo.disabled = busy;
  toCombo.disabled = busy;
  amountInput.disabled = busy;
}

function setStatus(message, kind = "error") {
  status.textContent = message;
  status.classList.toggle("is-error", kind === "error" && message !== "");
}

function formatMoney(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function formatRate(value) {
  const absolute = Math.abs(value);
  const options =
    absolute !== 0 && absolute < 0.01
      ? { maximumSignificantDigits: 4 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 6 };
  return new Intl.NumberFormat(undefined, options).format(value);
}

function parseDate(isoDate) {
  if (isoDate.includes("T")) {
    return new Date(isoDate);
  }
  return new Date(`${isoDate}T00:00:00`);
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseDate(isoDate));
}

function formatShortDate(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
  }).format(parseDate(isoDate));
}

function formatHour(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(parseDate(isoDate));
}

function formatAxisDate(isoDate, interval) {
  if (interval === "day") {
    return formatHour(isoDate);
  }
  if (interval === "year") {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      year: "numeric",
    }).format(parseDate(isoDate));
  }
  return formatShortDate(isoDate);
}

function formatPointWhen(isoDate, interval) {
  if (interval === "day") {
    return formatHour(isoDate);
  }
  if (interval === "year") {
    return formatAxisDate(isoDate, interval);
  }
  return formatDate(isoDate);
}

function formatRange(start, end, interval) {
  if (interval === "day") {
    return `${formatDate(start.date)}, ${formatHour(start.date)} – ${formatHour(end.date)}`;
  }
  return `${formatDate(start.date)} – ${formatDate(end.date)}`;
}

function formatPercent(value) {
  const digits = Math.abs(value) > 0 && Math.abs(value) < 0.1 ? 3 : 2;
  const formatted = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.abs(value));
  if (value > 0) {
    return `+${formatted}%`;
  }
  if (value < 0) {
    return `−${formatted}%`;
  }
  return `${formatted}%`;
}

function currencyLabel(currency) {
  return `${currency.code} — ${currency.name}`;
}

function filterCurrencies(currencies, query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return currencies;
  }

  return currencies
    .map((currency) => {
      const code = currency.code.toLowerCase();
      const name = currency.name.toLowerCase();
      let rank = 3;
      if (code.startsWith(normalized)) {
        rank = 0;
      } else if (name.startsWith(normalized)) {
        rank = 1;
      } else if (code.includes(normalized) || name.includes(normalized)) {
        rank = 2;
      }
      return { currency, rank };
    })
    .filter((item) => item.rank < 3)
    .sort(
      (a, b) => a.rank - b.rank || a.currency.code.localeCompare(b.currency.code)
    )
    .map((item) => item.currency);
}

function createCombo(input, listbox) {
  let currencies = [];
  let code = "";
  let matches = [];
  let activeIndex = -1;

  function selectedCurrency() {
    return currencies.find((currency) => currency.code === code) ?? null;
  }

  function restore() {
    const currency = selectedCurrency();
    input.value = currency ? currencyLabel(currency) : "";
    closeList();
  }

  function closeList() {
    listbox.hidden = true;
    listbox.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    input.closest(".combo")?.classList.remove("is-open");
    activeIndex = -1;
  }

  function setValue(nextCode) {
    const currency = currencies.find((item) => item.code === nextCode);
    if (!currency) {
      return;
    }
    code = currency.code;
    input.value = currencyLabel(currency);
    closeList();
  }

  function renderList() {
    listbox.replaceChildren();
    if (matches.length === 0) {
      const empty = document.createElement("li");
      empty.className = "combo-empty";
      empty.textContent = "No currency found";
      listbox.append(empty);
      input.removeAttribute("aria-activedescendant");
      return;
    }

    matches.forEach((currency, index) => {
      const option = document.createElement("li");
      option.id = `${input.id}-option-${currency.code}`;
      option.className = "combo-option";
      option.setAttribute("role", "option");
      option.dataset.code = currency.code;
      option.setAttribute("aria-selected", String(index === activeIndex));
      const codeText = document.createElement("span");
      codeText.className = "combo-code";
      codeText.textContent = currency.code;
      option.append(codeText, document.createTextNode(currency.name));
      listbox.append(option);
    });

    const active = matches[activeIndex];
    if (active) {
      input.setAttribute("aria-activedescendant", `${input.id}-option-${active.code}`);
      const activeOption = listbox.querySelector(`[data-code="${active.code}"]`);
      if (activeOption) {
        const top = activeOption.offsetTop;
        const bottom = top + activeOption.offsetHeight;
        if (top < listbox.scrollTop) {
          listbox.scrollTop = top;
        } else if (bottom > listbox.scrollTop + listbox.clientHeight) {
          listbox.scrollTop = bottom - listbox.clientHeight;
        }
      }
    }
  }

  function openList(query) {
    for (const combo of currencyCombos) {
      if (combo.input !== input) {
        combo.restore();
      }
    }
    matches = filterCurrencies(currencies, query);
    activeIndex = matches.findIndex((currency) => currency.code === code);
    if (activeIndex < 0 && matches.length > 0) {
      activeIndex = 0;
    }
    renderList();
    listbox.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.closest(".combo")?.classList.add("is-open");
  }

  function moveActive(step) {
    if (matches.length === 0) {
      return;
    }
    const next = activeIndex < 0 ? 0 : activeIndex + step;
    activeIndex = (next + matches.length) % matches.length;
    renderList();
  }

  function choose(index) {
    const currency = matches[index];
    if (!currency) {
      restore();
      return;
    }
    setValue(currency.code);
  }

  function commit(acceptActive) {
    const typed = input.value.trim().toLowerCase();
    const exact = currencies.find((currency) => {
      return (
        currency.code.toLowerCase() === typed ||
        currency.name.toLowerCase() === typed ||
        currencyLabel(currency).toLowerCase() === typed
      );
    });
    if (exact) {
      setValue(exact.code);
      return;
    }
    if (acceptActive && typed && !listbox.hidden && matches[activeIndex]) {
      setValue(matches[activeIndex].code);
      return;
    }
    restore();
  }

  input.addEventListener("focus", () => {
    input.select();
    openList("");
  });

  input.addEventListener("click", () => {
    if (!listbox.hidden) {
      return;
    }
    const currency = selectedCurrency();
    const showingSelection = currency && input.value === currencyLabel(currency);
    openList(showingSelection ? "" : input.value);
  });

  input.addEventListener("input", () => {
    openList(input.value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (listbox.hidden) {
        openList(input.value);
      } else {
        moveActive(1);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!listbox.hidden) {
        moveActive(-1);
      }
    } else if (event.key === "Enter" && !listbox.hidden) {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      restore();
    }
  });

  input.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (listbox.hidden) {
        return;
      }
      commit(false);
    }, 0);
  });

  listbox.addEventListener("mousedown", (event) => {
    const option = event.target.closest("[data-code]");
    if (!option) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    setValue(option.dataset.code);
  });

  const combo = {
    input,
    restore,
    commit,
    setCurrencies(next) {
      currencies = next;
    },
    get value() {
      return code;
    },
    set value(nextCode) {
      setValue(nextCode);
    },
    set disabled(disabled) {
      input.disabled = disabled;
      if (disabled) {
        closeList();
      }
    },
  };
  currencyCombos.push(combo);
  return combo;
}

function setStatsHeading(from, to) {
  statsTitle.textContent = `${to} over time`;
  statsSubtitle.textContent = `How many ${to} one ${from} buys.`;
}

function clearStatsVisual() {
  statsSummary.replaceChildren();
  statsChart.replaceChildren();
  statsAxis.replaceChildren();
  statsChart.hidden = true;
  statsAxis.hidden = true;
  statsHint.textContent = "";
  statsChart.removeAttribute("aria-label");
}

function showStatsMessage(message, kind = "progress") {
  clearStatsVisual();
  statsStatus.textContent = message;
  statsStatus.classList.toggle("is-error", kind === "error");
}

function renderHistory(data) {
  const points = data.points;
  const start = points[0];
  const end = points[points.length - 1];
  const change = start.rate === 0 ? 0 : ((end.rate - start.rate) / start.rate) * 100;
  const direction = change > 0.0005 ? "up" : change < -0.0005 ? "down" : "flat";
  const changeLabel =
    direction === "up" ? "Rate up" : direction === "down" ? "Rate down" : "Rate unchanged";

  statsStatus.textContent = "";
  statsStatus.classList.remove("is-error");
  statsSummary.replaceChildren();

  const changeLine = document.createElement("p");
  changeLine.className = `change ${direction}`;
  changeLine.textContent =
    direction === "flat" ? changeLabel : `${changeLabel} ${formatPercent(change)}`;

  const rangeLine = document.createElement("p");
  rangeLine.className = "meta";
  rangeLine.textContent = `${formatRate(start.rate)} → ${formatRate(end.rate)} ${data.to} per 1 ${data.from}`;

  const dateLine = document.createElement("p");
  dateLine.className = "meta";
  dateLine.textContent = formatRange(start, end, data.interval);
  statsSummary.append(changeLine, rangeLine, dateLine);

  const rates = points.map((point) => point.rate);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const span = max - min;
  const padding = span === 0 ? Math.max(max, 1) * 0.08 : span * 0.12;
  const low = min - padding;
  const high = max + padding;

  statsChart.replaceChildren();
  statsChart.append(renderLineChart(points, direction, low, high, data.interval, data.to));
  statsChart.hidden = false;
  statsChart.setAttribute(
    "aria-label",
    `${data.to} per 1 ${data.from}, ${changeLabel} ${formatPercent(change)}, ${formatRange(start, end, data.interval)}`
  );

  statsAxis.replaceChildren();
  const indexes = [0, Math.floor((points.length - 1) / 2), points.length - 1];
  for (const index of [...new Set(indexes)]) {
    const tick = document.createElement("span");
    tick.textContent = formatAxisDate(points[index].date, data.interval);
    statsAxis.append(tick);
  }
  statsAxis.hidden = false;

  statsHint.textContent = INTERVAL_HINTS[data.interval] ?? "";
}

function renderLineChart(points, direction, low, high, interval, quote) {
  const width = 640;
  const height = 188;
  const padX = 12;
  const padY = 16;
  const namespace = "http://www.w3.org/2000/svg";
  const color = direction === "down" ? "#8d2f2f" : direction === "flat" ? "#8a8175" : "#0c6b52";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "line-chart");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("role", "presentation");

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (index / (points.length - 1)) * (width - padX * 2);
    const ratio = (point.rate - low) / (high - low);
    const y = padY + (1 - ratio) * (height - padY * 2);
    return { x, y, point };
  });

  const area = document.createElementNS(namespace, "polygon");
  area.setAttribute(
    "points",
    [
      `${coords[0].x},${height - padY}`,
      ...coords.map((coord) => `${coord.x},${coord.y}`),
      `${coords[coords.length - 1].x},${height - padY}`,
    ].join(" ")
  );
  area.setAttribute("fill", color);
  area.setAttribute("opacity", "0.14");

  const line = document.createElementNS(namespace, "polyline");
  line.setAttribute("points", coords.map((coord) => `${coord.x},${coord.y}`).join(" "));
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", color);
  line.setAttribute("stroke-width", "2.5");
  line.setAttribute("stroke-linejoin", "round");
  line.setAttribute("stroke-linecap", "round");

  svg.append(area, line);
  coords.forEach((coord, index) => {
    const dot = document.createElementNS(namespace, "circle");
    dot.setAttribute("cx", String(coord.x));
    dot.setAttribute("cy", String(coord.y));
    dot.setAttribute("r", index === coords.length - 1 ? "4.5" : "2.8");
    dot.setAttribute("fill", index === coords.length - 1 ? color : "#fffcf7");
    dot.setAttribute("stroke", color);
    dot.setAttribute("stroke-width", "2");
    const title = document.createElementNS(namespace, "title");
    title.textContent = `${formatPointWhen(coord.point.date, interval)}: ${formatRate(coord.point.rate)} ${quote}`;
    dot.append(title);
    svg.append(dot);
  });
  return svg;
}

function isNativeApp() {
  return window.Capacitor?.isNativePlatform?.() === true;
}

async function requestCurrencies() {
  if (isNativeApp()) {
    return CurrencyRates.currencies();
  }
  const response = await fetch("/api/currencies");
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data)) {
    throw new Error("Could not load currencies");
  }
  return data;
}

async function requestRate(from, to) {
  if (isNativeApp()) {
    return CurrencyRates.rate(from, to);
  }
  const url = new URL("/api/rate", window.location.origin);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.rate !== "number") {
    throw new Error(data.error || "Rate request failed");
  }
  return data;
}

async function requestHistory(from, to, interval) {
  if (isNativeApp()) {
    return CurrencyRates.history(from, to, interval);
  }
  const url = new URL("/api/history", window.location.origin);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("interval", interval);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(data.points)) {
    throw new Error(data.error || "Not enough published rates for this interval.");
  }
  return data;
}

async function loadHistory(from, to) {
  const requestId = ++historyRequest;
  setStatsHeading(from, to);

  if (from === to) {
    showStatsMessage("Pick two different currencies to see how the rate has moved.");
    return;
  }

  const cacheKey = `${from}:${to}:${selectedInterval}`;
  const cached = selectedInterval === "day" ? null : historyCache.get(cacheKey);
  if (cached) {
    renderHistory(cached);
    return;
  }

  showStatsMessage("Loading this trend…");

  try {
    const data = await requestHistory(from, to, selectedInterval);
    if (requestId !== historyRequest) {
      return;
    }
    if (!Array.isArray(data.points) || data.points.length < 2) {
      showStatsMessage("Not enough published rates for this interval.", "error");
      return;
    }
    historyCache.set(cacheKey, data);
    renderHistory(data);
  } catch (error) {
    if (requestId !== historyRequest) {
      return;
    }
    showStatsMessage(
      error instanceof TypeError
        ? "Could not load this trend. Check your connection and try again."
        : error.message || "Could not load this trend. Check your connection and try again.",
      "error"
    );
  }
}

function selectInterval(interval) {
  selectedInterval = interval;
  for (const button of intervalButtons) {
    const selected = button.dataset.interval === interval;
    button.setAttribute("aria-selected", String(selected));
    if (selected) {
      statsPanel.setAttribute("aria-labelledby", button.id);
    }
  }
  if (fromCombo.value && toCombo.value) {
    loadHistory(fromCombo.value, toCombo.value);
  }
}

function showResult({ amount, from, converted, to, rate, date }) {
  result.replaceChildren();

  const line = document.createElement("p");
  line.className = "result-line";

  const sourceAmount = document.createElement("span");
  sourceAmount.className = "source-amount";
  sourceAmount.textContent = `${formatMoney(amount, from)} =`;

  const strong = document.createElement("strong");
  strong.textContent = formatMoney(converted, to);
  line.append(sourceAmount, strong);

  const rateLine = document.createElement("p");
  rateLine.className = "meta";
  rateLine.textContent = `1 ${from} = ${formatRate(rate)} ${to}`;
  result.append(line, rateLine);

  if (rate !== 0) {
    const inverseLine = document.createElement("p");
    inverseLine.className = "meta";
    inverseLine.textContent = `1 ${to} = ${formatRate(1 / rate)} ${from}`;
    result.append(inverseLine);
  }

  if (date) {
    const dateLine = document.createElement("p");
    dateLine.className = "meta";
    dateLine.textContent = `Rate date: ${date}`;
    result.append(dateLine);
  }

  result.append(buildAmountTable(from, to, rate));
  result.hidden = false;
  setStatus("");
}

function buildAmountTable(from, to, rate) {
  const table = document.createElement("table");
  table.className = "amounts";
  const caption = document.createElement("caption");
  caption.textContent = "Common amounts";
  const body = document.createElement("tbody");

  for (const quickAmount of QUICK_AMOUNTS) {
    const row = document.createElement("tr");
    const sourceCell = document.createElement("th");
    sourceCell.scope = "row";
    sourceCell.textContent = formatMoney(quickAmount, from);
    const targetCell = document.createElement("td");
    targetCell.textContent = formatMoney(quickAmount * rate, to);
    row.append(sourceCell, targetCell);
    body.append(row);
  }

  table.append(caption, body);
  return table;
}

async function loadCurrencies() {
  setStatus("Loading currencies…", "progress");
  const currencies = await requestCurrencies();
  if (!Array.isArray(currencies) || currencies.length === 0) {
    throw new Error("Currency list was empty");
  }

  const codes = currencies.map((currency) => currency.code);
  fromCombo.setCurrencies(currencies);
  toCombo.setCurrencies(currencies);

  const fromCode = codes.includes(DEFAULT_FROM) ? DEFAULT_FROM : codes[0];
  const fallbackTo = codes.find((code) => code !== fromCode) ?? codes[0];
  const toCode =
    codes.includes(DEFAULT_TO) && DEFAULT_TO !== fromCode ? DEFAULT_TO : fallbackTo;
  fromCombo.value = fromCode;
  toCombo.value = toCode;

  fromCombo.disabled = false;
  toCombo.disabled = false;
  convertButton.disabled = false;
  swapButton.disabled = false;
  setStatus("");
}

async function convert(event) {
  event.preventDefault();
  setStatus("");

  const amount = Number(amountInput.value);
  fromCombo.commit(true);
  toCombo.commit(true);
  const from = fromCombo.value;
  const to = toCombo.value;

  if (!Number.isFinite(amount) || amount < 0) {
    result.hidden = true;
    setStatus("Enter an amount of zero or more.");
    return;
  }

  loadHistory(from, to);

  if (from === to) {
    showResult({
      amount,
      from,
      converted: amount,
      to,
      rate: 1,
      date: null,
    });
    return;
  }

  setBusy(true);
  setStatus("Fetching the latest rate…", "progress");

  try {
    const data = await requestRate(from, to);
    if (typeof data.rate !== "number") {
      throw new Error("Rate missing from response");
    }

    showResult({
      amount,
      from,
      converted: amount * data.rate,
      to,
      rate: data.rate,
      date: data.date,
    });
  } catch {
    result.hidden = true;
    setStatus("Could not fetch exchange rates. Check your connection and try again.");
  } finally {
    setBusy(false);
  }
}

swapButton.addEventListener("click", () => {
  const previousFrom = fromCombo.value;
  fromCombo.value = toCombo.value;
  toCombo.value = previousFrom;
  if (amountInput.value !== "") {
    form.requestSubmit();
  }
});

amountInput.addEventListener("invalid", () => {
  result.hidden = true;
  setStatus("");
});

for (const button of intervalButtons) {
  button.addEventListener("click", () => {
    selectInterval(button.dataset.interval);
  });
}

form.addEventListener("submit", convert);

loadCurrencies()
  .then(() => form.requestSubmit())
  .catch(() => {
    setStatus("Could not load the currency list. Check your connection and refresh.");
    convertButton.disabled = true;
    swapButton.disabled = true;
  });
