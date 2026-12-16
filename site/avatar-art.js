// Printed-sleeve colors: paper, ink and a small accent rather than rainbow bands.
const palettes = [
  [
    ["#49343e", "#5c4149", "#bf9083"], // mulberry / faded rose
    ["#52392f", "#67483c", "#c99d78"], // warm clay
    ["#433846", "#554459", "#ae94b2"], // smoke and violet
    ["#544235", "#6c5340", "#d0b386"], // tea / amber
    ["#4a3534", "#604341", "#c48979"]  // burnt rose
  ],
  [
    ["#293e4b", "#374f5b", "#a3bfc4"], // evening blue
    ["#3e454c", "#505962", "#acbac9"], // fog blue
    ["#33453c", "#41584b", "#9fb6a2"], // fern
    ["#393e52", "#494f67", "#a9accb"], // twilight
    ["#2e4544", "#395957", "#a0c2b8"]  // low tide
  ],
  [
    ["#494238", "#5c5545", "#bdaf80"], // olive / paper
    ["#4d473b", "#61594b", "#c7b59a"], // sand linen
    ["#473e44", "#574951", "#bba4ab"], // dried petals
    ["#454747", "#535a59", "#acb6af"], // stone
    ["#424a3f", "#505c4d", "#a5b49d"], // sage shade
    ["#4f4039", "#614d43", "#bd9f8c"]  // soft sepia
  ]
];
const vowels = [..."AĂÂEÊIOÔƠUƯY"];
const marks = ["", "\u0300", "\u0301", "\u0309", "\u0303", "\u0323"];
const commonInitials = [...new Set([
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZĐ0123456789",
  ...vowels.flatMap(letter => marks.map(mark => (letter + mark).normalize("NFC")))
])];
const initialIndex = new Map(commonInitials.map((letter, index) => [letter, index]));
const paletteCount = palettes.reduce((count, group) => count * group.length, 1);

export function avatarPalette(initial, variant) {
  const slot = initialIndex.get(initial);
  // A coprime step traverses all 150 triplets without repeats for Vietnamese,
  // Latin A-Z and digits, with N mapped to rose / evening blue / olive.
  const rank = slot === undefined
    ? Math.floor(randomFrom("palette:" + initial)() * paletteCount)
    : ((slot - initialIndex.get("N")) * 47 % paletteCount + paletteCount) % paletteCount;
  const warm = rank % palettes[0].length;
  const cool = Math.floor(rank / palettes[0].length) % palettes[1].length;
  const muted = Math.floor(rank / (palettes[0].length * palettes[1].length));
  // Stagger the columns to spread cool and muted palettes across initials.
  const index = [warm, cool + warm, muted + warm + cool][variant] % palettes[variant].length;
  return palettes[variant][index];
}
const ns = "http://www.w3.org/2000/svg";

function randomFrom(key) {
  let state = 2166136261;
  for (const char of key) state = Math.imul(state ^ char.codePointAt(0), 16777619);
  return () => {
    // Mix nearby Unicode initials before drawing coordinates.
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const hexKey = text => [...text].map(char => char.codePointAt(0).toString(16)).join("-");
const round = Math.round;
const fill = (d, ink, opacity) => '<path d="' + d + '" fill="' + ink + '" opacity="' + opacity + '"/>';
const stroke = (d, ink, width, opacity) =>
  '<path d="' + d + '" fill="none" stroke="' + ink + '" stroke-width="' + width + '" opacity="' + opacity + '"/>';

function moon(rnd, paper, ink, accent) {
  const x = 304 + round(rnd() * 77);
  const y = 30 + round(rnd() * 76);
  const r = 99 + round(rnd() * 45);
  const edge = .53 + rnd() * .15;
  const shadow = '<circle cx="' + (x + 9) + '" cy="' + (y + 12) + '" r="' + (r + 6) + '" fill="' + ink + '"/>';
  const disc = '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + accent + '" opacity="' + edge.toFixed(2) + '"/>';
  const arc = '<circle cx="' + (x - 24) + '" cy="' + (y - 25) + '" r="' + (r - 4) + '" fill="' + paper + '"/>';
  return shadow + disc + arc + '<circle cx="' + (x - 89) + '" cy="' + (y + 138) + '" r="3.2" fill="' + accent + '" opacity=".60"/>';
}

function tide(rnd, paper, ink, accent) {
  const start = 299 + round(rnd() * 49);
  const crest = 263 + round(rnd() * 63);
  const end = 240 + round(rnd() * 91);
  const sway = 105 + round(rnd() * 75);
  const curve = "M-12 " + start + " C" + sway + " " + (start - 62) + " 213 " + (crest + 30) + " 341 " + crest +
    " Q386 " + (crest - 10) + " 412 " + end;
  return fill(curve + "V412H-12Z", ink, .86) + stroke(curve, accent, 4.2, .63) +
    '<g transform="translate(-15 21)">' + stroke(curve, accent, 2.7, .30) + "</g>";
}

function light(rnd, paper, ink, accent) {
  const top = 275 + round(rnd() * 57);
  const bottom = 188 + round(rnd() * 83);
  const width = 46 + round(rnd() * 49);
  const taper = 12 + round(rnd() * 27);
  const direction = rnd() < .5 ? "" : ' transform="translate(400 0) scale(-1 1)"';
  return "<g" + direction + ">" +
    fill("M" + (top - 9) + " -6H410V406H" + (bottom - 20) + "Z", ink, .76) +
    fill("M" + top + " -6h" + width + "L" + (bottom + taper) + " 406H" + bottom + "Z", accent, .28) +
    stroke("M" + (top + 7) + " -6L" + (bottom + 6) + " 406", accent, 3.5, .46) + "</g>";
}

const motifs = [moon, tide, light];
const names = ["moon", "tide", "light"];

// Original vector art, generated once per initial and variant; no cover files.
export function avatarBackground(initial, variant) {
  const rnd = randomFrom("sleeve:" + hexKey(initial) + "-" + variant);
  const [paper, ink, accent] = avatarPalette(initial, variant);
  return '<rect width="400" height="400" fill="' + paper + '"/><g data-motif="' + names[variant] + '">' +
    motifs[variant](rnd, paper, ink, accent) + "</g>";
}

let defs;
const registered = new Set();

export function avatarBackdrop(initial, variant) {
  return artSymbol("ntp-art-" + hexKey(initial) + "-" + variant, () => avatarBackground(initial, variant));
}

export function artSymbol(id, render, aspect = "xMidYMid slice") {
  if (!registered.has(id)) {
    if (!defs) {
      // Keep definitions in a zero-size sprite sheet, not display:none, for Safari.
      const root = document.createElementNS(ns, "svg");
      root.setAttribute("aria-hidden", "true");
      root.setAttribute("width", "0");
      root.setAttribute("height", "0");
      root.setAttribute("class", "art-definitions");
      defs = document.createElementNS(ns, "defs");
      root.append(defs);
      document.body.append(root);
    }
    const symbol = document.createElementNS(ns, "symbol");
    symbol.setAttribute("id", id);
    symbol.setAttribute("viewBox", "0 0 400 400");
    symbol.setAttribute("preserveAspectRatio", aspect);
    symbol.innerHTML = render();
    defs.append(symbol);
    registered.add(id);
  }
  return '<svg class="art-backdrop" aria-hidden="true" focusable="false"><use width="100%" height="100%" href="#' + id + '"/></svg>';
}
