// The three compositions frame a dark center with waves of cut-paper color.
// Angles, wave outlines, palettes and dots are derived from the full initial.
const layouts = [
  [[8, 91], [83, 115], [178, 121], [266, 84]],
  [[-19, 126], [142, 126], [241, 95]],
  [[38, 110], [106, 82], [195, 111], [309, 116]]
];
// One warm, one cool and one muted palette per initial. Each palette starts
// with a dark field, followed by four independent swatches for the currents.
const palettes = [
  [
    ["#321733", "#f67b53", "#f170a1", "#fdba79", "#bb77ca"], // Sunset
    ["#330f20", "#ed533b", "#fab04d", "#f35477", "#ff937a"], // Hibiscus
    ["#38204c", "#ba91ee", "#fa8e98", "#e75bbb", "#ffb8a2"], // Orchid
    ["#412215", "#df692f", "#f5cf60", "#f2a447", "#efd7a4"], // Amber
    ["#371c29", "#fa7e8f", "#fdb5a7", "#eb4c60", "#b6476d"]  // Guava
  ],
  [
    ["#131f46", "#5374e4", "#4ad5d8", "#8ce8c1", "#6db9fc"], // Deep sea
    ["#192c36", "#648eaa", "#b8e2f1", "#7f9ed5", "#e3eeee"], // Glacier
    ["#102d27", "#3abd95", "#9bdb63", "#6ee2b1", "#50a889"], // Canopy
    ["#231e4a", "#687cfa", "#c0a2fa", "#9373df", "#86b9ff"], // Iris
    ["#102d40", "#31b9ba", "#a1f1dc", "#4b8cca", "#76aea6"]  // Lagoon
  ],
  [
    ["#30261c", "#c8644a", "#e3b846", "#9eaa65", "#df9761"], // Retro
    ["#2b2820", "#c1ac82", "#a5b290", "#dfbe9b", "#978766"], // Sand
    ["#2d2131", "#a28398", "#e0a0a7", "#c29ead", "#b49bc7"], // Dried rose
    ["#292027", "#886b9b", "#d69965", "#cbad93", "#b4a6c1"], // Sepia
    ["#293127", "#8d9e76", "#cd8966", "#e3d8af", "#8ab2a1"], // Terracotta
    ["#36242a", "#bf8269", "#deaeaa", "#8f9bb9", "#edc4a3"]  // Clay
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
  // Latin A-Z and digits, with N mapped to Sunset / Deep sea / Retro.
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
function tint(base, swatch, amount) {
  return "#" + [1, 3, 5].map(i => {
    const start = parseInt(base.slice(i, i + 2), 16);
    const end = parseInt(swatch.slice(i, i + 2), 16);
    return round(start + amount * (end - start)).toString(16).padStart(2, "0");
  }).join("");
}

function wave(points) {
  let path = "M-300 -270L" + points[0].join(" ");
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[i - 1] || points[i], points[i], points[i + 1], points[i + 2] || points[i + 1]];
    const control = [
      round(b[0] + (c[0] - a[0]) / 6), round(b[1] + (c[1] - a[1]) / 6),
      round(c[0] - (d[0] - b[0]) / 6), round(c[1] - (d[1] - b[1]) / 6)
    ];
    path += "C" + [...control, ...c].join(" ");
  }
  return path + "L700 -270Z";
}

// Export the pure renderer for testing the complete catalogue without a browser.
export function avatarBackground(initial, variant) {
  const signature = hexKey(initial) + "-" + variant;
  const rnd = randomFrom(signature);
  const flip = rnd() < .5;
  const twist = round(rnd() * 48) - 24;
  // Keep the old silhouette and dot coordinates when changing the colors.
  rnd();
  rnd();
  const [center, ...swatches] = avatarPalette(initial, variant);
  const patterns = layouts[variant].map(([angle, depth], edge) => {
    const swatch = swatches[(edge + Number(flip)) % swatches.length];
    const scale = .77 + .40 * rnd();
    const drift = rnd() * 100 - 50;
    const crest = Array.from({ length: 11 }, (_, i) => [
      -300 + i * 100 + (rnd() - .5) * 50, (rnd() - .5) * 126
    ]);
    const colors = [.37, .61, .81, 1].map(amount => tint(center, swatch, amount));
    const edgeShift = round(rnd() * 24) - 12;
    const bands = colors.map((fill, i) => {
      const points = crest.map(([x, y], point) => [
        round(x + drift + i * 11 * (point % 2 ? -1 : 1)),
        round(depth * scale - i * 24 + y * (1 - i * .1))
      ]);
      return '<path fill="' + fill + '" d="' + wave(points) + '"/>';
    }).join("");
    return '<g transform="rotate(' + (angle + twist + edgeShift) + ' 200 200)">' + bands + "</g>";
  }).join("");

  const dots = Array.from({ length: 25 }, (_, i) => {
    const angle = rnd() * 2 * Math.PI;
    const distance = 96 + rnd() * 137;
    const x = round(200 + Math.cos(angle) * distance);
    const y = round(200 + Math.sin(angle) * distance);
    const r = 2 + round(rnd() * (i % 5 ? 4 : 8));
    const fill = i % 5 === 0 ? "#fff1d4" : tint(swatches[(i + Number(flip)) % swatches.length], "#fff1d4", .23);
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>';
  }).join("");
  return '<rect width="400" height="400" fill="' + center + '"/>' + patterns + dots;
}

let defs;
const registered = new Set();

export function avatarBackdrop(initial, variant) {
  const id = "ntp-art-" + hexKey(initial) + "-" + variant;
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
    symbol.setAttribute("preserveAspectRatio", "xMidYMid slice");
    symbol.innerHTML = avatarBackground(initial, variant);
    defs.append(symbol);
    registered.add(id);
  }
  return '<svg class="art-backdrop" aria-hidden="true" focusable="false"><use width="100%" height="100%" href="#' + id + '"/></svg>';
}
