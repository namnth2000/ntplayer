import { test } from "node:test";
import assert from "node:assert/strict";
import { discBackground } from "../site/disc-art.js";

test("disc backgrounds remain stable, with different geometry and unique SVG references", () => {
  const styles = new Set();
  const resourceIds = new Set();
  for (const initial of [..."ABCDĐEÊGHIJKLMNOÔƠPQRSTUƯVXYẴÉ0歌♪"]) {
    for (const variant of [0, 1, 2]) {
      const disc = discBackground(initial, variant);
      assert.equal(disc, discBackground(initial, variant));
      assert.match(disc, /clip-rule="evenodd"/);
      assert.match(disc, /M200 174a26/);
      for (const [, id] of disc.matchAll(/ id="([^"]+)"/g)) {
        assert.ok(!resourceIds.has(id), "duplicate SVG id");
        resourceIds.add(id);
      }
      const appearance = disc.replaceAll(/ntp-disc-[a-f0-9-]+/g, "disc");
      assert.ok(!styles.has(appearance), "duplicate disc appearance");
      styles.add(appearance);
    }
  }
});
