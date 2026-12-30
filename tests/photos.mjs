import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { withPhotos } from "../src/still.js";
const dir = "public/photos";
const full = readdirSync(dir)
  .filter((f) => f.endsWith(".webp"))
  .sort();
const thumbs = readdirSync(dir + "/thumb").sort();
assert.deepEqual(thumbs, full);
assert(full.length > 0);
for (const [index, file] of full.entries()) {
  assert.equal(file, String(index + 1).padStart(3, "0") + ".webp");
  for (const sub of ["", "thumb/"]) {
    const raw = readFileSync(dir + "/" + sub + file);
    assert.equal(raw.toString("ascii", 0, 4), "RIFF");
    assert.equal(raw.toString("ascii", 8, 12), "WEBP");
    assert(raw.length > 800);
  }
}
const records = [
  { name: "A", glass: "Гибралтар", garnish: "Лимон", items: [["Кола", ""]] },
  { name: "B", cat: "Чаи", items: [] },
  { name: "C", prep: true, items: [] },
  {
    name: "D",
    photo: "https://example.com/manual.jpg",
    glass: "Гибралтар",
    garnish: "Лимон",
    items: [],
  },
];
const photos = withPhotos(records);
assert.deepEqual(photos, withPhotos(records));
assert.equal(photos[0].studio, 1);
assert.equal(photos.at(-1).photo, records.at(-1).photo);
assert.equal(new Set(photos.slice(0, 3).map((r) => r.studio)).size, 3);
assert(photos.every((r) => r.studio >= 1 && r.studio <= full.length));
assert(records.every((r) => !("studio" in r)));
console.log(full.length, "studio photographs and thumbnail pairs verified");
