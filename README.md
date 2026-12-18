# Currency Converter

Convert an amount from one currency to another, see the rate in both directions, and follow how that rate has moved over one day, one month, and one year. US dollars are selected as the source currency when the page opens.

## Run it on a computer

You need:

- Python 3
- an internet connection
- a web browser

The server uses only the Python standard library, so there is nothing to install with pip.

From this folder:

```powershell
py server.py
```

On some computers the command is `python server.py` instead of `py server.py`. Leave the window open, then go to [http://127.0.0.1:8765](http://127.0.0.1:8765). Press `Ctrl+C` in that window to stop the server.

The same window prints a second address for a phone on the same Wi-Fi. Windows may ask the first time whether Python is allowed to accept connections. Allow it, or the phone cannot open the page. The computer has to stay on with the server running, because the page loads its rates through that server.

## Android app

The installable app does not need the computer after it is built. It still needs an internet connection for live rates.

To build it you need:

- Node.js
- Android Studio, with Android SDK 34 and JDK 17

From this folder:

```powershell
npm install
npm run apk
```

The install file is created at `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to an Android phone, open it, and allow the install when Android asks. An iPhone cannot install this file.

## What the program uses

| Piece | Role |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The page: amount, currency search, swap, both rates, common amounts, and the trend chart |
| `server.py` | Serves the page and fetches rates so the browser does not call those services itself |
| [Frankfurter](https://www.frankfurter.app/) | Currency list, the latest rate, and the 1 month and 1 year history |
| Yahoo Finance chart data | The hourly line in the 1 day section |
| `rates.js` | The same rate requests, used by the Android app |
| [Capacitor 6](https://capacitorjs.com/) | Wraps the page as an Android app |
| `manifest.webmanifest`, `sw.js`, `icons/` | Lets the page be installed on this computer from `localhost` |

## Demonstration

![Demonstration of the currency converter on a phone](gif/demo.gif)
