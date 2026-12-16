import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarBackground } from "../site/avatar-art.js";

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
