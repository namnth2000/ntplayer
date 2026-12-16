import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarStyle } from "../site/avatar.js";

test("takes the first letter or digit and keeps Vietnamese accents", () => {
  for (const [title, expected] of [
    ["Đêm ở Huế", "Đ"], [" ... đầu tiên", "Đ"], [" a\u0301nh trăng", "Á"],
    ["🎵 2027", "2"], ["東京", "東"], ["", "♪"], ["?!", "♪"]
  ]) assert.equal(avatarStyle(title).initial, expected);
});

test("each initial has exactly three stable designs across different identities", () => {
  const variants = new Set();
  for (let id = 0; id < 60; id++) {
    const seed = "song:" + id;
    const style = avatarStyle("Dawn " + id, seed);
    assert.deepEqual(style, avatarStyle("Day " + id, seed));
    variants.add(style.variant);
  }
  assert.deepEqual([...variants].sort(), [0, 1, 2]);
});
