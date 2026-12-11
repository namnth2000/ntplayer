import { getMedia } from "./db.js";
import { addToQueue, following, moveItem, removeFromQueue, restoreQueue, startQueue, toggleShuffle } from "./queue.js";

export function readSetting(name) {
  try { return localStorage.getItem("ntplayer:" + name); } catch { return null; }
}

export function saveSetting(name, value) {
  try { localStorage.setItem("ntplayer:" + name, value); } catch {}
}

export function setupPlayer({ audio, tracks, onChange, onTime, onListen, onError }) {
  let saved;
  try { saved = JSON.parse(readSetting("player")); } catch {}
  const queue = restoreQueue(saved, id => tracks.has(id));
  let loadedId = "";
  let fallbackURL = "";
  let sourceGeneration = 0;
  let pendingTime = 0;
  let lastSave = 0;
  let activeKey = "";
  let failed = false;
  const session = navigator.mediaSession;
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}

  function current() {
    return tracks.get(queue.items[queue.index]?.id);
  }

  function time() {
    return audio.readyState > 0 ? audio.currentTime : pendingTime;
  }

  function duration() {
    return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : current()?.duration || 0;
  }

  function persist() {
    saveSetting("player", JSON.stringify({
      items: queue.items, currentKey: queue.items[queue.index]?.key,
      shuffle: queue.shuffle, repeat: queue.repeat, position: time()
    }));
  }

  function seek(seconds) {
    const end = duration();
    const next = Math.max(0, Math.min(end || Infinity, seconds));
    if (!Number.isFinite(next)) return;
    if (audio.readyState > 0) audio.currentTime = next;
    else pendingTime = next;
    onTime();
    persist();
  }

  function updateSession() {
    if (!session) return;
    const track = current();
    if (track && typeof MediaMetadata !== "undefined") {
      const src = track.coverURL || new URL("icon-512.png", document.baseURI).href;
      session.metadata = new MediaMetadata({
        title: track.title, artist: track.artist, album: track.album,
        artwork: [{ src, type: track.cover?.type || "image/png" }]
      });
    } else {
      session.metadata = null;
    }
    session.playbackState = track ? (audio.paused ? "paused" : "playing") : "none";
  }

  function report(error) {
    if (error?.name === "AbortError") return;
    const blocked = error?.name === "NotAllowedError";
    onError(blocked ? "Chạm Phát để bắt đầu nghe." : "Không phát được bài này.");
    onChange();
  }

  function play() {
    const track = current();
    if (!track) return;
    if (track.id !== loadedId || failed) {
      load(true, time());
      return;
    }
    if (audio.ended) seek(0);
    audio.play().catch(report);
  }

  function load(autoplay = false, position = 0) {
    const track = current();
    const generation = ++sourceGeneration;
    audio.pause();
    if (fallbackURL) URL.revokeObjectURL(fallbackURL);
    fallbackURL = "";
    audio.removeAttribute("src");
    audio.load();
    loadedId = "";
    pendingTime = position;
    failed = false;
    activeKey = "";
    if (track) {
      const apply = source => {
        if (generation !== sourceGeneration) return;
        loadedId = track.id;
        audio.src = source;
        if (autoplay) play();
      };
      if (navigator.serviceWorker?.controller && !forceBlobPlayback) {
        const extension = /\.([a-z0-9]{1,8})$/i.exec(track.fileName)?.[1] || "audio";
        apply(new URL("__audio/" + track.id + "." + extension, document.baseURI).href);
      } else {
        getMedia(track.id).then(blob => {
          if (generation !== sourceGeneration) return;
          if (!blob) return report();
          fallbackURL = URL.createObjectURL(blob);
          apply(fallbackURL);
        }).catch(error => {
          if (generation === sourceGeneration) report(error);
        });
      }
    }
    updateSession();
    persist();
    onChange();
  }

  function go(index, autoplay = true) {
    if (index < 0 || index >= queue.items.length) return;
    const sameTrack = queue.items[index].id === loadedId && !failed;
    queue.index = index;
    if (sameTrack) {
      seek(0);
      if (autoplay) play();
      else audio.pause();
      updateSession();
      persist();
      onChange();
    } else load(autoplay);
  }

  function next(automatic = false) {
    const index = following(queue, automatic);
    if (index !== -1) go(index);
    else if (automatic) {
      seek(0);
      audio.pause();
      updateSession();
      onChange();
    }
  }

  function previous() {
    if (time() > 3 || queue.index <= 0) seek(0);
    else go(queue.index - 1);
  }

  function toggle() {
    if (audio.paused) play();
    else audio.pause();
  }

  let forceBlobPlayback = false;
  audio.addEventListener("error", () => {
    if (!loadedId) return;
    if (audio.src.includes("/__audio/") && audio.error?.code === 4) {
      forceBlobPlayback = true;
      load(false, pendingTime);
      onError("Đã đổi cách đọc file. Chạm Phát để nghe tiếp.");
      return;
    }
    failed = true;
    report();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (pendingTime) seek(pendingTime);
    pendingTime = 0;
    onTime();
  });
  audio.addEventListener("ended", () => next(true));
  audio.addEventListener("playing", () => {
    const key = queue.items[queue.index]?.key;
    if (key && key !== activeKey) {
      activeKey = key;
      onListen(current().id);
    }
    if (session) session.playbackState = "playing";
    onChange();
  });
  audio.addEventListener("pause", () => {
    if (session && current()) session.playbackState = "paused";
    persist();
    onChange();
  });
  audio.addEventListener("timeupdate", () => {
    onTime();
    if (Date.now() - lastSave > 1500) {
      lastSave = Date.now();
      persist();
    }
    if (session?.setPositionState && duration() > 0) {
      try { session.setPositionState({ duration: duration(), position: Math.min(time(), duration()), playbackRate: audio.playbackRate }); } catch {}
    }
  });
  window.addEventListener("pagehide", persist);
  document.addEventListener("visibilitychange", () => { if (document.hidden) persist(); });

  const mediaActions = {
    play, pause: () => audio.pause(), nexttrack: () => next(), previoustrack: previous,
    seekto: event => seek(event.seekTime),
    seekbackward: event => seek(time() - (event.seekOffset || 10)),
    seekforward: event => seek(time() + (event.seekOffset || 10)),
    stop: () => { audio.pause(); seek(0); }
  };
  for (const [action, callback] of Object.entries(mediaActions)) {
    try { session?.setActionHandler(action, callback); } catch {}
  }

  return {
    queue, current, duration, time, seek, toggle, next, previous,
    get playing() { return !audio.paused; },
    init() { load(false, queue.items[queue.index]?.key === saved?.currentKey ? Number(saved?.position) || 0 : 0); },
    start(ids, index = 0) { startQueue(queue, ids, index); load(true); },
    select(key) { go(queue.items.findIndex(item => item.key === key)); },
    add(id, next) {
      const hadCurrent = Boolean(current());
      addToQueue(queue, id, next);
      if (!hadCurrent) load(false);
      else { persist(); onChange(); }
    },
    shuffle() { toggleShuffle(queue); persist(); onChange(); },
    repeat() {
      queue.repeat = { off: "all", all: "one", one: "off" }[queue.repeat];
      persist();
      onChange();
    },
    order(key, offset) { moveItem(queue, key, offset); persist(); onChange(); },
    remove(key) {
      const index = queue.items.findIndex(item => item.key === key);
      if (index <= queue.index) return;
      queue.items.splice(index, 1);
      persist();
      onChange();
    },
    forget(id) {
      const wasCurrent = loadedId === id || queue.items[queue.index]?.id === id;
      const resume = !audio.paused;
      removeFromQueue(queue, id);
      if (wasCurrent) load(resume);
      else { persist(); onChange(); }
    }
  };
}
