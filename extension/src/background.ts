import {
  firestoreGetDoc,
  firestoreListCollection,
  firestoreSetDoc,
  getStoredSession,
  saveStoredSession,
  signInWithEmailPassword,
  type AuthSession,
  type FirebaseConfig,
} from './firebaseRest';
import {
  enrichStatusWithDirectory,
  ensureInTouchDnrRule,
  getInTouchCredentials,
  getInTouchDirectoryInfo,
  lookupImeiHeadless,
  lookupVehicleHeadless,
  refreshInTouchDirectory,
  resolveRawInTouchCredentials,
  saveAndVerifyInTouchCredentials,
  saveInTouchCredentialsLocally,
  searchInTouchVehicles,
  warmInTouchCache,
} from './intouchApi';
import type { InTouchLiveStatus } from './intouchFreshness';

const FIREBASE_CONFIG: FirebaseConfig = {
  apiKey: __FIREBASE_API_KEY__,
  projectId: __FIREBASE_PROJECT_ID__,
  workspaceId: __WORKSPACE_ID__,
};

declare const __FIREBASE_API_KEY__: string;
declare const __FIREBASE_PROJECT_ID__: string;
declare const __WORKSPACE_ID__: string;

export interface ExtMessage {
  type:
    | 'GET_AUTH_STATUS'
    | 'SIGN_IN'
    | 'SIGN_OUT'
    | 'SYNC_WEB_AUTH_SESSION'
    | 'LOAD_WORKSPACE_DATA'
    | 'SYNC_SUBMISSION'
    | 'CHECK_INTOUCH_STATUS'
    | 'CHECK_INTOUCH_IMEI'
    | 'SEARCH_VEHICLES'
    | 'GET_INTOUCH_CONFIG'
    | 'SAVE_INTOUCH_CONFIG'
    | 'REFRESH_INTOUCH_INDEX';
  email?: string;
  password?: string;
  username?: string;
  session?: AuthSession;
  vehicleNumber?: string;
  imei?: string;
  query?: string;
  limit?: number;
  submission?: Record<string, unknown>;
  millProfile?: Record<string, unknown>;
  devices?: Array<Record<string, unknown>>;
}

interface FirestoreIntouchDoc {
  username?: string;
  password?: string;
  updatedAt?: string;
}

async function syncInTouchCredsWithFirestore(): Promise<void> {
  const fbSession = await getStoredSession();
  if (!fbSession?.refreshToken && !fbSession?.idToken) return;

  try {
    const remote = await firestoreGetDoc<FirestoreIntouchDoc>(FIREBASE_CONFIG, 'meta/intouch');
    if (remote?.username && remote?.password) {
      await saveInTouchCredentialsLocally(remote.username, remote.password);
      return;
    }

    // If Firestore doesn't have InTouch credentials yet, seed from local if available (e.g. work laptop)
    const local = await resolveRawInTouchCredentials();
    if (local?.username && local?.password) {
      await firestoreSetDoc(FIREBASE_CONFIG, 'meta/intouch', {
        username: local.username,
        password: local.password,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch {
    // ignore transient Firestore read/write errors
  }
}

// Ensure DNR Origin header rule is registered immediately when service worker boots or installs
void ensureInTouchDnrRule();

// Auto-inject content scripts into already-open Trackolet, InTouch & Portal tabs on install/reload
chrome.runtime.onInstalled.addListener(() => {
  void ensureInTouchDnrRule();
  void (async () => {
    try {
      const [trackoletTabs, intouchTabs, portalTabs] = await Promise.all([
        chrome.tabs.query({ url: ['https://cgvts.trackolet.in/*'] }),
        chrome.tabs.query({ url: ['https://intouch.mapmyindia.com/*'] }),
        chrome.tabs.query({ url: ['https://swayamjain.github.io/gpsportal/*', 'http://localhost/*'] }),
      ]);
      for (const tab of trackoletTabs) {
        if (typeof tab.id === 'number') {
          await chrome.scripting
            .executeScript({ target: { tabId: tab.id }, files: ['content.js'] })
            .catch(() => undefined);
        }
      }
      for (const tab of intouchTabs) {
        if (typeof tab.id === 'number') {
          await chrome.scripting
            .executeScript({ target: { tabId: tab.id }, files: ['intouchBridge.js'] })
            .catch(() => undefined);
        }
      }
      for (const tab of portalTabs) {
        if (typeof tab.id === 'number') {
          await chrome.scripting
            .executeScript({ target: { tabId: tab.id }, files: ['portalBridge.js'] })
            .catch(() => undefined);
        }
      }
    } catch {
      // ignore startup injection errors
    }
  })();
});

chrome.runtime.onMessage.addListener((msg: ExtMessage, _sender, sendResponse) => {
  void handleMessage(msg)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err) =>
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  return true;
});

async function queryOpenInTouchTab(
  tabId: number,
  vehicleNumber: string
): Promise<InTouchLiveStatus | null> {
  try {
    const resp = await chrome.tabs.sendMessage<{
      ok: boolean;
      data?: InTouchLiveStatus;
      error?: string;
    }>(tabId, {
      type: 'LOOKUP_VEHICLE_STATUS',
      vehicleNumber,
    });
    if (resp?.ok && resp.data?.isListView) return resp.data;
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['intouchBridge.js'],
      });
      const retry = await chrome.tabs.sendMessage<{
        ok: boolean;
        data?: InTouchLiveStatus;
        error?: string;
      }>(tabId, {
        type: 'LOOKUP_VEHICLE_STATUS',
        vehicleNumber,
      });
      if (retry?.ok && retry.data?.isListView) return retry.data;
    } catch {
      // Fall back silently to headless InTouch API
    }
  }
  return null;
}

async function handleMessage(msg: ExtMessage): Promise<unknown> {
  switch (msg.type) {
    case 'GET_AUTH_STATUS': {
      void syncInTouchCredsWithFirestore()
        .then(() => warmInTouchCache())
        .catch(() => undefined);
      const session = await getStoredSession();
      return {
        signedIn: Boolean(session?.idToken),
        email: session?.email ?? null,
        projectId: FIREBASE_CONFIG.projectId,
      };
    }

    case 'SIGN_IN': {
      if (!msg.email || !msg.password) {
        throw new Error('Email and password are required');
      }
      const session = await signInWithEmailPassword(
        FIREBASE_CONFIG.apiKey,
        msg.email.trim(),
        msg.password
      );
      await syncInTouchCredsWithFirestore();
      void warmInTouchCache().catch(() => undefined);
      return { signedIn: true, email: session.email };
    }

    case 'SYNC_WEB_AUTH_SESSION': {
      if (!msg.session?.idToken || !msg.session?.refreshToken || !msg.session?.email) {
        throw new Error('Invalid web auth session');
      }
      await saveStoredSession(msg.session);
      await syncInTouchCredsWithFirestore();
      void warmInTouchCache().catch(() => undefined);
      return { synced: true, email: msg.session.email };
    }

    case 'SIGN_OUT': {
      await saveStoredSession(null);
      return { signedIn: false };
    }

    case 'GET_INTOUCH_CONFIG': {
      await syncInTouchCredsWithFirestore();
      const [creds, directory] = await Promise.all([
        getInTouchCredentials(),
        getInTouchDirectoryInfo(),
      ]);
      return { ...creds, directory };
    }

    case 'REFRESH_INTOUCH_INDEX': {
      if (!(await resolveRawInTouchCredentials())) {
        await syncInTouchCredsWithFirestore();
      }
      return refreshInTouchDirectory();
    }

    case 'SAVE_INTOUCH_CONFIG': {
      const username = (msg.username ?? '').trim();
      const password = msg.password ?? '';
      const verified = await saveAndVerifyInTouchCredentials(username, password);
      const fbSession = await getStoredSession();
      if (fbSession?.idToken || fbSession?.refreshToken) {
        await firestoreSetDoc(FIREBASE_CONFIG, 'meta/intouch', {
          username,
          password,
          updatedAt: new Date().toISOString(),
        }).catch(() => undefined);
      }
      void warmInTouchCache().catch(() => undefined);
      return verified;
    }

    case 'LOAD_WORKSPACE_DATA': {
      await syncInTouchCredsWithFirestore();
      void warmInTouchCache().catch(() => undefined);
      const [mills, customDevices, settings] = await Promise.all([
        firestoreListCollection<Record<string, unknown>>(FIREBASE_CONFIG, 'mills'),
        firestoreListCollection<Record<string, unknown>>(FIREBASE_CONFIG, 'devices'),
        firestoreGetDoc<Record<string, unknown>>(FIREBASE_CONFIG, 'meta/settings'),
      ]);
      return { mills, customDevices, settings };
    }

    case 'SYNC_SUBMISSION': {
      const tasks: Array<Promise<void>> = [];
      if (msg.millProfile && typeof msg.millProfile.id === 'string') {
        tasks.push(
          firestoreSetDoc(FIREBASE_CONFIG, `mills/${msg.millProfile.id}`, msg.millProfile)
        );
      }
      if (msg.submission && typeof msg.submission.id === 'string') {
        tasks.push(
          firestoreSetDoc(FIREBASE_CONFIG, `submissions/${msg.submission.id}`, msg.submission)
        );
      }
      for (const dev of msg.devices ?? []) {
        const veh = String(dev.vehicleNumber ?? '').toUpperCase().replace(/[\s-]+/g, '');
        const imei = String(dev.trackingCode ?? '').trim().toUpperCase();
        const docId = (imei || veh || String(dev.id || '')).replace(/[/#?]+/g, '_');
        if (docId) {
          tasks.push(
            firestoreSetDoc(FIREBASE_CONFIG, `devices/${docId}`, { ...dev, vehicleNumber: veh })
          );
        }
      }
      await Promise.all(tasks);
      return { synced: true };
    }

    case 'CHECK_INTOUCH_STATUS': {
      if (!msg.vehicleNumber && !msg.imei) {
        throw new Error('Vehicle number or IMEI is required');
      }

      if (msg.vehicleNumber) {
        // 1. If user happens to have InTouch ListView open in a tab, read it immediately and enrich IMEI/model
        const intouchTabs = await chrome.tabs.query({
          url: ['https://intouch.mapmyindia.com/*'],
        });
        const targetTab = intouchTabs.find((t) => typeof t.id === 'number');
        if (targetTab && typeof targetTab.id === 'number') {
          const tabResult = await queryOpenInTouchTab(targetTab.id, msg.vehicleNumber);
          if (tabResult && tabResult.found) {
            return enrichStatusWithDirectory(tabResult);
          }
        }
      }

      // 2. Ensure InTouch creds are pulled from Firestore if not yet stored locally
      if (!(await resolveRawInTouchCredentials())) {
        await syncInTouchCredsWithFirestore();
      }

      // 3. Query InTouch API headlessly in the background (returns all GPS candidates on this vehicle)
      return lookupVehicleHeadless(msg.vehicleNumber ?? '', msg.imei);
    }

    case 'CHECK_INTOUCH_IMEI': {
      if (!msg.imei) throw new Error('IMEI is required');
      if (!(await resolveRawInTouchCredentials())) {
        await syncInTouchCredsWithFirestore();
      }
      return lookupImeiHeadless(msg.imei);
    }

    case 'SEARCH_VEHICLES': {
      return searchInTouchVehicles(msg.query ?? '', msg.limit ?? 15);
    }
  }
}
