const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("CimLine brand mark is used by the app and Windows/macOS packages", () => {
  const app = JSON.parse(read("package.json"));
  const appIcon = read("build/icon.svg");

  assert.equal(read("public/icon.svg"), appIcon);
  assert.equal(app.build.win.icon, "build/icon.svg");
  assert.equal(app.build.mac.icon, "build/icon.svg");
  assert.match(appIcon, /viewBox="0 0 512 512"/);
  assert.match(appIcon, /<title>CimLine<\/title>/);
  assert.doesNotMatch(appIcon, /<image\b|data:image/);
  assert.match(read("index.html"), /rel="icon"[^>]+href="\.\/icon\.svg"/);
  assert.match(read("src/App.tsx"), /className="brand-mark"/);
  assert.match(read("src/index.css"), /@keyframes brand-gaze/);
  assert.match(read("electron/main.cjs"), /data:image\/svg\+xml;base64/);
});
