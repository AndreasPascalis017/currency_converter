(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.CurrencyRates = api;
})(globalThis, function () {
  const FRANKFURTER = "https://api.frankfurter.dev/v2";
  const INTERVALS = ["day", "month", "year"];

  function isCurrencyCode(value) {
    return /^[A-Za-z]{3}$/.test(value);
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function isoDate(value) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }

  function localIso(value) {
    const offsetMinutes = -value.getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const absolute = Math.abs(offsetMinutes);
    return (
      `${isoDate(value)}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}` +
      `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`
    );
  }

  function daysInMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0).getDate();
  }

  function addMonths(value, months) {
    const monthIndex = value.getMonth() + months;
    const year = value.getFullYear() + Math.floor(monthIndex / 12);
    const month = ((monthIndex % 12) + 12) % 12;
    const day = Math.min(value.getDate(), daysInMonth(year, month));
    return new Date(year, month, day);
  }

  function earlierDate(left, right) {
    return isoDate(left) <= isoDate(right) ? left : right;
  }

  async function fetchJson(url, headers) {
    let response;
    try {
      response = await fetch(url, {
        headers: Object.assign({ Accept: "application/json" }, headers),
      });
    } catch {
      throw new TypeError("Network request failed");
    }
    if (!response.ok) {
      throw new Error("Request failed");
    }
    return response.json();
  }

  async function currencies() {
    const payload = await fetchJson(`${FRANKFURTER}/currencies`);
    if (!Array.isArray(payload)) {
      throw new Error("Could not load currencies");
    }
    const list = payload
      .filter(
        (item) =>
          item &&
          item.type === "currency" &&
          typeof item.iso_code === "string" &&
          typeof item.name === "string"
      )
      .map((item) => ({ code: item.iso_code, name: item.name }))
      .sort((left, right) => left.code.localeCompare(right.code));
    if (list.length === 0) {
      throw new Error("Currency list was empty");
    }
    return list;
  }

  async function rate(source, target) {
    source = String(source || "").toUpperCase();
    target = String(target || "").toUpperCase();
    if (!isCurrencyCode(source) || !isCurrencyCode(target)) {
      throw new Error("Choose a valid currency");
    }
    const url = new URL(`${FRANKFURTER}/rates`);
    url.searchParams.set("base", source);
    url.searchParams.set("quotes", target);
    const payload = await fetchJson(url);
    const row = Array.isArray(payload) ? payload[0] : null;
    const value = row ? Number(row.rate) : NaN;
    if (!row || !Number.isFinite(value)) {
      throw new Error("Could not fetch that exchange rate");
    }
    return {
      date: row.date || null,
      from: source,
      to: target,
      rate: value,
    };
  }

  function sampleYear(rows, start, end) {
    if (rows.length === 0) {
      return [];
    }
    const byDate = new Map(rows.map((row) => [row.date, row]));
    const dates = rows.map((row) => row.date);
    const points = [];
    for (let index = 0; index < 13; index += 1) {
      const target = earlierDate(addMonths(start, index), end);
      const iso = isoDate(target);
      let chosen = byDate.get(iso);
      if (!chosen) {
        const later = dates.find((day) => day >= iso);
        const earlier = [...dates].reverse().find((day) => day <= iso);
        chosen = byDate.get(later || earlier);
      }
      if (chosen && (points.length === 0 || points[points.length - 1].date !== chosen.date)) {
        points.push(chosen);
      }
    }
    const last = rows[rows.length - 1];
    if (points.length === 0 || points[points.length - 1].date !== last.date) {
      points.push(last);
    }
    return points;
  }

  async function fetchIntraday(source, target) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const symbol = encodeURI(`${source}${target}=X`);
    const url =
      "https://query1.finance.yahoo.com/v8/finance/chart/" +
      `${symbol}?interval=1h&period1=${Math.floor(start.getTime() / 1000)}` +
      `&period2=${Math.floor(now.getTime() / 1000)}`;
    const payload = await fetchJson(url, { "User-Agent": "Mozilla/5.0" });
    const chart = payload.chart || {};
    if (chart.error || !Array.isArray(chart.result) || chart.result.length === 0) {
      throw new Error("No intraday rates");
    }
    const result = chart.result[0];
    const timestamps = result.timestamp || [];
    const closes = (((result.indicators || {}).quote || [])[0] || {}).close;
    if (!Array.isArray(closes)) {
      throw new Error("No intraday rates");
    }
    const observations = timestamps
      .map((stamp, index) => [stamp, closes[index]])
      .sort((left, right) => left[0] - right[0]);

    const points = [];
    let lastRate = null;
    const today = isoDate(now);
    for (const [stamp, close] of observations) {
      const local = new Date(stamp * 1000);
      if (isoDate(local) !== today) {
        continue;
      }
      let value = lastRate;
      let labelTime = new Date(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), 0, 0);
      if (close !== null && close !== undefined) {
        value = Number(close);
        lastRate = value;
        labelTime = new Date(
          local.getFullYear(),
          local.getMonth(),
          local.getDate(),
          local.getHours(),
          local.getMinutes(),
          0
        );
      }
      if (value === null || !Number.isFinite(value)) {
        continue;
      }
      const hourKey = `${isoDate(local)}T${pad(local.getHours())}`;
      const point = { date: localIso(labelTime), rate: value, hourKey };
      if (points.length > 0 && points[points.length - 1].hourKey === hourKey) {
        points[points.length - 1] = point;
      } else {
        points.push(point);
      }
    }
    return points.map(({ date, rate: value }) => ({ date, rate: value }));
  }

  async function history(source, target, interval) {
    source = String(source || "").toUpperCase();
    target = String(target || "").toUpperCase();
    interval = String(interval || "month").toLowerCase();
    if (!isCurrencyCode(source) || !isCurrencyCode(target)) {
      throw new Error("Choose a valid currency");
    }
    if (!INTERVALS.includes(interval)) {
      throw new Error("Choose a valid interval");
    }
    if (source === target) {
      return { from: source, to: target, interval, points: [] };
    }

    if (interval === "day") {
      let rows;
      try {
        rows = await fetchIntraday(source, target);
      } catch (error) {
        if (error instanceof TypeError) {
          throw error;
        }
        throw new Error("No hourly market rates for this pair today.");
      }
      if (rows.length < 2) {
        throw new Error("Not enough hourly rates have been published yet today.");
      }
      return { from: source, to: target, interval, points: rows };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = addMonths(today, interval === "month" ? -1 : -12);
    const url = new URL(`${FRANKFURTER}/rates`);
    url.searchParams.set("base", source);
    url.searchParams.set("quotes", target);
    url.searchParams.set("from", isoDate(start));
    url.searchParams.set("to", isoDate(today));

    let payload;
    try {
      payload = await fetchJson(url);
    } catch (error) {
      if (error instanceof TypeError) {
        throw error;
      }
      throw new Error("Could not load this trend");
    }
    if (!Array.isArray(payload)) {
      throw new Error("Could not load this trend");
    }

    const rows = payload
      .filter(
        (item) =>
          String(item.base || "").toUpperCase() === source &&
          String(item.quote || "").toUpperCase() === target &&
          Number.isFinite(Number(item.rate)) &&
          typeof item.date === "string"
      )
      .map((item) => ({ date: item.date, rate: Number(item.rate) }))
      .sort((left, right) => left.date.localeCompare(right.date));
    const points = interval === "year" ? sampleYear(rows, start, today) : rows;
    if (points.length < 2) {
      throw new Error("Not enough published rates for this interval.");
    }
    return { from: source, to: target, interval, points };
  }

  return { currencies, rate, history };
});
