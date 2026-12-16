import { artSymbol, avatarPalette } from "./avatar-art.js";

const grooves = [45, 50, 59, 64, 77, 111, 127, 143, 157, 169, 181, 186];

function identity(initial, variant) {
  return "ntp-disc-" + [...initial].map(char => char.codePointAt(0).toString(16)).join("-") + "-" + variant;
}

export function discBackground(initial, variant) {
  const id = identity(initial, variant);
  const [paper, ink, accent] = avatarPalette(initial, variant);
  let seed = 2166136261;
  for (const char of initial) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
  const angle = (((seed >>> 0) / 4294967296 * 180 + variant * 41) % 180).toFixed(2);
  const circle = (r, fill, stroke = "none", width = 0, opacity = 1) =>
    '<circle cx="200" cy="200" r="' + r + '" fill="' + fill + '" stroke="' + stroke +
    '" stroke-width="' + width + '" opacity="' + opacity + '"/>';
  const lines = grooves.map((r, i) => {
    const clear = i === 0 || i === 3 || i === 10;
    return circle(r, "none", accent, clear ? 1.8 : .95, clear ? .37 : .18);
  }).join("");

  // The shape has a true transparent center hole, not a painted black dot.
  return '<defs><clipPath id="' + id + '-rim"><path clip-rule="evenodd" d="M200 8a192 192 0 1 1 0 384a192 192 0 1 1 0-384z M200 174a26 26 0 1 1 0 52a26 26 0 1 1 0-52z"/></clipPath>' +
    '<radialGradient id="' + id + '-metal" cx="30%" cy="24%" r="80%"><stop stop-color="' + accent +
    '" stop-opacity=".76"/><stop offset=".58" stop-color="' + ink + '"/><stop offset="1" stop-color="' + paper + '"/></radialGradient>' +
    '<linearGradient id="' + id + '-shine" x1="0%" y1="100%" x2="100%" y2="0%"><stop stop-color="' + accent +
    '" stop-opacity=".13"/><stop offset=".40" stop-color="' + accent + '" stop-opacity=".02"/><stop offset=".51" stop-color="' +
    accent + '" stop-opacity=".31"/><stop offset=".70" stop-color="' + accent + '" stop-opacity=".03"/><stop offset="1" stop-color="' +
    accent + '" stop-opacity=".18"/></linearGradient></defs>' +
    '<g clip-path="url(#' + id + '-rim)" data-disc="true">' +
    circle(190, "url(#" + id + "-metal)", accent, 3.2) +
    '<g transform="rotate(' + angle + ' 200 200)">' +
    circle(187, "url(#" + id + "-shine)") +
    '<path d="M200 200L-20 24Q-4 3 22-20Z M200 200L420 376Q404 397 378 420Z" fill="' + accent + '" opacity=".15"/>' +
    '<path d="M42 299A186 186 0 0 1 197 14M154 162A60 60 0 0 1 254 173" fill="none" stroke="' +
    accent + '" stroke-width="2.6" stroke-linecap="round" opacity=".63"/></g>' +
    lines + circle(31, "none", accent, 4.2, .76) + '</g>';
}

export function discBackdrop(initial, variant) {
  return artSymbol(identity(initial, variant), () => discBackground(initial, variant), "xMidYMid meet");
}
