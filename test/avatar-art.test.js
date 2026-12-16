import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarBackground, avatarPalette } from "../site/avatar-art.js";

const letters = new Set([
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZĐ0123456789",
  ...[..."AĂÂEÊIOÔƠUƯY"].flatMap(letter => ["", "\u0300", "\u0301", "\u0309", "\u0303", "\u0323"]
    .map(mark => (letter + mark).normalize("NFC")))
]);

test("each initial has three distinct, stable single-motif backgrounds", () => {
  const allBackgrounds = new Set();
  const allShapes = new Set();
  for (const initial of [...letters, "歌", "あ", "♪"]) {
    for (const [variant, motif] of ["moon", "tide", "light"].entries()) {
      const art = avatarBackground(initial, variant);
      assert.equal(art, avatarBackground(initial, variant));
      assert.match(art, new RegExp('data-motif="' + motif + '"'));
      assert.ok((art.match(/<(?:circle|path) /g) ?? []).length <= 4, "keep thumbnail geometry simple");
      assert.ok(!allBackgrounds.has(art), "duplicate background for " + initial + "/" + variant);
      allBackgrounds.add(art);
      const shapes = art.replaceAll(/ (?:fill|stroke|opacity)="[^"]*"/g, "");
      assert.ok(!allShapes.has(shapes), "duplicate outlines for " + initial + "/" + variant);
      allShapes.add(shapes);
    }
  }
});

test("Vietnamese and Latin initials each retain a distinct warm, cool and muted triplet", () => {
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
});

test("paper and ink keep cream letters readable over the motifs", () => {
  const luminance = hex => [1, 3, 5].reduce((sum, i, index) => {
    const rgb = parseInt(hex.slice(i, i + 2), 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][index] * (rgb <= .04045 ? rgb / 12.92 : ((rgb + .055) / 1.055) ** 2.4);
  }, 0);
  for (const letter of letters) {
    for (const variant of [0, 1, 2]) {
      const [paper, ink] = avatarPalette(letter, variant);
      for (const color of [paper, ink]) {
        assert.ok((luminance("#f5eddd") + .05) / (luminance(color) + .05) >= 4.5);
      }
    }
  }
});
