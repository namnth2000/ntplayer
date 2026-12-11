import { parseBlob, selectCover } from "music-metadata";
import { addTrack } from "./db.js";

const types = {
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac",
  wav: "audio/wav", wave: "audio/wav", flac: "audio/flac",
  ogg: 'audio/ogg; codecs="vorbis"', oga: "audio/ogg", opus: 'audio/ogg; codecs="opus"',
  webm: "audio/webm", aif: "audio/aiff", aiff: "audio/aiff"
};
const covers = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/avif"]);
const chunkSize = 4 * 1024 * 1024;

async function fingerprint(blob) {
  const pieces = new Uint8Array(Math.ceil(blob.size / chunkSize) * 32);
  for (let offset = 0, index = 0; offset < blob.size; offset += chunkSize, index++) {
    const part = await blob.slice(offset, offset + chunkSize).arrayBuffer();
    pieces.set(new Uint8Array(await crypto.subtle.digest("SHA-256", part)), index * 32);
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", pieces));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

function readDuration(source) {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const timeout = setTimeout(() => stop(new Error("Không đọc được âm thanh.")), 9000);
    function stop(error) {
      const duration = audio.duration;
      clearTimeout(timeout);
      audio.onloadedmetadata = audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      if (error) reject(error);
      else resolve(Number.isFinite(duration) ? duration : 0);
    }
    audio.preload = "metadata";
    audio.onloadedmetadata = () => stop();
    audio.onerror = () => stop(new Error("Thiết bị không phát được file này."));
    audio.src = source;
    audio.load();
  });
}

async function probeWithWorker(blob, worker, extension) {
  const id = "probe-" + crypto.randomUUID();
  const channel = new MessageChannel();
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Không thể mở file để kiểm tra.")), 2000);
      channel.port1.onmessage = () => {
        clearTimeout(timeout);
        resolve();
      };
      worker.postMessage({ type: "audio-probe", id, blob }, [channel.port2]);
    });
    return await readDuration(new URL("__audio/" + id + "." + extension, document.baseURI).href);
  } finally {
    channel.port1.close();
    worker.postMessage({ type: "drop-probe", id });
  }
}

async function playbackDuration(blob, extension, recognized) {
  const source = URL.createObjectURL(blob);
  try {
    return await readDuration(source);
  } catch (error) {
    const worker = navigator.serviceWorker?.controller;
    if (!recognized || !worker || !new Audio().canPlayType(blob.type)) throw error;
    return await probeWithWorker(blob, worker, extension);
  } finally {
    URL.revokeObjectURL(source);
  }
}

function clean(value) {
  return typeof value === "string" ? value.trim().slice(0, 250) : "";
}

export async function importTracks(files, known, progress) {
  const summary = { added: [], duplicate: 0, skipped: 0, failed: [], quota: false };
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    progress(index, files.length, file.name);
    const extension = file.name.split(".").pop()?.toLowerCase();
    const hint = types[extension] || (file.type.startsWith("audio/") ? file.type : "");
    if (!hint) {
      summary.skipped++;
      continue;
    }
    try {
      if (!file.size) throw new Error("File trống.");
      const id = await fingerprint(file);
      if (known.has(id)) {
        summary.duplicate++;
        continue;
      }
      const blob = file.slice(0, file.size, hint);
      const tags = await parseBlob(blob, { duration: false }).catch(() => null);
      const format = tags?.format;
      const duration = await playbackDuration(blob, extension in types ? extension : "audio",
        Boolean(format?.codec && (format.sampleRate || format.duration)));
      const info = tags?.common || {};
      const image = selectCover(info.picture);
      const type = image?.format?.toLowerCase().replace("image/jpg", "image/jpeg");
      const cover = covers.has(type) && image.data.byteLength <= 8 * 1024 * 1024
        ? new Blob([image.data], { type })
        : null;
      const title = clean(info.title) || file.name.replace(/\.[^.]+$/, "") || file.name;
      const track = {
        id, title, artist: clean(info.artist), album: clean(info.album),
        albumArtist: clean(info.albumartist), disc: info.disk?.no || 0, number: info.track?.no || 0,
        duration: duration || format?.duration || 0, cover, size: file.size,
        fileName: file.name, added: Date.now()
      };
      try {
        await addTrack(track, blob);
      } catch (error) {
        if (error.name === "ConstraintError") {
          summary.duplicate++;
          continue;
        }
        throw error;
      }
      summary.added.push(track);
      known.add(id);
    } catch (error) {
      if (error.name === "QuotaExceededError") summary.quota = true;
      const message = summary.quota ? "Thiết bị không đủ dung lượng." : error.message || "Không thể đọc file.";
      summary.failed.push({ name: file.name, message });
      if (summary.quota) {
        summary.failed.push(...files.slice(index + 1).map(({ name }) => ({ name, message: "Chưa nhập vì hết dung lượng." })));
        break;
      }
    }
  }
  progress(files.length, files.length, "");
  return summary;
}
