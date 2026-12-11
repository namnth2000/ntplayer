import assert from "node:assert/strict";
import test from "node:test";
import { byteRange } from "../site/ranges.js";
import { addToQueue, following, moveItem, removeFromQueue, restoreQueue, startQueue, toggleShuffle } from "../site/queue.js";

test("local audio supports range probes, seeks and invalid requests", () => {
  assert.deepEqual(byteRange("bytes=0-1", 200), [0, 1]);
  assert.deepEqual(byteRange("bytes=150-", 200), [150, 199]);
  assert.deepEqual(byteRange("bytes=-4", 200), [196, 199]);
  assert.deepEqual(byteRange("bytes=3-999", 200), [3, 199]);
  assert.equal(byteRange("bytes=200-202", 200), false);
  assert.equal(byteRange("bytes=3-1", 200), false);
  assert.equal(byteRange("bytes=-0", 200), false);
  assert.equal(byteRange(null, 200), null);
});

test("shuffle keeps the current song and restores the remaining natural order", () => {
  const queue = restoreQueue(null, () => true);
  startQueue(queue, ["a", "b", "c", "d"], 1);
  toggleShuffle(queue);
  assert.equal(queue.items[queue.index].id, "b");
  assert.deepEqual(new Set(queue.items.map(item => item.id)), new Set(["a", "b", "c", "d"]));
  toggleShuffle(queue);
  assert.deepEqual(queue.items.map(item => item.id), ["a", "b", "c", "d"]);
});

test("queue distinguishes repeat one at track end from pressing next", () => {
  const queue = restoreQueue(null, () => true);
  startQueue(queue, ["a", "b"], 0);
  queue.repeat = "one";
  assert.equal(following(queue, true), 0);
  assert.equal(following(queue, false), 1);
  queue.index = 1;
  queue.repeat = "all";
  assert.equal(following(queue, true), 0);
  queue.repeat = "off";
  assert.equal(following(queue, true), -1);
});

test("queue removes stale audio and preserves the active entry when possible", () => {
  const queue = restoreQueue(null, () => true);
  startQueue(queue, ["a", "b", "c"], 1);
  const current = queue.items[1];
  addToQueue(queue, "d", true);
  assert.deepEqual(queue.items.map(item => item.id), ["a", "b", "d", "c"]);
  moveItem(queue, queue.items[3].key, -1);
  assert.deepEqual(queue.items.map(item => item.id), ["a", "b", "c", "d"]);
  removeFromQueue(queue, "a");
  assert.equal(queue.items[queue.index], current);
  const restored = restoreQueue({ items: queue.items, currentKey: current.key }, id => id !== "b");
  assert.equal(restored.items[restored.index].id, "c");
});
