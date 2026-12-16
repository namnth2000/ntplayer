const initialPattern = /[\p{L}\p{N}]\p{M}*/u;

function hash(value) {
  let result = 0x811c9dc5;
  for (const character of value) {
    result = Math.imul(result ^ character.codePointAt(0), 0x01000193);
  }
  return result >>> 0;
}

export function avatarStyle(name, seed) {
  const letter = String(name ?? "").normalize("NFC").match(initialPattern)?.[0] ?? "";
  const initial = letter.toUpperCase().match(initialPattern)?.[0] ?? "♪";
  // A stable identity rolls one of three designs, without storing any artwork.
  const variant = hash(seed ?? String(name ?? "").normalize("NFC")) % 3;
  const hue = (hash(initial) % 360 + 91 * variant) % 360;
  return { initial, variant, hue };
}
