export interface OfflineVoiceQueueItem {
  id: string;
  audioBlob: Blob;
  mimeType: string;
  durationSec: number;
  tone: string;
  mode: 'summarize' | 'transcribe';
  offlineTranscript: string;
  createdAt: number;
  syncStatus: 'pending' | 'syncing' | 'error';
  errorMsg?: string;
}

const DB_NAME = 'notesx_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'voice_queue';

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open offline voice queue database.'));
  });
}

export async function enqueueVoiceCapture(
  item: OfflineVoiceQueueItem
): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save offline voice capture.'));
  });
  db.close();
}

export async function getVoiceQueue(): Promise<OfflineVoiceQueueItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDB();
  const items = await new Promise<OfflineVoiceQueueItem[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      const result = Array.isArray(request.result)
        ? (request.result as OfflineVoiceQueueItem[])
        : [];
      result.sort((a, b) => b.createdAt - a.createdAt);
      resolve(result);
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to load offline voice queue.'));
  });
  db.close();
  return items;
}

export async function updateVoiceQueueItem(
  id: string,
  patch: Partial<OfflineVoiceQueueItem>
): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineVoiceQueueItem | undefined;
      if (existing) {
        store.put({ ...existing, ...patch });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update offline queue item.'));
  });
  db.close();
}

export async function removeVoiceQueueItem(id: string): Promise<void> {
  const db = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to remove offline queue item.'));
  });
  db.close();
}
