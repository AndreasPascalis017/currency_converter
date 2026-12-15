const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const target = path.join(root, "www");
const files = [
  "index.html",
  "styles.css",
  "app.js",
  "rates.js",
  "sw.js",
  "manifest.webmanifest",
];

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

for (const file of files) {
  fs.copyFileSync(path.join(root, file), path.join(target, file));
}

fs.cpSync(path.join(root, "icons"), path.join(target, "icons"), { recursive: true });
