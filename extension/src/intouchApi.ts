// Headless InTouch API client for Chrome MV3 service worker (no open InTouch tab needed).
// Evaluates GPRS Time within ±30 minutes of current local date & time (ignores Status column).

import {
  cleanText,
  evaluateGprsFreshness,
  evaluateGprsFreshnessFromMs,
  extractEntityVehicleKey,
  formatLocalShortTimestamp,
  normalizeImei,
  normalizeVehicle,
  parseInTouchGprsTime,
  sortInTouchCandidates,
  type InTouchDeviceCandidate,
  type InTouchLiveStatus,
} from './intouchFreshness';

declare const __INTOUCH_USERNAME__: string;
declare const __INTOUCH_PASSWORD__: string;

const INTOUCH_BASE = 'https://intouch.mapmyindia.com/apis/';
const SPA_CIPHER_KEY = '654$#@$^321@1ERF';

const STORAGE_INTOUCH_CREDS = 'gps_ext_intouch_creds_v1';
const STORAGE_INTOUCH_SESSION = 'gps_ext_intouch_session_v1';
const STORAGE_INTOUCH_ENTITIES_OLD = 'gps_ext_intouch_entities_v1';
const STORAGE_INTOUCH_DIRECTORY = 'gps_ext_intouch_directory_v2';

const ENTITY_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const ENTITY_MISS_REFRESH_COOLDOWN_MS = 3 * 60 * 1000; // 3 minutes
const SYNC_REFRESH_MS = 10 * 60 * 1000; // 10 minutes
const INTOUCH_DNR_RULE_ID = 9101;

let dnrRulePromise: Promise<void> | null = null;

/**
 * Strips the extension's `Origin: chrome-extension://...` header on requests sent by
 * this background worker to `intouch.mapmyindia.com/apis/`, preventing Spring's
 * CORS Origin Filter from returning HTTP 403.
 */
export function ensureInTouchDnrRule(): Promise<void> {
  if (
    typeof chrome === 'undefined' ||
    !chrome.declarativeNetRequest?.updateDynamicRules ||
    !chrome.runtime?.id
  ) {
    return Promise.resolve();
  }
  if (!dnrRulePromise) {
    dnrRulePromise = chrome.declarativeNetRequest
      .updateDynamicRules({
        removeRuleIds: [INTOUCH_DNR_RULE_ID],
        addRules: [
          {
            id: INTOUCH_DNR_RULE_ID,
            priority: 1,
            action: {
              type: 'modifyHeaders',
              requestHeaders: [{ header: 'Origin', operation: 'remove' }],
            },
            condition: {
              urlFilter: '||intouch.mapmyindia.com/apis/',
              initiatorDomains: [chrome.runtime.id],
              resourceTypes: ['xmlhttprequest', 'other'],
            },
          },
        ],
      })
      .catch(() => {
        dnrRulePromise = null;
      });
  }
  return dnrRulePromise;
}

export interface InTouchCredentials {
  username: string;
  password: string;
}

interface InTouchSession {
  username: string;
  accessToken: string;
  accountId: string;
  baseSyncTime: number;
  baseLocalTime: number;
  loggedInAt: number;
}

interface EntityDirectoryCache {
  updatedAt: number;
  count: number;
  deviceCount: number;
  byNormKey: Record<string, number | number[]>;
  /** entityId -> [trackingCode/IMEI, live deviceName/model] */
  byEntityId: Record<string, [string, string]>;
  /** normalized IMEI/serial -> entityId */
  byImei: Record<string, number>;
}

interface InTouchEntityItem {
  id: number;
  name?: string;
  registrationNumber?: string;
  active?: boolean;
}

interface InTouchDeviceRecord {
  id?: number;
  name?: string;
  trackingCode?: string;
  active?: boolean;
  entityDeviceRelation?: Array<{ entityId?: number; isActive?: boolean | null }>;
}

interface InTouchLiveDevice {
  entityId?: number;
  name?: string;
  registrationNumber?: string;
  deviceName?: string;
  gprsTime?: number;
  gprsTimeStr?: string;
}

// --- Pure JS RFC 1321 MD5 (since WebCrypto SubtleCrypto omits MD5) ---

const MD5_K = new Uint32Array([
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
]);

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

export function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      M[i] = view.getUint32(offset + i * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const shift = MD5_S[i];
      const rot = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      B = (B + rot) >>> 0;
      A = temp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
}

// --- WebCrypto AES-128-CBC (matching CryptoJS CBC/Pkcs7 with 16-byte key & IV) ---

let cachedCryptoKey: Promise<CryptoKey> | null = null;
const keyIvBytes = new TextEncoder().encode(SPA_CIPHER_KEY);

function getAesKey(): Promise<CryptoKey> {
  if (!cachedCryptoKey) {
    cachedCryptoKey = crypto.subtle.importKey(
      'raw',
      keyIvBytes,
      { name: 'AES-CBC' },
      false,
      ['encrypt', 'decrypt']
    );
  }
  return cachedCryptoKey;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function aesEncryptBase64(plain: string): Promise<string> {
  const key = await getAesKey();
  const data = new TextEncoder().encode(plain);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: keyIvBytes }, key, data);
  return bytesToBase64(new Uint8Array(encrypted));
}

export async function aesDecryptBase64(b64: string): Promise<string> {
  const key = await getAesKey();
  const bytes = base64ToBytes(b64);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: keyIvBytes },
    key,
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );
  return new TextDecoder().decode(decrypted);
}

// --- Credentials & Session Storage ---

function getDefaultCredentials(): InTouchCredentials {
  return {
    username: typeof __INTOUCH_USERNAME__ === 'string' ? __INTOUCH_USERNAME__.trim() : '',
    password: typeof __INTOUCH_PASSWORD__ === 'string' ? __INTOUCH_PASSWORD__ : '',
  };
}

export async function getInTouchCredentials(): Promise<{
  username: string;
  hasPassword: boolean;
  isCustom: boolean;
}> {
  const stored = await chrome.storage.local.get(STORAGE_INTOUCH_CREDS);
  const custom = stored[STORAGE_INTOUCH_CREDS] as InTouchCredentials | undefined;
  if (custom?.username && custom?.password) {
    return { username: custom.username, hasPassword: true, isCustom: true };
  }
  const def = getDefaultCredentials();
  return {
    username: def.username,
    hasPassword: Boolean(def.password),
    isCustom: false,
  };
}

export async function resolveRawInTouchCredentials(): Promise<InTouchCredentials | null> {
  const stored = await chrome.storage.local.get(STORAGE_INTOUCH_CREDS);
  const custom = stored[STORAGE_INTOUCH_CREDS] as InTouchCredentials | undefined;
  if (custom?.username && custom?.password) {
    return custom;
  }
  const def = getDefaultCredentials();
  if (def.username && def.password) {
    return def;
  }
  return null;
}

export async function saveInTouchCredentialsLocally(
  username: string,
  password: string
): Promise<void> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) return;
  const existing = await resolveRawInTouchCredentials();
  const changed = existing?.username !== cleanUser || existing?.password !== password;
  await chrome.storage.local.set({
    [STORAGE_INTOUCH_CREDS]: { username: cleanUser, password },
  });
  if (changed) {
    await chrome.storage.local.remove(STORAGE_INTOUCH_SESSION);
  }
}

async function resolveActiveCredentials(): Promise<InTouchCredentials> {
  const creds = await resolveRawInTouchCredentials();
  if (!creds) {
    throw new Error('Sign in on GPS Portal or extension icon to auto-fill InTouch login.');
  }
  return creds;
}

export async function saveAndVerifyInTouchCredentials(
  username: string,
  password: string
): Promise<{ username: string; accountId: string }> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    throw new Error('InTouch email/username and password are required');
  }
  const session = await loginWithCredentials({ username: cleanUser, password });
  await chrome.storage.local.set({
    [STORAGE_INTOUCH_CREDS]: { username: cleanUser, password },
    [STORAGE_INTOUCH_SESSION]: session,
  });
  return { username: session.username, accountId: session.accountId };
}

export async function clearStoredInTouchSession(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_INTOUCH_SESSION);
}

// --- InTouch API Calls ---

async function syncServerTime(): Promise<{ baseSyncTime: number; baseLocalTime: number }> {
  await ensureInTouchDnrRule();
  const res = await fetch(`${INTOUCH_BASE}web/sync`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json, text/plain, */*' },
  });
  if (!res.ok) {
    throw new Error(`InTouch server time sync failed (${res.status})`);
  }
  const json = (await res.json()) as { data?: string };
  if (!json?.data) {
    throw new Error('InTouch server time sync returned empty payload');
  }
  const decoded = await aesDecryptBase64(json.data);
  const sec = Number((decoded || '').split('|')[0]);
  if (!Number.isFinite(sec) || sec <= 0) {
    throw new Error('InTouch server time sync returned unreadable timestamp');
  }
  return { baseSyncTime: sec, baseLocalTime: Date.now() };
}

function getCurrentSyncSec(session: InTouchSession): number {
  const elapsedSec = Math.floor((Date.now() - session.baseLocalTime) / 1000);
  return session.baseSyncTime + Math.max(0, elapsedSec);
}

async function buildApiHeaders(session: InTouchSession): Promise<Record<string, string>> {
  const [encToken, urlBound] = await Promise.all([
    aesEncryptBase64(session.accessToken),
    aesEncryptBase64(`${getCurrentSyncSec(session)}|web`),
  ]);
  return {
    Accept: 'application/json, text/plain, */*',
    Authorization: `Bearer ${encToken}`,
    access_token: encToken,
    access_type: '1',
    accountId: session.accountId,
    userId: '',
    urlBound,
  };
}

async function loginWithCredentials(creds: InTouchCredentials): Promise<InTouchSession> {
  await ensureInTouchDnrRule();
  const sync = await syncServerTime();
  const fd = new FormData();
  fd.append('username', creds.username);
  fd.append('password', md5Hex(creds.password));

  const res = await fetch(`${INTOUCH_BASE}user/loginV2`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'No-Auth': 'True',
      Accept: 'application/json, text/plain, */*',
    },
    body: fd,
  });

  if (res.status === 401) {
    throw new Error('InTouch rejected username or password (401)');
  }
  if (!res.ok) {
    throw new Error(`InTouch login failed (${res.status})`);
  }

  const body = (await res.json()) as { data?: string };
  if (!body?.data) {
    throw new Error('InTouch login returned empty data');
  }

  const decrypted = JSON.parse(await aesDecryptBase64(body.data)) as {
    access_token?: string;
    accountId?: number | string;
  };
  if (!decrypted.access_token) {
    throw new Error('InTouch login missing access token');
  }

  const session: InTouchSession = {
    username: creds.username,
    accessToken: decrypted.access_token,
    accountId: decrypted.accountId ? String(decrypted.accountId) : '',
    baseSyncTime: sync.baseSyncTime,
    baseLocalTime: sync.baseLocalTime,
    loggedInAt: Date.now(),
  };

  if (!session.accountId) {
    const hdrs = await buildApiHeaders({ ...session, accountId: '' });
    const accRes = await fetch(`${INTOUCH_BASE}api/user/myAccounts`, {
      credentials: 'include',
      headers: hdrs,
    });
    if (accRes.ok) {
      const accounts = (await accRes.json()) as Array<{ id?: number | string; isDefault?: boolean }>;
      const chosen = accounts.find((a) => a.isDefault) ?? accounts[0];
      if (chosen?.id) session.accountId = String(chosen.id);
    }
  }

  if (!session.accountId) {
    throw new Error('InTouch accountId missing after login');
  }

  return session;
}

let loginInFlight: Promise<InTouchSession> | null = null;

async function ensureSession(forceRelogin = false): Promise<InTouchSession> {
  if (!forceRelogin) {
    const stored = await chrome.storage.local.get(STORAGE_INTOUCH_SESSION);
    const existing = stored[STORAGE_INTOUCH_SESSION] as InTouchSession | undefined;
    if (existing?.accessToken && existing?.accountId) {
      if (Date.now() - existing.baseLocalTime > SYNC_REFRESH_MS) {
        try {
          const freshSync = await syncServerTime();
          existing.baseSyncTime = freshSync.baseSyncTime;
          existing.baseLocalTime = freshSync.baseLocalTime;
          await chrome.storage.local.set({ [STORAGE_INTOUCH_SESSION]: existing });
        } catch {
          // ignore transient sync failure; keep existing clock drift estimate
        }
      }
      return existing;
    }
  }

  if (loginInFlight) return loginInFlight;
  loginInFlight = (async () => {
    const creds = await resolveActiveCredentials();
    const fresh = await loginWithCredentials(creds);
    await chrome.storage.local.set({ [STORAGE_INTOUCH_SESSION]: fresh });
    return fresh;
  })().finally(() => {
    loginInFlight = null;
  });

  return loginInFlight;
}

async function fetchInTouchJson<T>(pathAndQuery: string): Promise<T> {
  await ensureInTouchDnrRule();
  let session = await ensureSession(false);
  let res = await fetch(`${INTOUCH_BASE}${pathAndQuery}`, {
    method: 'GET',
    credentials: 'include',
    headers: await buildApiHeaders(session),
  });

  if (res.status === 401 || res.status === 403) {
    session = await ensureSession(true);
    res = await fetch(`${INTOUCH_BASE}${pathAndQuery}`, {
      method: 'GET',
      credentials: 'include',
      headers: await buildApiHeaders(session),
    });
  }

  if (!res.ok) {
    throw new Error(`InTouch API error (${res.status}) on ${pathAndQuery.split('?')[0]}`);
  }

  return (await res.json()) as T;
}

// --- Local Entity + Manage Device Directory Cache (Never bulk-written to Firestore) ---

let entityRefreshInFlight: Promise<EntityDirectoryCache> | null = null;

function addEntityKey(
  map: Record<string, number | number[]>,
  key: string,
  id: number
): void {
  if (!key || key.length < 4 || !Number.isFinite(id)) return;
  const existing = map[key];
  if (existing === undefined) {
    map[key] = id;
  } else if (typeof existing === 'number') {
    if (existing !== id) map[key] = [existing, id];
  } else if (!existing.includes(id) && existing.length < 8) {
    existing.push(id);
  }
}

async function loadEntityDirectory(forceRefresh = false): Promise<EntityDirectoryCache> {
  if (!forceRefresh) {
    const stored = await chrome.storage.local.get(STORAGE_INTOUCH_DIRECTORY);
    const cached = stored[STORAGE_INTOUCH_DIRECTORY] as EntityDirectoryCache | undefined;
    if (
      cached &&
      cached.byNormKey &&
      cached.byEntityId &&
      cached.byImei &&
      Date.now() - cached.updatedAt < ENTITY_CACHE_TTL_MS
    ) {
      return cached;
    }
  }

  if (entityRefreshInFlight) return entityRefreshInFlight;

  entityRefreshInFlight = (async () => {
    const [entities, deviceResp] = await Promise.all([
      fetchInTouchJson<InTouchEntityItem[]>('api/entity'),
      fetchInTouchJson<{ data?: InTouchDeviceRecord[] }>('api/getDevice?pageConfigId=339').catch(
        () => ({ data: [] as InTouchDeviceRecord[] })
      ),
    ]);

    const byNormKey: Record<string, number | number[]> = {};
    if (Array.isArray(entities)) {
      for (const passActive of [true, false]) {
        for (const ent of entities) {
          const isActive = ent.active !== false;
          if (isActive !== passActive) continue;
          const rawName = cleanText(ent.name || ent.registrationNumber);
          if (!rawName) continue;
          const plateKey = extractEntityVehicleKey(rawName);
          addEntityKey(byNormKey, plateKey, ent.id);
          if (ent.registrationNumber) {
            const regKey = extractEntityVehicleKey(cleanText(ent.registrationNumber));
            if (regKey !== plateKey) {
              addEntityKey(byNormKey, regKey, ent.id);
            }
          }
        }
      }
    }

    const byEntityId: Record<string, [string, string]> = {};
    const byImei: Record<string, number> = {};
    const devices = Array.isArray(deviceResp?.data) ? deviceResp.data : [];

    // Process active devices first so inactive legacy mappings do not overwrite active ones
    for (const passActive of [true, false]) {
      for (const dev of devices) {
        const isActive = dev.active !== false;
        if (isActive !== passActive) continue;
        const imei = normalizeImei(dev.trackingCode);
        const model = cleanText(dev.name);
        const rels = Array.isArray(dev.entityDeviceRelation) ? dev.entityDeviceRelation : [];
        for (const rel of rels) {
          const eid = rel?.entityId;
          if (typeof eid !== 'number' || !Number.isFinite(eid)) continue;
          if (!byEntityId[String(eid)]) {
            byEntityId[String(eid)] = [imei, model];
          }
          if (imei.length >= 10 && byImei[imei] === undefined) {
            byImei[imei] = eid;
          }
        }
      }
    }

    const cache: EntityDirectoryCache = {
      updatedAt: Date.now(),
      count: Array.isArray(entities) ? entities.length : 0,
      deviceCount: devices.length,
      byNormKey,
      byEntityId,
      byImei,
    };
    await chrome.storage.local.remove(STORAGE_INTOUCH_ENTITIES_OLD);
    await chrome.storage.local.set({ [STORAGE_INTOUCH_DIRECTORY]: cache });
    return cache;
  })().finally(() => {
    entityRefreshInFlight = null;
  });

  return entityRefreshInFlight;
}

export async function getInTouchDirectoryInfo(): Promise<{
  entityCount: number;
  deviceCount: number;
  updatedAt: number;
} | null> {
  const stored = await chrome.storage.local.get(STORAGE_INTOUCH_DIRECTORY);
  const cached = stored[STORAGE_INTOUCH_DIRECTORY] as EntityDirectoryCache | undefined;
  if (!cached) return null;
  return {
    entityCount: cached.count,
    deviceCount: cached.deviceCount,
    updatedAt: cached.updatedAt,
  };
}

export async function refreshInTouchDirectory(): Promise<{
  entityCount: number;
  deviceCount: number;
  updatedAt: number;
}> {
  const cache = await loadEntityDirectory(true);
  return {
    entityCount: cache.count,
    deviceCount: cache.deviceCount,
    updatedAt: cache.updatedAt,
  };
}

export async function warmInTouchCache(): Promise<void> {
  await loadEntityDirectory(false);
}

/**
 * Instant local search across the cached InTouch vehicle directory (28,296+ vehicles).
 * Prioritizes exact -> prefix -> suffix (last digits like "0861") -> substring matches.
 */
export async function searchInTouchVehicles(
  rawQuery: string,
  limit = 15
): Promise<Array<{ vehicleNumber: string; deviceCount: number }>> {
  const q = normalizeVehicle(rawQuery);
  if (q.length < 2) return [];

  const stored = await chrome.storage.local.get(STORAGE_INTOUCH_DIRECTORY);
  const dir = stored[STORAGE_INTOUCH_DIRECTORY] as EntityDirectoryCache | undefined;
  if (!dir?.byNormKey) return [];

  const exact: Array<{ vehicleNumber: string; deviceCount: number }> = [];
  const prefix: Array<{ vehicleNumber: string; deviceCount: number }> = [];
  const suffix: Array<{ vehicleNumber: string; deviceCount: number }> = [];
  const contains: Array<{ vehicleNumber: string; deviceCount: number }> = [];

  for (const [veh, val] of Object.entries(dir.byNormKey)) {
    const deviceCount = Array.isArray(val) ? val.length : 1;
    if (veh === q) {
      exact.push({ vehicleNumber: veh, deviceCount });
    } else if (veh.startsWith(q)) {
      if (prefix.length < limit) prefix.push({ vehicleNumber: veh, deviceCount });
    } else if (veh.endsWith(q)) {
      if (suffix.length < limit) suffix.push({ vehicleNumber: veh, deviceCount });
    } else if (veh.includes(q)) {
      if (contains.length < limit) contains.push({ vehicleNumber: veh, deviceCount });
    }
  }

  return [...exact, ...prefix, ...suffix, ...contains].slice(0, limit);
}

/**
 * Enriches an open-tab InTouch ListView lookup with IMEI / model from the local Manage Device index.
 */
export async function enrichStatusWithDirectory(
  status: InTouchLiveStatus
): Promise<InTouchLiveStatus> {
  const stored = await chrome.storage.local.get(STORAGE_INTOUCH_DIRECTORY);
  const dir = stored[STORAGE_INTOUCH_DIRECTORY] as EntityDirectoryCache | undefined;
  if (!dir?.byEntityId) return status;

  const enrichCandidate = (c: InTouchDeviceCandidate): InTouchDeviceCandidate => {
    const pair = c.entityId !== undefined ? dir.byEntityId[String(c.entityId)] : undefined;
    if (!pair) return c;
    return {
      ...c,
      trackingCode: c.trackingCode || pair[0] || '',
      deviceName: pair[1] || c.deviceName || '',
    };
  };

  const candidates = status.candidates?.map(enrichCandidate);
  const primary = candidates?.[0];
  return {
    ...status,
    trackingCode: primary?.trackingCode || status.trackingCode,
    deviceName: primary?.deviceName || status.deviceName,
    ...(candidates ? { candidates } : {}),
  };
}

function buildCandidateFromLive(
  dev: InTouchLiveDevice,
  dir: EntityDirectoryCache,
  fallbackVehicle: string
): InTouchDeviceCandidate {
  const eid = typeof dev.entityId === 'number' ? dev.entityId : undefined;
  const pair = eid !== undefined ? dir.byEntityId[String(eid)] : undefined;
  const trackingCode = pair?.[0] ?? '';
  const deviceName = pair?.[1] || cleanText(dev.deviceName);
  const epochSec = Number(dev.gprsTime ?? 0);
  const gprsStr = cleanText(dev.gprsTimeStr);

  let isLive = false;
  let ageText = 'No GPRS time';
  let displayTime = gprsStr || 'No GPRS time';
  let gprsEpochMs = 0;

  if (Number.isFinite(epochSec) && epochSec > 0) {
    gprsEpochMs = epochSec * 1000;
    const res = evaluateGprsFreshnessFromMs(gprsEpochMs);
    isLive = res.isLive;
    ageText = res.ageText;
    displayTime = formatLocalShortTimestamp(gprsEpochMs);
  } else if (gprsStr) {
    const dt = parseInTouchGprsTime(gprsStr);
    gprsEpochMs = dt ? dt.getTime() : 0;
    const res = evaluateGprsFreshness(gprsStr);
    isLive = res.isLive;
    ageText = res.ageText;
  }

  return {
    entityId: eid,
    entityName: cleanText(dev.name || dev.registrationNumber || fallbackVehicle),
    trackingCode,
    deviceName,
    gprsTime: displayTime,
    ageText,
    isLive,
    gprsEpochMs,
    source: 'intouch_api',
  };
}

async function fetchCandidatesForEntityIds(
  entityIds: number[],
  dir: EntityDirectoryCache,
  vehicleLabel: string
): Promise<InTouchDeviceCandidate[]> {
  if (entityIds.length === 0) return [];
  const liveResp = await fetchInTouchJson<{
    data?: { mydevices?: InTouchLiveDevice[] };
  }>(`api/getLiveData?entityIds=${entityIds.join(',')}`);

  const devices = liveResp?.data?.mydevices ?? [];
  const seenIds = new Set<number>();
  const candidates: InTouchDeviceCandidate[] = [];

  for (const dev of devices) {
    if (typeof dev.entityId === 'number') seenIds.add(dev.entityId);
    candidates.push(buildCandidateFromLive(dev, dir, vehicleLabel));
  }

  // Keep any entityId that didn't return telemetry so the user still sees it listed as No GPRS time
  for (const eid of entityIds) {
    if (seenIds.has(eid)) continue;
    const pair = dir.byEntityId[String(eid)];
    candidates.push({
      entityId: eid,
      entityName: vehicleLabel,
      trackingCode: pair?.[0] ?? '',
      deviceName: pair?.[1] ?? '',
      gprsTime: 'No GPRS time',
      ageText: 'No telemetry',
      isLive: false,
      gprsEpochMs: 0,
      source: 'intouch_api',
    });
  }

  return sortInTouchCandidates(candidates);
}

// --- Public Vehicle & IMEI Live Lookups ---

export async function lookupVehicleHeadless(
  rawVehicle: string,
  extraImei?: string
): Promise<InTouchLiveStatus> {
  const normVehicle = normalizeVehicle(rawVehicle);
  const normImei = normalizeImei(extraImei);

  if (!normVehicle && !normImei) {
    return {
      found: false,
      isListView: true,
      vehicleNumber: '',
      entityName: '',
      deviceName: '',
      gprsTime: '',
      ageText: '',
      isLive: false,
      message: 'Enter vehicle number',
      candidates: [],
    };
  }

  let dir = await loadEntityDirectory(false);

  const collectIds = (): number[] => {
    const out: number[] = [];
    const pushUnique = (id: number | undefined) => {
      if (typeof id === 'number' && Number.isFinite(id) && !out.includes(id)) {
        out.push(id);
      }
    };
    if (normVehicle) {
      const entry = dir.byNormKey[normVehicle];
      if (Array.isArray(entry)) entry.forEach(pushUnique);
      else pushUnique(entry);
    }
    if (normImei && normImei.length >= 10) {
      pushUnique(dir.byImei[normImei]);
    }
    return out;
  };

  let entityIds = collectIds();
  if (entityIds.length === 0 && Date.now() - dir.updatedAt > ENTITY_MISS_REFRESH_COOLDOWN_MS) {
    dir = await loadEntityDirectory(true);
    entityIds = collectIds();
  }

  if (entityIds.length === 0) {
    return {
      found: false,
      isListView: true,
      vehicleNumber: normVehicle,
      entityName: '',
      deviceName: '',
      gprsTime: '',
      ageText: '',
      isLive: false,
      message: `${normVehicle || normImei} not found in InTouch`,
      candidates: [],
    };
  }

  const candidates = await fetchCandidatesForEntityIds(entityIds, dir, normVehicle || normImei);
  const best = candidates[0];

  return {
    found: true,
    isListView: true,
    vehicleNumber: normVehicle || extractEntityVehicleKey(best.entityName),
    entityName: best.entityName,
    deviceName: best.deviceName,
    trackingCode: best.trackingCode,
    gprsTime: best.gprsTime,
    ageText: best.ageText,
    isLive: best.isLive,
    candidates,
  };
}

export async function lookupImeiHeadless(rawImei: string): Promise<InTouchLiveStatus> {
  return lookupVehicleHeadless('', rawImei);
}
