const name = "ntplayer";
let connection;

function open() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("tracks", { keyPath: "id" });
        db.createObjectStore("media");
        db.createObjectStore("library");
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function write(stores, task) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("Storage transaction aborted."));
    task(tx);
  });
}

export async function listTracks() {
  const db = await open();
  return result(db.transaction("tracks").objectStore("tracks").getAll());
}

export async function getMedia(id) {
  const db = await open();
  return result(db.transaction("media").objectStore("media").get(id));
}

export async function getLibrary() {
  const db = await open();
  return (await result(db.transaction("library").objectStore("library").get("data"))) || { lists: [], favorites: [], recent: [] };
}

export function addTrack(track, blob) {
  return write(["tracks", "media"], tx => {
    tx.objectStore("tracks").add(track);
    tx.objectStore("media").add(blob, track.id);
  });
}

export function updateLibrary(change) {
  return write("library", tx => {
    const store = tx.objectStore("library");
    const request = store.get("data");
    request.onsuccess = () => {
      const data = request.result || { lists: [], favorites: [], recent: [] };
      change(data);
      store.put(data, "data");
    };
  });
}

export function deleteTrack(id) {
  return write(["tracks", "media", "library"], tx => {
    tx.objectStore("tracks").delete(id);
    tx.objectStore("media").delete(id);
    const store = tx.objectStore("library");
    const request = store.get("data");
    request.onsuccess = () => {
      const data = request.result;
      if (!data) return;
      data.favorites = data.favorites.filter(value => value !== id);
      data.recent = data.recent.filter(value => value !== id);
      for (const list of data.lists) list.ids = list.ids.filter(value => value !== id);
      store.put(data, "data");
    };
  });
}
