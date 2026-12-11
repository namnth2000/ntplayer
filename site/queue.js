export function restoreQueue(saved, hasTrack) {
  const items = (saved?.items || []).filter(item => hasTrack(item.id));
  const current = items.findIndex(item => item.key === saved?.currentKey);
  return {
    items,
    index: current >= 0 ? current : items.length ? 0 : -1,
    shuffle: Boolean(saved?.shuffle),
    repeat: ["all", "one"].includes(saved?.repeat) ? saved.repeat : "off"
  };
}

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [items[index], items[swap]] = [items[swap], items[index]];
  }
  return items;
}

function entry(id, rank) {
  return { id, key: crypto.randomUUID(), rank };
}

export function startQueue(queue, ids, start) {
  const entries = ids.map((id, index) => entry(id, index));
  if (!entries[start]) return;
  if (queue.shuffle && entries.length > 1) {
    const [selected] = entries.splice(start, 1);
    queue.items = [selected, ...shuffle(entries)];
    queue.index = 0;
  } else {
    queue.items = entries;
    queue.index = start;
  }
}

export function toggleShuffle(queue) {
  queue.shuffle = !queue.shuffle;
  const first = queue.index + 1;
  const remainder = queue.items.slice(first);
  const reordered = queue.shuffle ? shuffle(remainder) : remainder.sort((a, b) => a.rank - b.rank);
  queue.items.splice(first, remainder.length, ...reordered);
}

export function addToQueue(queue, id, next) {
  const position = next ? queue.index + 1 : queue.items.length;
  const previousRank = queue.items[position - 1]?.rank ?? -1;
  const nextRank = queue.items[position]?.rank ?? previousRank + 2;
  queue.items.splice(position, 0, entry(id, (previousRank + nextRank) / 2));
  if (queue.index < 0) queue.index = 0;
}

export function removeFromQueue(queue, id) {
  const current = queue.items[queue.index];
  const position = queue.index;
  const removedBefore = queue.items.slice(0, position).filter(item => item.id === id).length;
  queue.items = queue.items.filter(item => item.id !== id);
  const index = queue.items.indexOf(current);
  queue.index = index >= 0 ? index : Math.min(Math.max(0, position - removedBefore), queue.items.length - 1);
}

export function moveItem(queue, key, delta) {
  const index = queue.items.findIndex(item => item.key === key);
  const target = index + delta;
  if (index <= queue.index || target <= queue.index || target >= queue.items.length) return;
  const [item] = queue.items.splice(index, 1);
  queue.items.splice(target, 0, item);
  if (!queue.shuffle) queue.items.forEach((item, rank) => { item.rank = rank; });
}

export function following(queue, automatic) {
  if (queue.index < 0) return -1;
  if (automatic && queue.repeat === "one") return queue.index;
  if (queue.index + 1 < queue.items.length) return queue.index + 1;
  return queue.repeat === "all" ? 0 : -1;
}
