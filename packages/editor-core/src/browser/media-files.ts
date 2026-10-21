const MEDIA_DB = "bramble-media-v1";

const openMediaDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("files"))
        request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const storeMediaFile = async (id: string, file: File) => {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const request = db
      .transaction("files", "readwrite")
      .objectStore("files")
      .put(file, id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
};

export const readMediaFile = async (id: string) => {
  const db = await openMediaDb();
  const file = await new Promise<File | undefined>((resolve, reject) => {
    const request = db.transaction("files", "readonly").objectStore("files").get(id);
    request.onsuccess = () => resolve(request.result as File | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return file;
};
