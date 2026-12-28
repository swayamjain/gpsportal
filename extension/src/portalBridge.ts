// Runs on the GPS Portal website (https://swayamjain.github.io/gpsportal/*)
// Automatically forwards the signed-in Firebase Auth session to the extension background worker
// so a newly installed extension inherits Firebase auth + InTouch credentials with zero extra login.

export {};

declare global {
  interface Window {
    __GPS_PORTAL_BRIDGE_ACTIVE__?: boolean;
  }
}

interface FirebaseIndexedDbEntry {
  fbase_key?: string;
  value?: {
    uid?: string;
    email?: string;
    stsTokenManager?: {
      accessToken?: string;
      refreshToken?: string;
      expirationTime?: number;
    };
  };
}

async function readFirebaseWebSession(): Promise<{
  email: string;
  localId: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
} | null> {
  if (typeof indexedDB === 'undefined') return null;

  if (typeof indexedDB.databases === 'function') {
    const dbs = await indexedDB.databases().catch(() => []);
    if (!dbs.some((d) => d.name === 'firebaseLocalStorageDb')) {
      return null;
    }
  }

  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('firebaseLocalStorageDb');
      req.onupgradeneeded = () => {
        // Do not create an empty database if Firebase hasn't initialized one
        req.transaction?.abort();
        resolve(null);
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
          db.close();
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction('firebaseLocalStorage', 'readonly');
          const store = tx.objectStore('firebaseLocalStorage');
          const allReq = store.getAll();
          allReq.onerror = () => {
            db.close();
            resolve(null);
          };
          allReq.onsuccess = () => {
            db.close();
            const entries = (allReq.result ?? []) as FirebaseIndexedDbEntry[];
            for (const item of entries) {
              const val = item?.value;
              const tok = val?.stsTokenManager;
              if (val?.email && val?.uid && tok?.accessToken && tok?.refreshToken) {
                resolve({
                  email: val.email,
                  localId: val.uid,
                  idToken: tok.accessToken,
                  refreshToken: tok.refreshToken,
                  expiresAt: Math.max(0, (tok.expirationTime ?? Date.now() + 3000_000) - 120_000),
                });
                return;
              }
            }
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

let lastSyncedKey = '';

async function pushWebAuthToExtension(force = false): Promise<void> {
  try {
    const session = await readFirebaseWebSession();
    if (!session) return;
    const key = `${session.localId}:${session.refreshToken.slice(0, 16)}`;
    if (!force && key === lastSyncedKey) return;
    lastSyncedKey = key;

    chrome.runtime.sendMessage(
      { type: 'SYNC_WEB_AUTH_SESSION', session },
      () => {
        // ignore if extension context invalidated
        void chrome.runtime.lastError;
      }
    );
  } catch {
    // ignore
  }
}

if (!window.__GPS_PORTAL_BRIDGE_ACTIVE__) {
  window.__GPS_PORTAL_BRIDGE_ACTIVE__ = true;

  void pushWebAuthToExtension();
  window.setTimeout(() => void pushWebAuthToExtension(), 1500);
  window.setTimeout(() => void pushWebAuthToExtension(), 4000);

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as { type?: string } | null;
    if (data?.type === 'GPS_PORTAL_AUTH_CHANGED' || data?.type === 'GPS_PORTAL_SYNC_INTOUCH') {
      void pushWebAuthToExtension(true);
    }
  });
}
