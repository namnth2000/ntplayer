export const trackInfoLimit = 300;

export function normalizeTrackInfo(values) {
  const field = key => String(values[key] ?? "").trim();
  const info = { title: field("title"), artist: field("artist"), album: field("album") };
  if (!info.title || Object.values(info).some(value => value.length > trackInfoLimit)) return null;
  return info;
}

export function suggestTrackInfo(track) {
  if (track.artist || !track.fileName) return null;
  const stem = track.fileName.replace(/\.[^.]+$/, "");
  const match = /^(.+?)\s+[-–—]\s+(.+)$/.exec(stem);
  if (!match) return null;
  const suggestion = normalizeTrackInfo({
    title: track.title === stem ? match[2] : track.title,
    artist: match[1],
    album: track.album
  });
  return suggestion && suggestion.artist ? suggestion : null;
}
