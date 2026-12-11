import { deleteTrack, getLibrary, listTracks, updateLibrary } from "./db.js";
import { icon } from "./icons.js";
import { importTracks } from "./import.js";
import { readSetting, saveSetting, setupPlayer } from "./player.js";
import { following } from "./queue.js";

const $ = selector => document.querySelector(selector);
const content = $("#content");
const dialog = $("#dialog");
const fileInput = $("#file-input");
const folderInput = $("#folder-input");
const systemTheme = matchMedia("(prefers-color-scheme: light)");
const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });
const tracks = new Map();
const titleOf = {
  home: "Trang chủ", library: "Thư viện", search: "Tìm kiếm", favorites: "Yêu thích",
  recent: "Nghe gần đây", playlists: "Playlist", settings: "Cài đặt", playlist: "Playlist"
};
const sortLabels = { title: "Tên bài hát", newest: "Mới thêm", artist: "Nghệ sĩ", album: "Album" };
const tabs = { songs: "Bài hát", artists: "Nghệ sĩ", albums: "Album" };
const genres = { songs: "music", artists: "music", albums: "disc" };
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
  return new Intl.NumberFormat("vi", { maximumFractionDigits: 1 }).format(size / 1048576) + " MB";
}

function styleTheme() {
  let theme = readSetting("theme");
  if (!["light", "dark", "system"].includes(theme)) theme = "dark";
  document.documentElement.dataset.theme = theme;
  const light = theme === "light" || (theme === "system" && systemTheme.matches);
  $('meta[name="theme-color"]').content = light ? "#eef2e8" : "#11281e";
}

function iconButton(name, label, action, extra = "", classes = "") {
  return '<button class="icon-btn ' + classes + '" type="button" aria-label="' + h(label) + '" title="' + h(label) +
    '" data-action="' + action + '" ' + extra + '>' + icon(name) + '</button>';
}

function primary(label = "Thêm nhạc", attr = "data-import", name = "plus") {
  return '<button class="primary" ' + attr + '>' + icon(name) + " " + label + "</button>";
}

function link(label, attr, name = "arrow") {
  return '<button class="text-btn" ' + attr + '>' + label + icon(name) + "</button>";
}

function showToast(message) {
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = message;
  $("#toasts").append(item);
  setTimeout(() => item.remove(), 4200);
}

function handleFailure(error) {
  console.error(error);
  showToast("Không thể lưu thay đổi. Vui lòng thử lại.");
}

function countText(count) { return count + " bài"; }

function cover(track, large = false, symbol = "music") {
  const body = track?.coverURL ? '<img src="' + h(track.coverURL) + '" alt="">' : (large && !track ? "" : icon(symbol));
  return '<span class="cover' + (large ? " aside-cover" : "") + (!track ? " empty" : "") + '">' + body + "</span>";
}

function trackArtist(track) { return track.artist || "Nghệ sĩ không rõ"; }

function trackInfo(track) {
  return h(trackArtist(track) + (track.album ? " · " + track.album : ""));
}

function favoriteButton(track) {
  if (!track) return "";
  const liked = library.favorites.includes(track.id);
  return iconButton("heart", liked ? "Bỏ yêu thích" : "Thêm vào yêu thích", "favorite",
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
    '<small class="duration">' + time(track.duration) + "</small>" + favoriteButton(track) +
    iconButton("more", "Tuỳ chọn cho " + track.title, "track-menu", 'data-id="' + track.id + '"'))).join("") ||
    empty(options.title || "Chưa có bài hát", options.detail || "", options.action || "");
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
    const artist = track.albumArtist || track.artist || "Nghệ sĩ không rõ";
    const label = tab === "albums" ? track.album || "Album không rõ" : trackArtist(track);
    const info = tab === "albums" && track.album ? artist : "";
    const key = JSON.stringify([label, info]);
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

function home() {
  const shortcut = (key, symbol, label, count, type = "") => '<button class="shortcut" data-view="' + key +
    '"><span class="tile-icon ' + type + '">' + icon(symbol) + '</span><span class="truncate"><strong>' + label +
    '</strong><span class="small muted">' + countText(count) + "</span></span></button>";
  const recent = itemsFor(library.recent);
  return '<section class="hero"><div class="hero-content"><h1>Nhạc của bạn</h1><p>Nghe bộ sưu tập của bạn mọi lúc, kể cả khi offline.</p>' +
    primary("Thêm nhạc", "data-import") + '</div></section><section class="section"><div class="section-title"><h2>Lối tắt</h2></div><div class="shortcuts">' +
    shortcut("library", "library", "Thư viện", tracks.size) +
    shortcut("favorites", "heart", "Yêu thích", library.favorites.length, "liked") +
    shortcut("recent", "clock", "Nghe gần đây", recent.length, "history") +
    '</div></section><section class="section"><div class="section-title"><h2>Nghe gần đây</h2>' +
    (recent.length > 4 ? link("Xem tất cả", 'data-view="recent"') : "") + "</div>" +
    regularRows(recent.slice(0, 4), { title: "Chưa nghe bài nào", detail: "Các bài bạn đã nghe sẽ xuất hiện ở đây." }) + "</section>";
}

function libraryPage() {
  const items = sorted();
  const groupList = tab === "songs" ? [] : groups(items);
  const activeGroup = groupList.find(group => group.key === groupKey);
  if (activeGroup) {
    const order = tab === "albums"
      ? [...activeGroup.items].sort((a, b) => a.disc - b.disc || a.number - b.number || collator.compare(a.title, b.title))
      : activeGroup.items;
    return link("Về thư viện", 'data-action="ungroup"', "left") + pageTitle(activeGroup.label,
      primary("Phát tất cả", 'data-action="play-all"', "play"), activeGroup.info || countText(order.length)) + regularRows(order);
  }
  const libraryTabs = Object.entries(tabs).map(([key, label]) => tabButton(label, 'data-tab="' + key + '"', key === tab)).join("");
  const options = Object.entries(sortLabels).map(([key, label]) => '<option value="' + key + '"' + (key === sort ? " selected" : "") + ">" + label + "</option>").join("");
  let results;
  if (tab === "songs") results = regularRows(items, { detail: "Chọn file nhạc hoặc thư mục từ điện thoại." });
  else if (groupList.length) results = '<div class="grid">' + groupList.map(group => gridCard(group.label,
    [group.info, countText(group.items.length)].filter(Boolean).join(" · "),
    cover(group.items.find(track => track.coverURL), false, genres[tab]), 'data-group="' + h(group.key) + '"')).join("") + "</div>";
  else results = empty("Thư viện còn trống", "Hãy thêm nhạc để duyệt " + (tab === "artists" ? "theo nghệ sĩ." : "theo album."));
  const actions = '<div class="top-actions">' + (tab === "songs" && items.length ? primary("Phát tất cả", 'data-action="play-all"', "play") : "") +
    primary() + "</div>";
  return pageTitle("Thư viện", actions, countText(items.length)) + '<div class="toolbar"><div class="tabs">' + libraryTabs +
    '</div><select id="sort" aria-label="Sắp xếp">' + options + "</select></div>" + results;
}

function searchResults() {
  const terms = flat(query).trim().split(/\s+/).filter(Boolean);
  const items = terms.length ? sorted().filter(track => {
    const haystack = flat([track.title, track.artist, track.album, track.albumArtist, track.fileName].join(" "));
    return terms.every(term => haystack.includes(term));
  }) : [];
  if (!terms.length) {
    visibleIds = [];
    return empty("Tìm trong thư viện", "Tìm theo tên bài, nghệ sĩ hoặc album.", "", "search");
  }
  return regularRows(items, { title: "Không tìm thấy bài hát", detail: "Thử một tên bài, nghệ sĩ hoặc album khác." });
}

function playlistPage(list) {
  if (!list) return empty("Playlist không còn trong thư viện.");
  const items = itemsFor(list.ids);
  const trackRows = items.map((track, index) => row(track, "play-row", 'data-index="' + index + '"',
    iconButton("up", "Đưa bài lên", "list-up", 'data-id="' + track.id + '"' + (index === 0 ? " disabled" : "")) +
    iconButton("down", "Đưa bài xuống", "list-down", 'data-id="' + track.id + '"' + (index === items.length - 1 ? " disabled" : "")) +
    iconButton("close", "Gỡ khỏi playlist", "list-remove", 'data-id="' + track.id + '"'))).join("");
  visibleIds = items.map(track => track.id);
  return link("Tất cả playlist", 'data-view="playlists"', "left") +
    pageTitle(list.name, iconButton("more", "Tuỳ chọn playlist", "playlist-menu"), countText(items.length)) +
    '<div class="toolbar"><div class="tabs">' + primary("Thêm bài", 'data-action="playlist-pick"') +
    (items.length ? '<button class="secondary" data-action="play-all">' + icon("play") + "Phát tất cả</button>" : "") +
    "</div></div>" + (trackRows || empty("Chưa có bài trong playlist", "Chọn Thêm bài để lấy nhạc từ thư viện."));
}

function playlistsPage() {
  const cards = library.lists.map(list => gridCard(list.name, countText(list.ids.length),
    cover(itemsFor(list.ids).find(track => track.coverURL), false, "playlist"),
    'data-view="playlist" data-list="' + list.id + '"')).join("");
  return pageTitle("Playlist", primary("Tạo playlist", "data-new-list")) +
    (cards ? '<div class="grid">' + cards + "</div>" : empty("Chưa có playlist", "Tạo một playlist để sắp xếp nhạc theo ý bạn."));
}

function settingsPage() {
  const theme = document.documentElement.dataset.theme;
  const size = [...tracks.values()].reduce((total, track) => total + track.size + (track.cover?.size || 0), 0);
  const remaining = storageEstimate?.quota - storageEstimate?.usage;
  return pageTitle("Cài đặt") +
    '<section class="setting-section"><h2>Giao diện</h2><div class="tabs">' +
    [["light", "Sáng"], ["dark", "Tối"], ["system", "Theo hệ thống"]].map(([id, label]) =>
      tabButton(label, 'data-theme-choice="' + id + '"', id === theme)).join("") +
    '</div></section><section class="setting-section"><h2>Dung lượng nhạc</h2><p>' + countText(tracks.size) +
    ' đã lưu · ' + bytes(size) + '</p>' +
    (Number.isFinite(remaining) ? '<p class="muted small">Dung lượng khả dụng ước tính: ' + bytes(Math.max(0, remaining)) + "</p>" : "") +
    '<button class="secondary" data-view="library">' + icon("library") + "Quản lý thư viện</button></section>" +
    '<section class="setting-section"><h2>Cài ntplayer</h2><p class="muted">Mở app trực tiếp từ màn hình chính của điện thoại.</p>' +
    '<button class="secondary" data-action="install">' + icon("install") + "Cách cài đặt</button></section>";
}

function renderContent() {
  visibleIds = [];
  let page;
  const savedItems = view === "favorites" ? itemsFor(library.favorites) : itemsFor(library.recent);
  switch (view) {
    case "library": page = libraryPage(); break;
    case "search":
      page = pageTitle("Tìm kiếm") + '<label class="search-box">' + icon("search") +
        '<input type="search" id="query" aria-label="Tìm trong thư viện" placeholder="Tên bài, nghệ sĩ hoặc album" value="' + h(query) +
        '"></label><div id="search-results">' + searchResults() + "</div>";
      break;
    case "favorites":
    case "recent":
      page = pageTitle(titleOf[view], savedItems.length ? primary("Phát tất cả", 'data-action="play-all"', "play") : "") +
        regularRows(savedItems, { title: view === "favorites" ? "Chưa có bài yêu thích" : "Chưa nghe bài nào",
          detail: view === "favorites" ? "Bấm tim cạnh bài hát để lưu vào đây." : "Các bài bạn đã nghe sẽ xuất hiện ở đây." });
      break;
    case "playlist": page = playlistPage(library.lists.find(list => list.id === playlistId)); break;
    case "playlists": page = playlistsPage(); break;
    case "settings": page = settingsPage(); break;
    default: page = home();
  }
  if (hasStorageError) page = empty("Không thể mở bộ nhớ nhạc", "Kiểm tra quyền lưu trữ của trình duyệt rồi tải lại app.") + page;
  content.innerHTML = page;
}

function navItem(key, symbol) {
  const current = key === view || (key === "playlists" && view === "playlist");
  return '<button class="nav-btn" data-view="' + key + '"' + (current ? ' aria-current="page"' : "") + ">" + icon(symbol) + titleOf[key] + "</button>";
}

function renderNav() {
  $("#desktop-nav").innerHTML = desktopNav.map(([key, symbol]) => navItem(key, symbol)).join("");
  $("#mobile-nav").innerHTML = mobileNav.map(([key, symbol]) => navItem(key, symbol)).join("");
  $("#sidebar-lists").innerHTML = library.lists.map(list => '<button class="nav-btn truncate" data-view="playlist" data-list="' +
    list.id + '"' + (view === "playlist" && list.id === playlistId ? ' aria-current="page"' : "") + ">" +
    icon("playlist") + "<span>" + h(list.name) + "</span></button>").join("") || '<p class="small muted" style="padding-left:11px">Chưa có playlist</p>';
  $("#breadcrumb").textContent = view === "playlist" ? library.lists.find(list => list.id === playlistId)?.name || titleOf[view] : titleOf[view];
  $(".settings-nav").toggleAttribute("aria-current", view === "settings");
  if (view === "settings") $(".settings-nav").setAttribute("aria-current", "page");
}

function render() {
  renderNav();
  renderContent();
  renderPlayer();
}

function navigate(next, id = "") {
  if (!titleOf[next]) return;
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
    '</span><input data-seek type="range" aria-label="Vị trí phát" min="0" max="' + (length || 1) +
    '" step="0.1" value="' + (player?.time() || 0) + '"' + (!length ? " disabled" : "") +
    '><span data-duration>' + time(length) + "</span></label>";
}

function transport() {
  const track = player?.current();
  const disabled = !track ? "disabled" : "";
  const nextDisabled = player && following(player.queue, false) >= 0 ? "" : "disabled";
  const shuffle = player?.queue.shuffle || false;
  const repeat = player?.queue.repeat || "off";
  const repeatLabel = { off: "Lặp lại: Tắt", all: "Lặp lại: Cả danh sách", one: "Lặp lại: Một bài" };
  return '<div class="transport">' +
    iconButton("shuffle", "Ngẫu nhiên", "shuffle", 'aria-pressed="' + shuffle + '"', shuffle ? "is-active" : "") +
    iconButton("prev", "Bài trước", "prev", disabled) +
    iconButton(player?.playing ? "pause" : "play", player?.playing ? "Tạm dừng" : "Phát", "play", disabled, "play") +
    iconButton("next", "Bài sau", "next", nextDisabled) +
    iconButton(repeat === "one" ? "repeatOne" : "repeat", repeatLabel[repeat], "repeat",
      'aria-pressed="' + (repeat !== "off") + '"', repeat !== "off" ? "is-active" : "") + "</div>";
}

function upcoming() {
  return player ? player.queue.items.slice(player.queue.index + 1).filter(item => tracks.has(item.id)) : [];
}

function renderPlayer() {
  const current = player?.current();
  const title = h(current?.title || "Chưa phát nhạc");
  const subtitle = current ? trackInfo(current) : "Chọn một bài để bắt đầu.";
  const nowButton = iconButton("expand", "Mở màn hình Đang phát", "now");
  const queueButton = iconButton("list", "Hàng đợi", "queue");
  const queued = upcoming();
  $("#playbar").innerHTML = '<div class="player-track"><button data-action="now" aria-label="Mở màn hình Đang phát">' +
    cover(current) + '<span class="truncate"><strong>' + title + "</strong><p>" + subtitle + "</p></span></button>" + favoriteButton(current) +
    '</div><div class="player-controls">' + transport() + seekBar() +
    '</div><div class="player-end">' + queueButton + nowButton + "</div>";
  $("#side-player").innerHTML = '<section class="aside-card"><div class="aside-heading"><h2>Đang phát</h2>' +
    nowButton + "</div>" + cover(current, true) +
    '<div class="aside-meta"><div class="truncate"><strong>' + title +
    '</strong><p class="muted">' + subtitle + "</p></div>" + favoriteButton(current) +
    '</div><div class="aside-queue"><div class="section-title"><h3>Tiếp theo</h3>' + queueButton +
    "</div>" + (queued.length ? queued.slice(0, 3).map(item => row(tracks.get(item.id), "queue-play", 'data-key="' + item.key + '"')).join("") :
      '<p class="muted">Hàng đợi đang trống.</p>') + "</div></section>";
  content.querySelectorAll("[data-row-id]").forEach(element => {
    element.setAttribute("aria-current", String(element.dataset.rowId === current?.id));
  });
  if (openDialog === "now") writeNow();
  if (openDialog === "queue") writeQueue();
}

function updateTime() {
  if (!player) return;
  const length = player.duration();
  const elapsed = player.time();
  for (const input of document.querySelectorAll("[data-seek]")) {
    input.max = length || 1;
    input.disabled = !length;
    if (!input.matches(":active")) input.value = elapsed;
  }
  document.querySelectorAll("[data-position]").forEach(node => { node.textContent = time(elapsed); });
  document.querySelectorAll("[data-duration]").forEach(node => { node.textContent = time(length); });
}


function option(name, label, action, hint = "", extra = "", danger = false) {
  return '<button class="option' + (danger ? " danger" : "") + '" data-action="' + action + '" ' +
    extra + '><span class="tile-icon">' + icon(name) + '</span><span><strong>' + h(label) +
    "</strong>" + (hint ? '<span class="muted small" style="display:block">' + h(hint) + "</span>" : "") + "</span></button>";
}

function putDialog(title, body, classes = "") {
  dialog.innerHTML = '<header class="dialog-head"><h2 id="dialog-title">' + h(title) + "</h2>" +
    iconButton("close", "Đóng", "close") + '</header><div class="dialog-body ' + classes + '">' + body + "</div>";
}

function modal(type, title, body, classes) {
  openDialog = type;
  putDialog(title, body, classes);
  if (!dialog.open) dialog.showModal();
}

function closeDialog() {
  openDialog = "";
  dialog.close();
}

function writeNow() {
  const track = player?.current();
  putDialog("Đang phát", cover(track, true) +
    '<div class="aside-meta now-meta"><div><h3>' + h(track?.title || "Chưa phát nhạc") +
    '</h3><p class="muted">' + (track ? trackInfo(track) : "Chọn một bài để bắt đầu.") + "</p></div>" +
    favoriteButton(track) + "</div>" + seekBar() + transport() +
    '<div class="form-actions"><button class="secondary" data-action="queue">' + icon("list") + "Hàng đợi</button></div>", "now-dialog");
}

function writeQueue() {
  const track = player?.current();
  const items = upcoming();
  const rows = items.map((item, index) => {
    const attrs = 'data-key="' + item.key + '"';
    return row(tracks.get(item.id), "queue-play", attrs,
      iconButton("up", "Đưa bài lên", "queue-up", attrs + (index === 0 ? " disabled" : "")) +
      iconButton("down", "Đưa bài xuống", "queue-down", attrs + (index === items.length - 1 ? " disabled" : "")) +
      iconButton("close", "Gỡ khỏi hàng đợi", "queue-remove", attrs));
  }).join("");
  putDialog("Hàng đợi", (track ? '<h3>Đang phát</h3>' + row(track, "now") : "") +
    '<h3 style="margin-top:12px">Tiếp theo</h3>' + (rows || '<p class="muted">Chưa có bài tiếp theo.</p>'));
}

function playerDialog(type) {
  openDialog = type;
  if (type === "queue") writeQueue();
  else writeNow();
  if (!dialog.open) dialog.showModal();
}

function askName(list, nextTrackId = "") {
  modal("name", list ? "Đổi tên playlist" : "Tạo playlist",
    '<form id="playlist-name" data-list="' + (list?.id || "") + '" data-id="' + nextTrackId +
    '"><label class="form-row">Tên playlist<input name="name" class="field" required maxlength="80" value="' +
    h(list?.name || "") + '"></label><div class="form-actions"><button type="submit" class="primary">' +
    (list ? "Lưu" : "Tạo playlist") + "</button></div></form>");
  dialog.querySelector("input").focus();
}

function askRemoval(type, id, name) {
  const isTrack = type === "delete-track";
  modal("confirm", isTrack ? "Xoá khỏi thư viện?" : "Xoá playlist?",
    '<p class="muted">' + (isTrack ? 'Bản offline của ' : 'Playlist ') + "<strong>" + h(name) + "</strong> sẽ bị xoá." +
    (isTrack ? " File gốc vẫn ở ứng dụng Tệp." : "") +
    '</p><div class="form-actions"><button class="secondary" data-action="close">Huỷ</button><button class="primary" data-action="' +
    type + '" data-id="' + id + '">Xoá</button></div>');
}

function showTrackMenu(track) {
  if (!track) return;
  const attrs = 'data-id="' + track.id + '"';
  modal("track-menu", track.title, option("next", "Phát tiếp", "add-next", "", attrs) +
    option("list", "Thêm vào cuối hàng đợi", "add-end", "", attrs) +
    option("playlist", "Thêm vào playlist", "add-to-list", "", attrs) +
    option("trash", "Xoá khỏi thư viện", "ask-delete-track", "", attrs, true));
}

function showListPicker(track) {
  const listOptions = library.lists.map(list => option(list.ids.includes(track.id) ? "check" : "playlist",
    list.name, "put-in-list", list.ids.includes(track.id) ? "Đã có bài này" : countText(list.ids.length),
    'data-list="' + list.id + '" data-id="' + track.id + '"' + (list.ids.includes(track.id) ? " disabled" : ""))).join("");
  modal("add-to-list", "Thêm vào playlist", listOptions + option("plus", "Tạo playlist", "new-with-track", "", 'data-id="' + track.id + '"'));
}

function showPlaylistPicker() {
  const list = library.lists.find(item => item.id === playlistId);
  if (!list) return;
  const items = sorted().map(track => {
    const added = list.ids.includes(track.id);
    return option(added ? "check" : "plus", track.title, "pick-for-list", trackArtist(track),
      'data-id="' + track.id + '" data-list="' + list.id + '"' + (added ? " disabled" : ""));
  }).join("");
  modal("playlist-pick", "Thêm bài vào playlist", items || '<p class="muted">Thêm nhạc vào thư viện trước.</p>');
}

function pickFolderWorks() {
  const version = /(?:iPhone|CPU) OS (\d+)[_.](\d+)/.exec(navigator.userAgent);
  if (version && (Number(version[1]) < 18 || (Number(version[1]) === 18 && Number(version[2]) < 4))) return false;
  return "webkitdirectory" in folderInput;
}

function writeImport() {
  if (importSummary) {
    const { added, duplicate, skipped, failed, quota } = importSummary;
    const summary = "<p>Đã nhập <strong>" + countText(added.length) + "</strong>. " +
      (duplicate ? "Bỏ qua " + duplicate + " file trùng. " : "") +
      (skipped ? "Bỏ qua " + skipped + " mục ngoài định dạng nhạc. " : "") +
      (failed.length ? failed.length + " file chưa nhập được." : "") + "</p>";
    const errors = failed.length ? "<ul>" + failed.map(file => "<li>" + h(file.name) + ": " + h(file.message) + "</li>").join("") + "</ul>" : "";
    putDialog("Kết quả nhập nhạc", '<div class="import-progress">' + summary + errors +
      (quota ? '<p class="muted">Hãy giải phóng dung lượng trước khi nhập thêm.</p>' : "") + '</div><div class="form-actions">' +
      '<button class="secondary" data-action="import-again">Nhập thêm</button><button class="primary" data-action="import-library">Mở thư viện</button></div>');
    return;
  }
  const supported = pickFolderWorks();
  putDialog("Thêm nhạc", option("folder", "Chọn thư mục", "pick-folder",
    supported ? "Nhập các bài trong thư mục và thư mục con." : "Chọn thư mục trên iPhone cần iOS 18.4 trở lên.",
    supported ? "" : "disabled") +
    option("file", "Chọn nhiều file", "pick-files", "Chọn một hoặc nhiều file từ ứng dụng Tệp.") +
    '<p class="muted small" style="margin:9px 8px 0">App lưu bản nhạc trên thiết bị để nghe offline.</p>');
}

function openImport() {
  if (importing) return showToast("ntplayer đang nhập nhạc.");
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
  modal("importing", "Đang nhập nhạc", '<div class="import-progress"><p data-import-status></p>' +
    '<progress aria-label="Tiến độ nhập" max="' + files.length + '" value="0"></progress></div>');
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
      showToast("Đã nhập " + countText(importSummary.added.length) + ".");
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
      showToast(player.queue.shuffle ? "Đã bật phát ngẫu nhiên." : "Đã tắt phát ngẫu nhiên.");
      restoreButton(button);
      break;
    case "repeat":
      player.repeat();
      showToast({ off: "Đã tắt lặp lại.", all: "Lặp cả danh sách.", one: "Lặp một bài." }[player.queue.repeat]);
      restoreButton(button);
      break;
    case "play-row": player.start(visibleIds, Number(button.dataset.index)); break;
    case "play-all": if (visibleIds.length) player.start(visibleIds, player.queue.shuffle ? Math.floor(Math.random() * visibleIds.length) : 0); break;
    case "queue-play": player.select(key); break;
    case "queue-up": player.order(key, -1); restoreButton(button); break;
    case "queue-down": player.order(key, 1); restoreButton(button); break;
    case "queue-remove": player.remove(key); restoreButton(button); break;
    case "track-menu": showTrackMenu(track); break;
    case "add-next":
    case "add-end":
      if (track) {
        closeDialog();
        player.add(id, action === "add-next");
        showToast(action === "add-next" ? "Đã thêm để phát tiếp." : "Đã thêm vào hàng đợi.");
      }
      break;
    case "favorite":
      if (track) {
        await changeLibrary(data => {
          const old = data.favorites.indexOf(id);
          if (old < 0) data.favorites.unshift(id);
          else data.favorites.splice(old, 1);
        });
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
        showToast("Đã thêm vào playlist.");
      }
      break;
    case "playlist-menu":
      if (list) modal("playlist-menu", list.name, option("edit", "Đổi tên", "rename-list") +
        option("trash", "Xoá playlist", "ask-delete-list", "", "", true));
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
        showToast("Đã xoá bản nhạc khỏi thư viện.");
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
        modal("install", "Cài ntplayer",
          '<p><strong>iPhone</strong> Mở ntplayer bằng Safari, bấm Chia sẻ rồi chọn Thêm vào MH chính.</p>' +
          '<p style="margin-top:10px"><strong>Android</strong> Mở menu của Chrome rồi chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.</p>');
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
  if (event.target.id !== "playlist-name") return;
  event.preventDefault();
  const name = new FormData(event.target).get("name").trim();
  if (!name) return showToast("Hãy nhập tên playlist.");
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
  styleTheme();
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register("./sw.js", { type: "module", updateViaCache: "none" }).catch(error => {
      console.error(error);
      showToast("Chưa bật được chế độ mở app offline. Nhạc vẫn có thể phát trong phiên này.");
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) showToast("Đã có phiên bản mới. Mở lại app để cập nhật.");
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
  player = setupPlayer({ audio: $("#audio"), tracks, onChange: renderPlayer, onTime: updateTime, onError: showToast,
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
