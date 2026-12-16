import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { avatarBackground, avatarPalette } from "../site/avatar-art.js";

test("all three backgrounds have distinct colors and organic geometry for every initial", () => {
  const allBackgrounds = new Set();
  const allShapes = new Set();
  const alphabet = [..."AĂÂBCDĐEÊGHIKLMNOÔƠPQRSTUƯVXYFJWZÁÀẢÃẠẮẰẲẴẶẤẦẨẪẬẾỀỂỄỆÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢÚÙỦŨỤỨỪỬỮỰ0歌あ♪"];
  for (const initial of new Set(alphabet)) {
    for (const variant of [0, 1, 2]) {
      const art = avatarBackground(initial, variant);
      assert.equal(art, avatarBackground(initial, variant));
      assert.match(art, /<path /);
      assert.match(art, /<circle /);
      assert.ok(!allBackgrounds.has(art), "duplicate background for " + initial + "/" + variant);
      allBackgrounds.add(art);
      const shapes = [...art.matchAll(/ d="([^"]+)"/g)].map(match => match[1]).join("");
      assert.ok(!allShapes.has(shapes), "duplicate outlines for " + initial + "/" + variant);
      allShapes.add(shapes);
    }
  }
});

test("each Vietnamese or Latin initial has a distinct warm, cool and muted triplet", () => {
  const letters = new Set([
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZĐ0123456789",
    ...[..."AĂÂEÊIOÔƠUƯY"].flatMap(letter => ["", "\u0300", "\u0301", "\u0309", "\u0303", "\u0323"].map(mark => (letter + mark).normalize("NFC")))
  ]);
  const triplets = new Set();
  const all = new Set();
  for (const letter of letters) {
    const palettes = [0, 1, 2].map(i => avatarPalette(letter, i));
    const signature = palettes.map(p => p[0]).join("/");
    assert.equal(new Set(palettes.map(p => p[0])).size, 3);
    assert.ok(!triplets.has(signature), "Repeated palette triplet for " + letter);
    triplets.add(signature);
    palettes.forEach(palette => all.add(palette[0]));
  }
  assert.equal(all.size, 16);
  assert.deepEqual([0, 1, 2].map(i => avatarPalette("N", i)[0]), ["#321733", "#131f46", "#30261c"]);
});

test("recoloring preserves existing wave outlines and dot positions", () => {
  const samples = ["A", "Ă", "Â", "Đ", "N", "Ữ", "9", "語"];
  const geometry = samples.flatMap(char => [0, 1, 2].map(i =>
    avatarBackground(char, i).replaceAll(/ fill="[^"]+"/g, "")
  )).join("");
  assert.equal(createHash("sha256").update(geometry).digest("hex"), "1d4924e0ee78071e413921a6e17209efb14b1ed31ffaf66565894a83b368c2fe");
});
