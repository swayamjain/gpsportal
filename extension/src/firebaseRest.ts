// MV3-compliant Firebase Auth + Firestore REST client (zero remote scripts)

export interface AuthSession {
  email: string;
  localId: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  workspaceId: string;
}

const STORAGE_AUTH_KEY = 'gps_ext_auth_session_v1';

type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export function toFirestoreValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((v) => toFirestoreValue(v)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDoc<T>(doc: { fields?: Record<string, FsValue> }): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out as T;
}

export function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export async function getStoredSession(): Promise<AuthSession | null> {
  const res = await chrome.storage.local.get(STORAGE_AUTH_KEY);
  return (res[STORAGE_AUTH_KEY] as AuthSession | undefined) ?? null;
}

export async function saveStoredSession(session: AuthSession | null): Promise<void> {
  if (!session) {
    await chrome.storage.local.remove(STORAGE_AUTH_KEY);
  } else {
    await chrome.storage.local.set({ [STORAGE_AUTH_KEY]: session });
  }
}

export async function signInWithEmailPassword(
  apiKey: string,
  email: string,
  password: string
): Promise<AuthSession> {
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const data = (await resp.json()) as {
    email?: string;
    localId?: string;
    idToken?: string;
    refreshToken?: string;
    expiresIn?: string;
    error?: { message?: string };
  };
  if (!resp.ok || !data.idToken || !data.refreshToken) {
    throw new Error(data.error?.message || 'Firebase sign-in failed');
  }
  const session: AuthSession = {
    email: data.email || email,
    localId: data.localId || '',
    idToken: data.idToken,
    refreshToken: data.refreshToken,
    expiresAt: Date.now() + (Number(data.expiresIn || 3600) - 120) * 1000,
  };
  await saveStoredSession(session);
  return session;
}

export async function ensureFreshToken(apiKey: string): Promise<AuthSession> {
  const current = await getStoredSession();
  if (!current) {
    throw new Error('Not signed in. Click the extension icon in your browser toolbar to sign in.');
  }
  if (Date.now() < current.expiresAt) {
    return current;
  }
  const resp = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: current.refreshToken,
      }).toString(),
    }
  );
  const data = (await resp.json()) as {
    id_token?: string;
    refresh_token?: string;
    expires_in?: string;
    error?: { message?: string };
  };
  if (!resp.ok || !data.id_token) {
    await saveStoredSession(null);
    throw new Error(data.error?.message || 'Session expired. Please sign in again.');
  }
  const updated: AuthSession = {
    ...current,
    idToken: data.id_token,
    refreshToken: data.refresh_token || current.refreshToken,
    expiresAt: Date.now() + (Number(data.expires_in || 3600) - 120) * 1000,
  };
  await saveStoredSession(updated);
  return updated;
}

export async function firestoreListCollection<T>(
  cfg: FirebaseConfig,
  subpath: string
): Promise<T[]> {
  const session = await ensureFreshToken(cfg.apiKey);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/workspaces/${cfg.workspaceId}/${subpath}?pageSize=300`;
  const results: T[] = [];
  let pageToken = '';

  do {
    const url = pageToken ? `${baseUrl}&pageToken=${encodeURIComponent(pageToken)}` : baseUrl;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${session.idToken}` },
    });
    const data = (await resp.json()) as {
      documents?: Array<{ fields?: Record<string, FsValue> }>;
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!resp.ok) {
      throw new Error(data.error?.message || `Firestore read failed (${resp.status})`);
    }
    for (const d of data.documents ?? []) {
      results.push(decodeFirestoreDoc<T>(d));
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return results;
}

export async function firestoreGetDoc<T>(
  cfg: FirebaseConfig,
  docPath: string
): Promise<T | null> {
  const session = await ensureFreshToken(cfg.apiKey);
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/workspaces/${cfg.workspaceId}/${docPath}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${session.idToken}` },
  });
  if (resp.status === 404) return null;
  const data = (await resp.json()) as {
    fields?: Record<string, FsValue>;
    error?: { message?: string };
  };
  if (!resp.ok) {
    throw new Error(data.error?.message || `Firestore read failed (${resp.status})`);
  }
  return decodeFirestoreDoc<T>(data);
}

export async function firestoreSetDoc(
  cfg: FirebaseConfig,
  docPath: string,
  payload: Record<string, unknown>
): Promise<void> {
  const session = await ensureFreshToken(cfg.apiKey);
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/workspaces/${cfg.workspaceId}/${docPath}`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${session.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodeFirestoreFields(payload) }),
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message || `Firestore write failed (${resp.status})`);
  }
}
