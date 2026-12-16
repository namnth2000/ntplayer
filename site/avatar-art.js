// The three compositions frame a dark center with waves of cut-paper color.
// Angles, wave outlines, palettes and dots are derived from the full initial.
const layouts = [
  [[8, 91], [83, 115], [178, 121], [266, 84]],
  [[-19, 126], [142, 126], [241, 95]],
  [[38, 110], [106, 82], [195, 111], [309, 116]]
];
const inks = [
  [321, 9, 34, 54],    // raspberry to amber
  [263, 291, 326, 354], // violet to coral
  [216, 190, 165, 95],  // lapis to mint
  [211, 241, 269, 300], // blue to orchid
  [330, 353, 19, 42]    // magenta to peach
];
const paletteOrders = [[1, 0, 2, 3], [2, 0, 4], [0, 1, 2, 3]];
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
const color = (h, s, l) => "hsl(" + ((h + 360) % 360) + "," + s + "%," + l + "%)";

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
  const shift = round(rnd() * 76) - 38;
  const center = color(239 + round(rnd() * 61) - 30, 62, 21);
  const patterns = layouts[variant].map(([angle, depth], edge) => {
    const hues = inks[paletteOrders[variant][flip ? (edge + 1) % layouts[variant].length : edge]];
    const scale = .77 + .40 * rnd();
    const drift = rnd() * 100 - 50;
    const crest = Array.from({ length: 11 }, (_, i) => [
      -300 + i * 100 + (rnd() - .5) * 50, (rnd() - .5) * 126
    ]);
    const colors = hues.map((hue, i) => color(hue + shift, [66, 78, 88, 93][i], [33, 43, 55, 70][i]));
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
    const fill = i % 4 === 0 ? "#fff1c9" : color([335, 43, 172, 199, 271][i % 5] + shift, 88, 69);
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
