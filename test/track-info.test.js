import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTrackInfo, suggestTrackInfo } from "../site/track-info.js";

test("validates and normalizes editable fields without accepting other track properties", () => {
  assert.deepEqual(normalizeTrackInfo({ title: "  Đêm ở Huế  ", artist: "  An ", id: "changed" }),
    { title: "Đêm ở Huế", artist: "An", album: "" });
  assert.equal(normalizeTrackInfo({ title: "  " }), null);
  assert.equal(normalizeTrackInfo({ title: "a", album: "x".repeat(301) }), null);
});

test("suggests from a separated filename without changing an existing artist or title", () => {
  const track = { title: "Gotye - Somebody", artist: "", fileName: "Gotye - Somebody.mp3" };
  assert.deepEqual(suggestTrackInfo(track), { title: "Somebody", artist: "Gotye", album: "" });
  assert.equal(suggestTrackInfo({ ...track, title: "Custom title" }).title, "Custom title");
  assert.equal(suggestTrackInfo({ ...track, artist: "Verified artist" }), null);
  assert.equal(suggestTrackInfo({ ...track, fileName: "No-separator.mp3" }), null);
  assert.equal(suggestTrackInfo({ ...track, fileName: "An — Đêm ở Huế.m4a" }).artist, "An");
});
