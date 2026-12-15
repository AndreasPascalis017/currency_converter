"""Local server for the currency converter.

Serves the page and fetches exchange rates from Frankfurter so the browser
does not have to call that API itself.
"""

import calendar
import json
import socket
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, time, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

API = "https://api.frankfurter.dev/v2"
HOST = "0.0.0.0"
PORT = 8765
STATIC_PATHS = {
    "/",
    "/index.html",
    "/styles.css",
    "/app.js",
    "/rates.js",
    "/sw.js",
    "/manifest.webmanifest",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/icons/icon-maskable-512.png",
}
INTERVALS = {"day", "month", "year"}


class ConverterHandler(SimpleHTTPRequestHandler):
    def guess_type(self, path):
        if str(path).endswith(".webmanifest"):
            return "application/manifest+json"
        return super().guess_type(path)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path == "/api/currencies":
            self.handle_currencies()
            return

        if parsed.path == "/api/rate":
            self.handle_rate(parsed.query)
            return

        if parsed.path == "/api/history":
            self.handle_history(parsed.query)
            return

        if parsed.path not in STATIC_PATHS:
            self.send_error(404)
            return

        super().do_GET()

    def handle_currencies(self):
        try:
            payload = fetch_json(f"{API}/currencies")
        except (OSError, ValueError, urllib.error.URLError):
            self.send_json({"error": "Could not load currencies"}, status=502)
            return

        currencies = [
            {"code": item["iso_code"], "name": item["name"]}
            for item in payload
            if item.get("type") == "currency"
            and isinstance(item.get("iso_code"), str)
            and isinstance(item.get("name"), str)
        ]
        currencies.sort(key=lambda item: item["code"])
        self.send_json(currencies)

    def handle_rate(self, query):
        params = urllib.parse.parse_qs(query)
        source = params.get("from", ["USD"])[0].upper()
        target = params.get("to", ["EUR"])[0].upper()

        if not is_currency_code(source) or not is_currency_code(target):
            self.send_json({"error": "Choose a valid currency"}, status=400)
            return

        url = f"{API}/rates?{urllib.parse.urlencode({'base': source, 'quotes': target})}"
        try:
            payload = fetch_json(url)
            row = payload[0]
            rate = float(row["rate"])
        except (OSError, ValueError, KeyError, IndexError, TypeError, urllib.error.URLError):
            self.send_json({"error": "Could not fetch that exchange rate"}, status=502)
            return

        self.send_json(
            {
                "date": row.get("date"),
                "from": source,
                "to": target,
                "rate": rate,
            }
        )

    def handle_history(self, query):
        params = urllib.parse.parse_qs(query)
        source = params.get("from", ["USD"])[0].upper()
        target = params.get("to", ["EUR"])[0].upper()
        interval = params.get("interval", ["month"])[0].lower()

        if not is_currency_code(source) or not is_currency_code(target):
            self.send_json({"error": "Choose a valid currency"}, status=400)
            return
        if interval not in INTERVALS:
            self.send_json({"error": "Choose a valid interval"}, status=400)
            return
        if source == target:
            self.send_json(
                {"from": source, "to": target, "interval": interval, "points": []}
            )
            return

        today = date.today()
        if interval == "day":
            try:
                rows = fetch_intraday(source, target)
            except (OSError, ValueError, KeyError, IndexError, TypeError, urllib.error.URLError):
                self.send_json(
                    {"error": "No hourly market rates for this pair today."},
                    status=502,
                )
                return
            if len(rows) < 2:
                self.send_json(
                    {"error": "Not enough hourly rates have been published yet today."},
                    status=502,
                )
                return
            self.send_json(
                {
                    "from": source,
                    "to": target,
                    "interval": interval,
                    "points": rows,
                }
            )
            return

        if interval == "month":
            start = add_months(today, -1)
        else:
            start = add_months(today, -12)

        url = (
            f"{API}/rates?base={urllib.parse.quote(source)}"
            f"&quotes={urllib.parse.quote(target)}"
            f"&from={start.isoformat()}&to={today.isoformat()}"
        )
        try:
            payload = fetch_json(url, timeout=30)
        except (OSError, ValueError, urllib.error.URLError):
            self.send_json({"error": "Could not load this trend"}, status=502)
            return

        rows = []
        for item in payload:
            if str(item.get("base", "")).upper() != source:
                continue
            if str(item.get("quote", "")).upper() != target:
                continue
            try:
                rows.append({"date": item["date"], "rate": float(item["rate"])})
            except (KeyError, TypeError, ValueError):
                continue
        rows.sort(key=lambda row: row["date"])

        if interval == "year":
            rows = sample_year(rows, start, today)

        if len(rows) < 2:
            self.send_json(
                {"error": "Not enough published rates for this interval."},
                status=502,
            )
            return

        self.send_json(
            {
                "from": source,
                "to": target,
                "interval": interval,
                "points": rows,
            }
        )

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def is_currency_code(value):
    return len(value) == 3 and value.isalpha()


def add_months(value, months):
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def sample_year(rows, start, end):
    if not rows:
        return []

    by_date = {row["date"]: row for row in rows}
    dates = list(by_date)
    points = []
    for index in range(13):
        target = min(add_months(start, index), end)
        iso = target.isoformat()
        if iso in by_date:
            chosen = by_date[iso]
        else:
            later = next((day for day in dates if day >= iso), None)
            earlier = next((day for day in reversed(dates) if day <= iso), None)
            chosen = by_date[later or earlier]
        if not points or points[-1]["date"] != chosen["date"]:
            points.append(chosen)

    if points[-1]["date"] != rows[-1]["date"]:
        points.append(rows[-1])
    return points


def fetch_intraday(source, target):
    now = datetime.now().astimezone()
    start = datetime.combine(now.date(), time.min, tzinfo=now.tzinfo)
    symbol = urllib.parse.quote(f"{source}{target}=X", safe="=")
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{symbol}?interval=1h&period1={int(start.timestamp())}&period2={int(now.timestamp())}"
    )
    payload = fetch_json(
        url,
        timeout=20,
        headers={"User-Agent": "Mozilla/5.0"},
    )
    chart = payload.get("chart") or {}
    if chart.get("error") or not chart.get("result"):
        raise ValueError("No intraday rates")

    result = chart["result"][0]
    timestamps = result.get("timestamp") or []
    closes = result["indicators"]["quote"][0]["close"]
    observations = sorted(zip(timestamps, closes), key=lambda item: item[0])

    points = []
    last_rate = None
    for stamp, close in observations:
        local = datetime.fromtimestamp(stamp, now.tzinfo)
        if local.date() != now.date():
            continue
        if close is None:
            if last_rate is None:
                continue
            rate = last_rate
            label_time = local.replace(minute=0, second=0, microsecond=0)
        else:
            rate = float(close)
            last_rate = rate
            label_time = local.replace(second=0, microsecond=0)

        hour_key = local.strftime("%Y-%m-%dT%H")
        point = {"date": label_time.isoformat(), "rate": rate, "_hour": hour_key}
        if points and points[-1]["_hour"] == hour_key:
            points[-1] = point
        else:
            points.append(point)

    for point in points:
        del point["_hour"]
    return points


def fetch_json(url, timeout=20, headers=None):
    request_headers = {"Accept": "application/json"}
    if headers:
        request_headers.update(headers)
    request = urllib.request.Request(url, headers=request_headers)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def lan_address():
    probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        probe.connect(("8.8.8.8", 80))
        return probe.getsockname()[0]
    except OSError:
        return None
    finally:
        probe.close()


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), ConverterHandler)
    print(f"On this computer: http://127.0.0.1:{PORT}", flush=True)
    phone = lan_address()
    if phone and not phone.startswith("127."):
        print(f"On a phone using the same Wi-Fi: http://{phone}:{PORT}", flush=True)
    server.serve_forever()
