import { discBackdrop } from "./disc-art.js";
import { avatarBackdrop } from "./avatar-art.js";
import { avatarStyle } from "./avatar.js";
import { deleteTrack, getLibrary, listTracks, updateLibrary, updateTrackInfo } from "./db.js";
import { normalizeTrackInfo, suggestTrackInfo, trackInfoLimit } from "./track-info.js";
import { icon } from "./icons.js";
import { getLanguage, languages, setLanguage, t } from "./i18n.js";
import { importTracks } from "./import.js";
import { readSetting, saveSetting, setupPlayer } from "./player.js";
import { following } from "./queue.js";

const $ = selector => document.querySelector(selector);
const content = $("#content");
const dialog = $("#dialog");
const fileInput = $("#file-input");
const folderInput = $("#folder-input");
const systemTheme = matchMedia("(prefers-color-scheme: light)");
let collator;
const tracks = new Map();
const views = new Set(["home", "library", "search", "favorites", "recent", "playlists", "settings", "playlist"]);
const sortLabels = { title: "sortTitle", newest: "sortNewest", artist: "artist", album: "album" };
const tabs = { songs: "songs", artists: "artists", albums: "albums" };
const desktopNav = [["home", "home"], ["search", "search"], ["library", "library"], ["favorites", "heart"]];
const mobileNav = [["home", "home"], ["library", "library"], ["favorites", "heart"], ["playlists", "playlist"]];
let library = { lists: [], favorites: [], recent: [] };
let view = "home";
let playlistId = "";
let groupKey = "";
let tab = "songs";
let sort = readSetting("sort");
if (!(sort in sortLabels)) sort = "newest";
let query = "";
let visibleIds = [];
let openDialog = "";
let installPrompt;
let importing = false;
let importSummary;
let player;
let storageEstimate;
let hasStorageError = false;

function h(value) {
  const replacements = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => replacements[character]);
}

function time(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

function bytes(size) {
  if (!size) return "0 MB";
  return new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(size / 1048576) + " MB";
}

function applyLanguage(language) {
  setLanguage(language);
  const locale = getLanguage();
  document.documentElement.lang = locale;
  collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });
  document.querySelectorAll("[data-i18n]").forEach(node => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll("[data-i18n-label]").forEach(node => { node.setAttribute("aria-label", t(node.dataset.i18nLabel)); });
  $('meta[name="description"]').content = t("description");
}

function styleTheme() {
  let theme = readSetting("theme");
  if (!["light", "dark", "system"].includes(theme)) theme = "dark";
  document.documentElement.dataset.theme = theme;
  const light = theme === "light" || (theme === "system" && systemTheme.matches);
  $('meta[name="theme-color"]').content = light ? "#f7f7f1" : "#111a15";
}

function iconButton(name, label, action, extra = "", classes = "") {
  return '<button class="icon-btn ' + classes + '" type="button" aria-label="' + h(label) + '" title="' + h(label) +
    '" data-action="' + action + '" ' + extra + '>' + icon(name) + '</button>';
}

function primary(label = t("addMusic"), attr = "data-import", name = "plus") {
  return '<button class="primary" ' + attr + '>' + icon(name) + " " + label + "</button>";
}

function link(label, attr, name = "arrow") {
  return '<button class="text-btn" ' + attr + '>' + label + icon(name) + "</button>";
}

function showToast(message) {
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = message;
  const host = dialog.open && dialog.querySelector(".dialog-toasts");
  (host || $("#toasts")).append(item);
  setTimeout(() => item.remove(), 4200);
}

function handleFailure(error) {
  console.error(error);
  showToast(t("saveError"));
}

function countText(count) { return t("countSongs", { count }); }

function avatar(name, seed, classes = "cover") {
  const { initial, variant } = avatarStyle(name, seed);
  return '<span class="' + classes + ' letter-art" aria-hidden="true">' +
    avatarBackdrop(initial, variant) + '<span>' + h(initial) + "</span></span>";
}

function disc(name, seed, classes = "cover") {
  const { initial, variant } = avatarStyle(name, seed);
  return '<span class="' + classes + ' disc-art" aria-hidden="true"><span class="disc-face">' +
    discBackdrop(initial, variant) + '<span class="disc-initial">' + h(initial) + '</span>' +
    '<span class="disc-caption">SIDE ' + (variant === 1 ? "B" : "A") + "</span></span></span>";
}

function cover(track, large = false) {
  const classes = "cover" + (large ? " aside-cover" : "");
  if (track) return disc(track.title, "song:" + track.id, classes);
  return '<span class="' + classes + ' empty" aria-hidden="true">' +
    (large ? "" : icon("music")) + "</span>";
}

function albumCover(group) {
  const source = group.items.find(track => track.coverURL)?.coverURL;
  return '<span class="cover" aria-hidden="true">' +
    (source ? '<img src="' + h(source) + '" alt="">' : icon("disc")) + "</span>";
}

function trackArtist(track) { return track.artist || t("unknownArtist"); }

function trackInfo(track) {
  return h(trackArtist(track) + (track.album ? " · " + track.album : ""));
}

function favoriteButton(track) {
  if (!track) return "";
  const liked = library.favorites.includes(track.id);
  return iconButton("heart", liked ? t("unfavorite") : t("favorite"), "favorite",
    'data-id="' + track.id + '" aria-pressed="' + liked + '"', liked ? "is-active" : "");
}

function row(track, action = "play-row", extras = "", controls = "") {
  return '<div class="row" data-row-id="' + track.id + '" aria-current="' + (player?.current()?.id === track.id) +
    '"><button class="row-play" data-action="' + action + '" data-id="' + track.id + '" ' + extras + ">" +
    cover(track) + '<span class="row-text"><strong>' + h(track.title) + "</strong><small>" + trackInfo(track) +
    "</small></span></button>" + controls + "</div>";
}

function regularRows(items, options = {}) {
  visibleIds = items.map(track => track.id);
  return items.map((track, index) => row(track, "play-row", 'data-index="' + index + '"',
    (options.compact ? "" : '<small class="duration">' + time(track.duration) + "</small>" + favoriteButton(track)) +
    iconButton("more", t("optionsFor", { title: track.title }), "track-menu", 'data-id="' + track.id + '"'))).join("") ||
    empty(options.title || t("noSongs"), options.detail || "", options.action || "");
}

function empty(title, detail = "", action = "", symbol = "music") {
  return '<div class="empty-card"><span class="tile-icon">' + icon(symbol) + "</span><div><strong>" + title + "</strong>" +
    (detail ? "<p>" + detail + "</p>" : "") + "</div>" + action + "</div>";
}

function pageTitle(title, action = "", subtitle = "") {
  return '<div class="page-title"><div><h1>' + h(title) + "</h1>" +
    (subtitle ? '<p class="muted">' + h(subtitle) + "</p>" : "") + "</div>" + action + "</div>";
}

function sorted() {
  return Array.from(tracks.values()).sort((a, b) => {
    const byTitle = collator.compare(a.title, b.title);
    if (sort === "newest") return b.added - a.added || byTitle;
    if (sort === "artist" || sort === "album") return collator.compare(a[sort], b[sort]) || byTitle;
    return byTitle;
  });
}

function itemsFor(ids) {
  return ids.map(id => tracks.get(id)).filter(Boolean);
}

function flat(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

function groups(items) {
  const map = new Map();
  for (const track of items) {
    const rawTitle = tab === "albums" ? track.album : track.artist;
    const rawArtist = tab === "albums" && track.album ? track.albumArtist || track.artist : "";
    const label = rawTitle || t(tab === "albums" ? "unknownAlbum" : "unknownArtist");
    const info = tab === "albums" && track.album ? rawArtist || t("unknownArtist") : "";
    const key = JSON.stringify([rawTitle, rawArtist]);
    if (!map.has(key)) map.set(key, { key, label, info, items: [] });
    const group = map.get(key);
    group.items.push(track);
  }
  return Array.from(map.values());
}

function tabButton(label, attr, active) {
  return '<button class="tab" ' + attr + ' aria-pressed="' + Boolean(active) + '">' + label + "</button>";
}

function gridCard(title, detail, art, attr) {
  return '<button class="grid-card truncate" ' + attr + ">" + art + "<strong>" + h(title) +
    '</strong><span class="muted small">' + h(detail) + "</span></button>";
}

function resumeCard(track) {
  if (!track) return "";
  return '<div class="section-title"><h2>' + t("continueListening") + '</h2></div><article class="resume-card">' +
    disc(track.title, "song:" + track.id, "resume-art") +
    '<div class="resume-details"><div class="truncate"><strong>' + h(track.title) + '</strong><p class="muted">' +
    h(trackArtist(track)) + "</p></div>" + playButton("resume-play") +
    '<span class="progress-meter" data-progress aria-hidden="true"></span></div></article>';
}

function home() {
  if (!tracks.size) {
    return '<section class="hero"><div class="hero-content"><h1>' + t("heroTitle") +
      "</h1><p>" + t("heroDetail") + "</p>" + primary() + "</div></section>";
  }
  const current = player?.current();
  const history = itemsFor(library.recent);
  const recent = history.filter(track => track.id !== current?.id);
  const showNew = !current && !history.length;
  const items = showNew ? [...tracks.values()].sort((a, b) => b.added - a.added) : recent;
  const destination = showNew ? "library" : "recent";
  const showAll = items.length > 3 || history.length > recent.length;
  return '<div class="home-content">' + pageTitle(t("home"), primary()) +
    '<section class="resume-section" data-resume>' + resumeCard(current) + "</section>" +
    '<section class="section recent-section"><div class="section-title"><h2>' + t(showNew ? "sortNewest" : "recent") + "</h2>" +
    (showAll ? link(t("seeAll"), 'data-view="' + destination + '"', "right") : "") + "</div>" +
    regularRows(items.slice(0, 3), { compact: true, title: t(current ? "noOtherRecent" : "noRecent") }) + "</section></div>";
}

function libraryPage() {
  const items = sorted();
  const groupList = tab === "songs" ? [] : groups(items);
  const activeGroup = groupList.find(group => group.key === groupKey);
  if (activeGroup) {
    const order = tab === "albums"
      ? [...activeGroup.items].sort((a, b) => a.disc - b.disc || a.number - b.number || collator.compare(a.title, b.title))
      : activeGroup.items;
    return link(t("backToLibrary"), 'data-action="ungroup"', "left") + pageTitle(activeGroup.label,
      primary(t("playAll"), 'data-action="play-all"', "play"), activeGroup.info || countText(order.length)) + regularRows(order);
  }
  const libraryTabs = Object.entries(tabs).map(([key, label]) => tabButton(t(label), 'data-tab="' + key + '"', key === tab)).join("");
  const options = Object.entries(sortLabels).map(([key, label]) => '<option value="' + key + '"' + (key === sort ? " selected" : "") + ">" + t(label) + "</option>").join("");
  let results;
  if (tab === "songs") results = regularRows(items, { detail: t("libraryImportDetail") });
  else if (groupList.length) results = '<div class="grid">' + groupList.map(group => gridCard(group.label,
    [group.info, countText(group.items.length)].filter(Boolean).join(" · "),
    tab === "artists" ? avatar(group.label, "artist:" + group.key) : albumCover(group),
    'data-group="' + h(group.key) + '"')).join("") + "</div>";
  else results = empty(t("emptyLibrary"), t(tab === "artists" ? "emptyArtists" : "emptyAlbums"));
  const actions = '<div class="top-actions">' + (tab === "songs" && items.length ? primary(t("playAll"), 'data-action="play-all"', "play") : "") +
    primary() + "</div>";
  return pageTitle(t("library"), actions, countText(items.length)) + '<div class="toolbar library-toolbar"><div class="tabs">' + libraryTabs +
    '</div><label class="sort-control" title="' + h(t("sortBy")) + '">' + icon("sort") +
    '<select id="sort" aria-label="' + h(t("sortBy")) + '">' + options + "</select></label></div>" + results;
}

function searchResults() {
  const terms = flat(query).trim().split(/\s+/).filter(Boolean);
  const items = terms.length ? sorted().filter(track => {
    const haystack = flat([track.title, track.artist, track.album, track.albumArtist, track.fileName].join(" "));
    return terms.every(term => haystack.includes(term));
  }) : [];
  if (!terms.length) {
    visibleIds = [];
    return empty(t("searchLibrary"), t("searchDetail"), "", "search");
  }
  return regularRows(items, { title: t("noResults"), detail: t("trySearch") });
}

function playlistPage(list) {
  if (!list) return empty(t("playlistMissing"));
  const items = itemsFor(list.ids);
  const trackRows = items.map((track, index) => row(track, "play-row", 'data-index="' + index + '"',
    iconButton("up", t("moveUp"), "list-up", 'data-id="' + track.id + '"' + (index === 0 ? " disabled" : "")) +
    iconButton("down", t("moveDown"), "list-down", 'data-id="' + track.id + '"' + (index === items.length - 1 ? " disabled" : "")) +
    iconButton("close", t("removeFromPlaylist"), "list-remove", 'data-id="' + track.id + '"'))).join("");
  visibleIds = items.map(track => track.id);
  return link(t("allPlaylists"), 'data-view="playlists"', "left") +
    pageTitle(list.name, iconButton("more", t("playlistOptions"), "playlist-menu"), countText(items.length)) +
    '<div class="toolbar"><div class="tabs">' + primary(t("addSongs"), 'data-action="playlist-pick"') +
    (items.length ? '<button class="secondary" data-action="play-all">' + icon("play") + t("playAll") + "</button>" : "") +
    "</div></div>" + (trackRows || empty(t("emptyPlaylist"), t("emptyPlaylistDetail")));
}

function playlistsPage() {
  const cards = library.lists.map(list => gridCard(list.name, countText(list.ids.length),
    disc(list.name, "playlist:" + list.id),
    'data-view="playlist" data-list="' + list.id + '"')).join("");
  return pageTitle(t("playlists"), primary(t("newPlaylist"), "data-new-list")) +
    (cards ? '<div class="grid">' + cards + "</div>" : empty(t("noPlaylists"), t("noPlaylistsDetail")));
}

function settingsPage() {
  const theme = document.documentElement.dataset.theme;
  const size = [...tracks.values()].reduce((total, track) => total + track.size + (track.cover?.size || 0), 0);
  const remaining = storageEstimate?.quota - storageEstimate?.usage;
  const setting = (key, label, value, body) =>
    '<details class="setting-row" data-setting="' + key + '"' +
    (content.querySelector('[data-setting="' + key + '"][open]') ? " open" : "") + '><summary><strong>' +
    label + '</strong><span class="muted">' + value + "</span>" + icon("right") + "</summary>" +
    '<div class="setting-body">' + body + "</div></details>";
  const themes = ["light", "dark", "system"].map(id => tabButton(t(id), 'data-theme-choice="' + id + '"', id === theme)).join("");
  const locale = getLanguage();
  const languageTabs = Object.entries(languages).map(([id, label]) =>
    tabButton(label, 'data-language-choice="' + id + '" lang="' + id + '"', id === locale)).join("");
  const usage = t("tracksSaved", { count: countText(tracks.size), size: bytes(size) });
  const storage = (Number.isFinite(remaining) ? '<p class="muted small">' +
    t("storageRemaining", { size: bytes(Math.max(0, remaining)) }) + "</p>" : "") +
    link(t("manageLibrary"), 'data-view="library"');
  const installation = '<p class="muted small">' + t("installDetail") + "</p>" + link(t("installHelp"), 'data-action="install"');
  return pageTitle(t("settings")) + '<div class="settings-list">' +
    setting("theme", t("appearance"), t(theme), '<div class="tabs">' + themes + "</div>") +
    setting("language", t("language"), '<span lang="' + locale + '">' + languages[locale] + "</span>",
      '<div class="tabs">' + languageTabs + "</div>") +
    setting("storage", t("musicStorage"), usage, storage) +
    setting("installation", t("installApp"), "", installation) + "</div>";
}

function renderContent() {
  visibleIds = [];
  let page;
  const savedItems = view === "favorites" ? itemsFor(library.favorites) : itemsFor(library.recent);
  switch (view) {
    case "library": page = libraryPage(); break;
    case "search":
      page = pageTitle(t("search")) + '<label class="search-box">' + icon("search") +
        '<input type="search" id="query" aria-label="' + h(t("searchLibrary")) + '" placeholder="' + h(t("searchPlaceholder")) + '" value="' + h(query) +
        '"></label><div id="search-results">' + searchResults() + "</div>";
      break;
    case "favorites":
    case "recent":
      page = pageTitle(t(view), savedItems.length ? primary(t("playAll"), 'data-action="play-all"', "play") : "") +
        regularRows(savedItems, { title: view === "favorites" ? t("noFavorites") : t("noRecent"),
          detail: view === "favorites" ? t("favoriteDetail") : t("recentDetail") });
      break;
    case "playlist": page = playlistPage(library.lists.find(list => list.id === playlistId)); break;
    case "playlists": page = playlistsPage(); break;
    case "settings": page = settingsPage(); break;
    default: page = home();
  }
  if (hasStorageError) page = empty(t("storageError"), t("storageErrorDetail")) + page;
  content.innerHTML = page;
  updateTime();
}

function navItem(key, symbol) {
  const current = key === view || (key === "playlists" && view === "playlist");
  return '<button class="nav-btn" data-view="' + key + '"' + (current ? ' aria-current="page"' : "") + ">" + icon(symbol) + t(key) + "</button>";
}

function renderNav() {
  $("#desktop-nav").innerHTML = desktopNav.map(([key, symbol]) => navItem(key, symbol)).join("");
  $("#mobile-nav").innerHTML = mobileNav.map(([key, symbol]) => navItem(key, symbol)).join("");
  $("#sidebar-lists").innerHTML = library.lists.map(list => '<button class="nav-btn truncate" data-view="playlist" data-list="' +
    list.id + '"' + (view === "playlist" && list.id === playlistId ? ' aria-current="page"' : "") + ">" +
    disc(list.name, "playlist:" + list.id) + "<span>" + h(list.name) + "</span></button>").join("") || '<p class="small muted" style="padding-left:11px">' + t("noPlaylists") + "</p>";
  const activeList = view === "playlist" && library.lists.find(list => list.id === playlistId);
  $("#breadcrumb").textContent = activeList?.name || t(view);
  $(".settings-nav").toggleAttribute("aria-current", view === "settings");
  if (view === "settings") $(".settings-nav").setAttribute("aria-current", "page");
}

function render() {
  renderNav();
  renderContent();
  renderPlayer();
}

function navigate(next, id = "") {
  if (!views.has(next)) return;
  view = next;
  if (next === "playlist") playlistId = id;
  groupKey = "";
  render();
  window.scrollTo(0, 0);
  if (next === "search") $("#query").focus();
  else content.focus({ preventScroll: true });
  if (next === "settings" && navigator.storage?.estimate) {
    navigator.storage.estimate().then(estimate => {
      storageEstimate = estimate;
      if (view === "settings") renderContent();
    }).catch(() => {});
  }
}

function seekBar() {
  const length = player?.duration() || 0;
  return '<label class="seek"><span data-position>' + time(player?.time() || 0) +
    '</span><input data-seek type="range" aria-label="' + h(t("seekPosition")) + '" min="0" max="' + (length || 1) +
    '" step="0.1" value="' + (player?.time() || 0) + '"' + (!length ? " disabled" : "") +
    '><span data-duration>' + time(length) + "</span></label>";
}

function playButton(classes = "") {
  return iconButton(player?.playing ? "pause" : "play", player?.playing ? t("pause") : t("play"),
    "play", player?.current() ? "" : "disabled", "play " + classes);
}

function transport() {
  const track = player?.current();
  const disabled = !track ? "disabled" : "";
  const nextDisabled = player && following(player.queue, false) >= 0 ? "" : "disabled";
  const shuffle = player?.queue.shuffle || false;
  const repeat = player?.queue.repeat || "off";
  const repeatLabel = { off: t("repeatOff"), all: t("repeatAll"), one: t("repeatOne") };
  return '<div class="transport">' +
    iconButton("shuffle", t("shuffle"), "shuffle", 'aria-pressed="' + shuffle + '"', shuffle ? "is-active" : "") +
    iconButton("prev", t("previous"), "prev", disabled) +
    playButton() +
    iconButton("next", t("next"), "next", nextDisabled) +
    iconButton(repeat === "one" ? "repeatOne" : "repeat", repeatLabel[repeat], "repeat",
      'aria-pressed="' + (repeat !== "off") + '"', repeat !== "off" ? "is-active" : "") + "</div>";
}

function upcoming() {
  return player ? player.queue.items.slice(player.queue.index + 1).filter(item => tracks.has(item.id)) : [];
}

function renderPlayer() {
  const current = player?.current();
  const title = h(current?.title || t("nothingPlaying"));
  const subtitle = current ? h(trackArtist(current)) : t("startListening");
  const nowButton = iconButton("expand", t("openNowPlaying"), "now");
  const queueButton = iconButton("list", t("queue"), "queue");
  const queued = upcoming();
  $("#playbar").innerHTML = '<div class="player-track"><button data-action="now" aria-label="' + h(t("openNowPlaying")) + '">' +
    cover(current) + '<span class="truncate"><strong>' + title + "</strong><p>" + subtitle + "</p></span></button>" + favoriteButton(current) +
    '</div><div class="player-controls">' + transport() + seekBar() +
    '</div><div class="player-end">' + queueButton + nowButton +
    '</div><span class="progress-meter mini-progress" data-progress aria-hidden="true"></span>';
  $("#side-player").innerHTML = '<section class="aside-card"><div class="aside-heading"><h2>' + t("nowPlaying") + "</h2>" +
    nowButton + "</div>" + cover(current, true) +
    '<div class="aside-meta"><div class="truncate"><strong>' + title +
    '</strong><p class="muted">' + subtitle + "</p></div>" + favoriteButton(current) +
    '</div><div class="aside-queue"><div class="section-title"><h3>' + t("upNext") + "</h3>" + queueButton +
    "</div>" + (queued.length ? queued.slice(0, 3).map(item => row(tracks.get(item.id), "queue-play", 'data-key="' + item.key + '"')).join("") :
      '<p class="muted">' + t("emptyQueue") + "</p>") + "</div></section>";
  content.querySelectorAll("[data-row-id]").forEach(element => {
    element.setAttribute("aria-current", String(element.dataset.rowId === current?.id));
  });
  const resume = content.querySelector("[data-resume]");
  if (resume) resume.innerHTML = resumeCard(current);
  if (openDialog === "now") writeNow();
  if (openDialog === "queue") writeQueue();
  updateTime();
}

function updateTime() {
  if (!player) return;
  const length = player.duration();
  const elapsed = player.time();
  const progress = length > 0 ? Math.min(100, Math.max(0, elapsed / length * 100)) + "%" : "0%";
  for (const input of document.querySelectorAll("[data-seek]")) {
    input.max = length || 1;
    input.disabled = !length;
    if (!input.matches(":active")) input.value = elapsed;
    input.style.setProperty("--progress", progress);
  }
  document.querySelectorAll("[data-progress]").forEach(node => { node.style.setProperty("--progress", progress); });
  document.querySelectorAll("[data-position]").forEach(node => { node.textContent = time(elapsed); });
  document.querySelectorAll("[data-duration]").forEach(node => { node.textContent = time(length); });
}


function option(name, label, action, hint = "", extra = "", danger = false) {
  return '<button class="option' + (danger ? " danger" : "") + '" data-action="' + action + '" ' +
    extra + '><span class="tile-icon">' + icon(name) + '</span><span><strong>' + h(label) +
    "</strong>" + (hint ? '<span class="muted small" style="display:block">' + h(hint) + "</span>" : "") + "</span></button>";
}

function putDialog(title, body, nowTrack) {
  const now = openDialog === "now";
  dialog.classList.toggle("is-now", now);
  const close = iconButton(now ? "down" : "close", t("close"), "close");
  const heading = '<h2 id="dialog-title">' + h(title) + "</h2>";
  const menu = nowTrack ? iconButton("more", t("optionsFor", { title: nowTrack.title }), "track-menu",
    'data-id="' + nowTrack.id + '"') : "<span></span>";
  dialog.innerHTML = '<header class="dialog-head">' + (now ? close + heading + menu : heading + close) +
    '</header><div class="dialog-body">' + body + '</div><div class="dialog-toasts toasts" role="status"></div>';
}

function modal(type, title, body) {
  openDialog = type;
  putDialog(title, body);
  if (!dialog.open) dialog.showModal();
}

function closeDialog() {
  openDialog = "";
  dialog.close();
}

function writeNow() {
  const track = player?.current();
  putDialog(t("nowPlaying"), cover(track, true) +
    '<div class="aside-meta now-meta"><div><h3>' + h(track?.title || t("nothingPlaying")) +
    '</h3><p class="muted">' + (track ? h(trackArtist(track)) : t("startListening")) + "</p></div>" +
    favoriteButton(track) + "</div>" + seekBar() + transport() +
    '<button class="now-queue" data-action="queue">' + icon("list") + t("queue") + "</button>", track);
}

function writeQueue() {
  const track = player?.current();
  const items = upcoming();
  const rows = items.map((item, index) => {
    const attrs = 'data-key="' + item.key + '"';
    return row(tracks.get(item.id), "queue-play", attrs,
      iconButton("up", t("moveUp"), "queue-up", attrs + (index === 0 ? " disabled" : "")) +
      iconButton("down", t("moveDown"), "queue-down", attrs + (index === items.length - 1 ? " disabled" : "")) +
      iconButton("close", t("removeFromQueue"), "queue-remove", attrs));
  }).join("");
  putDialog(t("queue"), (track ? "<h3>" + t("nowPlaying") + "</h3>" + row(track, "now") : "") +
    '<h3 style="margin-top:12px">' + t("upNext") + "</h3>" + (rows || '<p class="muted">' + t("noNext") + "</p>"));
}

function playerDialog(type) {
  openDialog = type;
  if (type === "queue") writeQueue();
  else writeNow();
  if (!dialog.open) dialog.showModal();
  updateTime();
}

function askName(list, nextTrackId = "") {
  modal("name", list ? t("renamePlaylist") : t("newPlaylist"),
    '<form id="playlist-name" data-list="' + (list?.id || "") + '" data-id="' + nextTrackId +
    '"><label class="form-row">' + t("playlistName") + '<input name="name" class="field" required maxlength="80" value="' +
    h(list?.name || "") + '"></label><div class="form-actions"><button type="submit" class="primary">' +
    (list ? t("save") : t("newPlaylist")) + "</button></div></form>");
  dialog.querySelector("input").focus();
}

function askRemoval(type, id, name) {
  const isTrack = type === "delete-track";
  const detail = t(isTrack ? "deleteTrackDetail" : "deletePlaylistDetail", { name: "<strong>" + h(name) + "</strong>" });
  modal("confirm", isTrack ? t("deleteTrackTitle") : t("deletePlaylistTitle"),
    '<p class="muted">' + detail +
    '</p><div class="form-actions"><button class="secondary" data-action="close">' + t("cancel") +
    '</button><button class="primary" data-action="' + type + '" data-id="' + id + '">' + t("delete") + "</button></div>");
}

function showTrackEditor(track) {
  if (!track) return;
  const input = (name, label) =>
    '<label class="form-row">' + h(t(label)) + '<input class="field" name="' + name +
    '" maxlength="' + trackInfoLimit + '"' + (name === "title" ? " required" : "") +
    ' value="' + h(track[name]) + '"></label>';
  modal("track-info", t("editTrackInfo"),
    '<form id="track-info-form" data-id="' + h(track.id) + '">' +
    input("title", "trackTitle") + input("artist", "artist") + input("album", "album") +
    '<p class="muted small">' + h(t("trackInfoLocal")) + "</p>" +
    (suggestTrackInfo(track) ? '<button type="button" class="secondary" data-action="suggest-track-info" data-id="' +
      h(track.id) + '">' + h(t("useFileName")) + "</button>" : "") +
    '<div class="form-actions"><button type="button" class="secondary" data-action="close">' + h(t("cancel")) +
    '</button><button type="submit" class="primary">' + h(t("save")) + "</button></div></form>");
  dialog.querySelector('input[name="title"]').focus();
}

function showTrackMenu(track) {
  if (!track) return;
  const attrs = 'data-id="' + track.id + '"';
  const liked = library.favorites.includes(track.id);
  modal("track-menu", track.title, option("next", t("playNext"), "add-next", "", attrs) +
    option("list", t("addQueue"), "add-end", "", attrs) +
    option("heart", t(liked ? "unfavorite" : "favorite"), "favorite", "", attrs) +
    option("playlist", t("addToPlaylist"), "add-to-list", "", attrs) +
    option("edit", t("editTrackInfo"), "edit-track-info", "", attrs) +
    option("trash", t("deleteTrack"), "ask-delete-track", "", attrs, true));
}

function showListPicker(track) {
  const listOptions = library.lists.map(list => option(list.ids.includes(track.id) ? "check" : "playlist",
    list.name, "put-in-list", list.ids.includes(track.id) ? t("alreadyInPlaylist") : countText(list.ids.length),
    'data-list="' + list.id + '" data-id="' + track.id + '"' + (list.ids.includes(track.id) ? " disabled" : ""))).join("");
  modal("add-to-list", t("addToPlaylist"), listOptions + option("plus", t("newPlaylist"), "new-with-track", "", 'data-id="' + track.id + '"'));
}

function showPlaylistPicker() {
  const list = library.lists.find(item => item.id === playlistId);
  if (!list) return;
  const items = sorted().map(track => {
    const added = list.ids.includes(track.id);
    return option(added ? "check" : "plus", track.title, "pick-for-list", trackArtist(track),
      'data-id="' + track.id + '" data-list="' + list.id + '"' + (added ? " disabled" : ""));
  }).join("");
  modal("playlist-pick", t("addSongsToPlaylist"), items || '<p class="muted">' + t("importFirst") + "</p>");
}

function pickFolderWorks() {
  const version = /(?:iPhone|CPU) OS (\d+)[_.](\d+)/.exec(navigator.userAgent);
  if (version && (Number(version[1]) < 18 || (Number(version[1]) === 18 && Number(version[2]) < 4))) return false;
  return "webkitdirectory" in folderInput;
}

function writeImport() {
  if (importSummary) {
    const { added, duplicate, skipped, failed, quota } = importSummary;
    const summary = "<p>" + [
      t("imported", { count: "<strong>" + countText(added.length) + "</strong>" }),
      duplicate ? t("duplicateSkipped", { count: duplicate }) : "",
      skipped ? t("unsupportedSkipped", { count: skipped }) : "",
      failed.length ? t("importFailed", { count: failed.length }) : ""
    ].filter(Boolean).join(" ") + "</p>";
    const errors = failed.length ? "<ul>" + failed.map(file => "<li>" + h(file.name) + ": " + h(t(file.reason)) + "</li>").join("") + "</ul>" : "";
    putDialog(t("importResults"), '<div class="import-progress">' + summary + errors +
      (quota ? '<p class="muted">' + t("freeSpace") + "</p>" : "") + '</div><div class="form-actions">' +
      '<button class="secondary" data-action="import-again">' + t("importMore") +
      '</button><button class="primary" data-action="import-library">' + t("openLibrary") + "</button></div>");
    return;
  }
  const supported = pickFolderWorks();
  putDialog(t("addMusic"), option("folder", t("chooseFolder"), "pick-folder",
    supported ? t("folderDetail") : t("folderRequires"),
    supported ? "" : "disabled") +
    option("file", t("chooseFiles"), "pick-files", t("filesDetail")) +
    '<p class="muted small" style="margin:9px 8px 0">' + t("offlineCopies") + "</p>");
}

function openImport() {
  if (importing) return showToast(t("alreadyImporting"));
  importSummary = null;
  openDialog = "import";
  writeImport();
  if (!dialog.open) dialog.showModal();
}

async function onImport(input) {
  const files = Array.from(input.files || []);
  input.value = "";
  if (!files.length || importing) return;
  importing = true;
  closeDialog();
  modal("importing", t("importing"), '<div class="import-progress"><p data-import-status></p>' +
    '<progress aria-label="' + h(t("importProgress")) + '" max="' + files.length + '" value="0"></progress></div>');
  try {
    // Request optional storage persistence while the user is actively adding music.
    navigator.storage?.persist?.().catch(() => {});
    importSummary = await importTracks(files, new Set(tracks.keys()), (done, total, name) => {
      if (openDialog !== "importing") return;
      dialog.querySelector("[data-import-status]").textContent = done + "/" + total + (name ? " · " + name : "");
      dialog.querySelector("progress").value = done;
    });
    for (const track of importSummary.added) addLocalTrack(track);
    render();
    if (!dialog.open || openDialog === "importing") {
      openDialog = "import";
      writeImport();
      if (!dialog.open) dialog.showModal();
    } else {
      showToast(t("imported", { count: countText(importSummary.added.length) }));
    }
  } catch (error) {
    handleFailure(error);
    if (openDialog === "importing") closeDialog();
  } finally {
    importing = false;
  }
}

function addLocalTrack(track) {
  if (track.cover) track.coverURL = URL.createObjectURL(track.cover);
  tracks.set(track.id, track);
}

async function changeLibrary(change, redraw = true) {
  await updateLibrary(change);
  library = await getLibrary();
  if (redraw) render();
}

function playlistChange(id, change) {
  return changeLibrary(data => {
    const list = data.lists.find(item => item.id === id);
    if (list) change(list);
  });
}

function restoreButton(button) {
  if (!dialog.open) return;
  const match = Array.from(dialog.querySelectorAll("button[data-action]")).find(candidate =>
    candidate.dataset.action === button.dataset.action &&
    candidate.dataset.id === button.dataset.id && candidate.dataset.key === button.dataset.key);
  if (match && !match.disabled) match.focus({ preventScroll: true });
  else dialog.querySelector('[data-action="close"]')?.focus({ preventScroll: true });
}

async function chooseAction(button) {
  const { action, id, key, list: listId } = button.dataset;
  const track = tracks.get(id);
  const list = library.lists.find(item => item.id === playlistId);
  switch (action) {
    case "close": closeDialog(); break;
    case "now": playerDialog("now"); break;
    case "queue": playerDialog("queue"); break;
    case "play": player.toggle(); break;
    case "prev": player.previous(); break;
    case "next": player.next(); break;
    case "shuffle":
      player.shuffle();
      showToast(player.queue.shuffle ? t("shuffleOn") : t("shuffleOff"));
      restoreButton(button);
      break;
    case "repeat":
      player.repeat();
      showToast({ off: t("repeatOffNotice"), all: t("repeatAllNotice"), one: t("repeatOneNotice") }[player.queue.repeat]);
      restoreButton(button);
      break;
    case "play-row": player.start(visibleIds, Number(button.dataset.index)); break;
    case "play-all": if (visibleIds.length) player.start(visibleIds, player.queue.shuffle ? Math.floor(Math.random() * visibleIds.length) : 0); break;
    case "queue-play": player.select(key); break;
    case "queue-up": player.order(key, -1); restoreButton(button); break;
    case "queue-down": player.order(key, 1); restoreButton(button); break;
    case "queue-remove": player.remove(key); restoreButton(button); break;
    case "track-menu": showTrackMenu(track); break;
    case "edit-track-info": showTrackEditor(track); break;
    case "suggest-track-info": {
      const suggestion = track && suggestTrackInfo(track);
      const form = dialog.querySelector("#track-info-form");
      if (!form || !suggestion) break;
      const title = form.elements.namedItem("title");
      const artist = form.elements.namedItem("artist");
      if (title.value === track.title) title.value = suggestion.title;
      if (!artist.value.trim()) artist.value = suggestion.artist;
      artist.focus();
      break;
    }
    case "add-next":
    case "add-end":
      if (track) {
        closeDialog();
        player.add(id, action === "add-next");
        showToast(action === "add-next" ? t("addedNext") : t("addedToQueue"));
      }
      break;
    case "favorite":
      if (track) {
        const fromTrackMenu = openDialog === "track-menu";
        await changeLibrary(data => {
          const old = data.favorites.indexOf(id);
          if (old < 0) data.favorites.unshift(id);
          else data.favorites.splice(old, 1);
        });
        if (fromTrackMenu && dialog.open && openDialog === "track-menu") showTrackMenu(track);
        restoreButton(button);
      }
      break;
    case "add-to-list": if (track) showListPicker(track); break;
    case "new-with-track": askName(null, id); break;
    case "put-in-list":
    case "pick-for-list":
      if (track) {
        await playlistChange(listId, item => { if (!item.ids.includes(id)) item.ids.push(id); });
        if (action === "put-in-list") closeDialog();
        else showPlaylistPicker();
        showToast(t("addedToPlaylist"));
      }
      break;
    case "playlist-menu":
      if (list) modal("playlist-menu", list.name, option("edit", t("renamePlaylist"), "rename-list") +
        option("trash", t("deletePlaylist"), "ask-delete-list", "", "", true));
      break;
    case "playlist-pick": showPlaylistPicker(); break;
    case "rename-list": if (list) askName(list); break;
    case "ask-delete-list": if (list) askRemoval("delete-list", list.id, list.name); break;
    case "delete-list":
      await changeLibrary(data => { data.lists = data.lists.filter(item => item.id !== id); }, false);
      closeDialog();
      navigate("playlists");
      break;
    case "list-up":
    case "list-down":
    case "list-remove":
      await playlistChange(playlistId, item => {
        const index = item.ids.indexOf(id);
        if (index < 0) return;
        if (action === "list-remove") {
          item.ids.splice(index, 1);
          return;
        }
        const other = index + (action === "list-up" ? -1 : 1);
        if (other >= 0 && other < item.ids.length) [item.ids[index], item.ids[other]] = [item.ids[other], item.ids[index]];
      });
      break;
    case "ask-delete-track": if (track) askRemoval("delete-track", id, track.title); break;
    case "delete-track":
      if (track) {
        await deleteTrack(id);
        tracks.delete(id);
        if (track.coverURL) URL.revokeObjectURL(track.coverURL);
        library = await getLibrary();
        closeDialog();
        player.forget(id);
        render();
        showToast(t("deletedTrack"));
      }
      break;
    case "ungroup": groupKey = ""; renderContent(); break;
    case "pick-folder": folderInput.click(); break;
    case "pick-files": fileInput.click(); break;
    case "import-again": openImport(); break;
    case "import-library": closeDialog(); tab = "songs"; navigate("library"); break;
    case "install":
      if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = null;
        await prompt.prompt();
      } else {
        modal("install", t("installApp"),
          "<p><strong>iPhone</strong> " + t("installIOS") + "</p>" +
          '<p style="margin-top:10px"><strong>Android</strong> ' + t("installAndroid") + "</p>");
      }
      break;
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (event.target === dialog) closeDialog();
  if (!button || button.disabled || !player) return;
  if (button.dataset.view) navigate(button.dataset.view, button.dataset.list);
  if (button.hasAttribute("data-import")) openImport();
  if (button.hasAttribute("data-new-list")) askName();
  if (button.dataset.action) chooseAction(button).catch(handleFailure);
  if (button.dataset.tab) {
    tab = button.dataset.tab;
    groupKey = "";
    renderContent();
  }
  if (button.dataset.group) {
    groupKey = button.dataset.group;
    renderContent();
    window.scrollTo(0, 0);
  }
  if (button.dataset.themeChoice) {
    saveSetting("theme", button.dataset.themeChoice);
    styleTheme();
    renderContent();
    content.querySelector('[data-theme-choice="' + button.dataset.themeChoice + '"]')?.focus({ preventScroll: true });
  }
  const language = button.dataset.languageChoice;
  if (Object.hasOwn(languages, language) && language !== getLanguage()) {
    saveSetting("language", language);
    applyLanguage(language);
    $("#toasts").replaceChildren();
    render();
    content.querySelector('[data-language-choice="' + language + '"]')?.focus({ preventScroll: true });
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "query") {
    query = event.target.value;
    $("#search-results").innerHTML = searchResults();
  }
  if (event.target.matches("[data-seek]")) player?.seek(event.target.valueAsNumber);
});
document.addEventListener("change", event => {
  if (event.target.id === "sort") {
    sort = event.target.value;
    saveSetting("sort", sort);
    renderContent();
  }
});
document.addEventListener("submit", async event => {
  if (event.target.id === "track-info-form") {
    event.preventDefault();
    const form = event.target;
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    const info = normalizeTrackInfo(Object.fromEntries(new FormData(form)));
    if (!info) return showToast(t("invalidTrackInfo"));
    const track = tracks.get(form.dataset.id);
    if (!track) return showToast(t("saveError"));
    submit.disabled = true;
    try {
      const saved = await updateTrackInfo(track.id, info);
      tracks.set(track.id, { ...saved, coverURL: track.coverURL });
      if (player.current()?.id === track.id) player.refreshMetadata();
      if (groupKey && !groups(sorted()).some(group => group.key === groupKey)) groupKey = "";
      if (form.isConnected) closeDialog();
      render();
      showToast(t("trackInfoSaved"));
    } catch (error) {
      handleFailure(error);
    } finally {
      submit.disabled = false;
    }
    return;
  }
  if (event.target.id !== "playlist-name") return;
  event.preventDefault();
  const name = new FormData(event.target).get("name").trim();
  if (!name) return showToast(t("playlistNameRequired"));
  const { list, id } = event.target.dataset;
  try {
    const listId = list || crypto.randomUUID();
    await changeLibrary(data => {
      const existing = data.lists.find(item => item.id === listId);
      if (existing) existing.name = name;
      else data.lists.push({ id: listId, name, ids: tracks.has(id) ? [id] : [] });
    }, false);
    closeDialog();
    navigate("playlist", listId);
  } catch (error) { handleFailure(error); }
});
dialog.addEventListener("close", () => { if (!dialog.open) openDialog = ""; });
fileInput.addEventListener("change", () => onImport(fileInput));
folderInput.addEventListener("change", () => onImport(folderInput));
systemTheme.addEventListener("change", styleTheme);
window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); installPrompt = event; });

async function init() {
  applyLanguage(readSetting("language"));
  styleTheme();
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register("./sw.js", { type: "module", updateViaCache: "none" }).catch(error => {
      console.error(error);
      showToast(t("offlineError"));
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) showToast(t("updateAvailable"));
    });
  }
  try {
    const [savedTracks, savedLibrary] = await Promise.all([listTracks(), getLibrary()]);
    for (const track of savedTracks) addLocalTrack(track);
    library = savedLibrary;
  } catch (error) {
    console.error(error);
    hasStorageError = true;
  }
  player = setupPlayer({ audio: $("#audio"), tracks, onChange: renderPlayer, onTime: updateTime, onError: key => showToast(t(key)),
    onListen: id => changeLibrary(data => {
      if (!tracks.has(id)) return;
      data.recent = [id, ...data.recent.filter(trackId => trackId !== id)].slice(0, 100);
    }, false).then(() => {
      if (view === "home" || view === "recent") renderContent();
    }).catch(handleFailure) });
  render();
  player.init();
}

document.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });
init().catch(handleFailure);
