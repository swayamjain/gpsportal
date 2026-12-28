import type {
  DispatchDataStore,
  KawardhaDeviceRecord,
  MillProfile,
  PaymentStatus,
  PortalSettings,
  Submission,
  SubmissionStatus,
} from '@/types/dispatch';
import { DEFAULT_SETTINGS } from '@/services/storageService';
import { normalizeVehicleNumber } from '@/lib/utils';

export function isFirebaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY &&
      import.meta.env.VITE_FIREBASE_PROJECT_ID &&
      import.meta.env.VITE_FIREBASE_APP_ID
  );
}

const WORKSPACE_ID =
  (import.meta.env.VITE_WORKSPACE_ID as string | undefined)?.trim() || 'kawardha-counter';

/** Firestore rejects `undefined` values anywhere in `setDoc` / `updateDoc` payloads. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

async function getFirebaseContext() {
  const [{ initializeApp, getApps }, { getFirestore }, { getAuth }] = await Promise.all([
    import('firebase/app'),
    import('firebase/firestore'),
    import('firebase/auth'),
  ]);

  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    });

  return {
    db: getFirestore(app),
    auth: getAuth(app),
  };
}

export async function getFirebaseAuthState(): Promise<{
  uid: string | null;
  email: string | null;
}> {
  const { auth } = await getFirebaseContext();
  const { onAuthStateChanged } = await import('firebase/auth');
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve({ uid: user?.uid ?? null, email: user?.email ?? null });
    });
  });
}

export async function signInFirebaseCounter(email: string, password: string): Promise<void> {
  const { auth } = await getFirebaseContext();
  const { signInWithEmailAndPassword } = await import('firebase/auth');
  await signInWithEmailAndPassword(auth, email, password);
}

export async function signOutFirebaseCounter(): Promise<void> {
  const { auth } = await getFirebaseContext();
  const { signOut } = await import('firebase/auth');
  await signOut(auth);
}

export interface IntouchCloudCredentials {
  username: string;
  password: string;
  updatedAt?: string;
}

export async function getIntouchCredentialsFromFirestore(): Promise<IntouchCloudCredentials | null> {
  const { db } = await getFirebaseContext();
  const { doc, getDoc } = await import('firebase/firestore');
  const snap = await getDoc(doc(db, 'workspaces', WORKSPACE_ID, 'meta', 'intouch'));
  if (!snap.exists()) return null;
  const data = snap.data() as Partial<IntouchCloudCredentials>;
  if (!data?.username || !data?.password) return null;
  return {
    username: data.username,
    password: data.password,
    updatedAt: data.updatedAt,
  };
}

export async function saveIntouchCredentialsToFirestore(
  username: string,
  password: string
): Promise<IntouchCloudCredentials> {
  const { db } = await getFirebaseContext();
  const { doc, setDoc } = await import('firebase/firestore');
  const clean: IntouchCloudCredentials = {
    username: username.trim(),
    password,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'meta', 'intouch'), clean);
  return clean;
}

/**
 * Free Firebase Spark Plan adapter (Firestore + Auth).
 * Compressed letterhead images (< 250 KB) live directly inside Firestore docs,
 * avoiding paid Firebase Storage (Blaze plan) requirements.
 */
export function createFirestoreDispatchStore(): DispatchDataStore {
  return {
    async listMillProfiles(): Promise<MillProfile[]> {
      const { db } = await getFirebaseContext();
      const { collection, getDocs, orderBy, query } = await import('firebase/firestore');
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', WORKSPACE_ID, 'mills'),
          orderBy('createdAt', 'desc')
        )
      );
      return snap.docs.map((d) => d.data() as MillProfile);
    },

    async saveMillProfile(profile: MillProfile): Promise<MillProfile> {
      const { db } = await getFirebaseContext();
      const { doc, setDoc } = await import('firebase/firestore');
      const clean = stripUndefined(profile);
      await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'mills', clean.id), clean);
      return clean;
    },

    async deleteMillProfile(id: string): Promise<void> {
      const { db } = await getFirebaseContext();
      const { deleteDoc, doc } = await import('firebase/firestore');
      await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, 'mills', id));
    },

    async listSubmissions(): Promise<Submission[]> {
      const { db } = await getFirebaseContext();
      const { collection, getDocs, orderBy, query } = await import('firebase/firestore');
      const snap = await getDocs(
        query(
          collection(db, 'workspaces', WORKSPACE_ID, 'submissions'),
          orderBy('createdAt', 'desc')
        )
      );
      return snap.docs.map((d) => d.data() as Submission);
    },

    async saveSubmission(submission: Submission): Promise<Submission> {
      const { db } = await getFirebaseContext();
      const { doc, setDoc } = await import('firebase/firestore');
      const clean = stripUndefined(submission);
      await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'submissions', clean.id), clean);
      return clean;
    },

    async updateSubmissionStatus(id: string, status: SubmissionStatus): Promise<void> {
      const { db } = await getFirebaseContext();
      const { doc, updateDoc } = await import('firebase/firestore');
      await updateDoc(doc(db, 'workspaces', WORKSPACE_ID, 'submissions', id), { status });
    },

    async updateSubmissionPayment(id: string, paymentStatus: PaymentStatus): Promise<void> {
      const { db } = await getFirebaseContext();
      const { doc, updateDoc } = await import('firebase/firestore');
      await updateDoc(
        doc(db, 'workspaces', WORKSPACE_ID, 'submissions', id),
        stripUndefined({
          paymentStatus,
          ...(paymentStatus === 'paid' ? { paidAt: new Date().toISOString() } : {}),
        })
      );
    },

    async updateSubmissionsStatus(ids: string[], status: SubmissionStatus): Promise<void> {
      const { db } = await getFirebaseContext();
      const { doc, writeBatch } = await import('firebase/firestore');
      for (let i = 0; i < ids.length; i += 450) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + 450)) {
          batch.update(doc(db, 'workspaces', WORKSPACE_ID, 'submissions', id), { status });
        }
        await batch.commit();
      }
    },

    async deleteSubmission(id: string): Promise<void> {
      const { db } = await getFirebaseContext();
      const { deleteDoc, doc } = await import('firebase/firestore');
      await deleteDoc(doc(db, 'workspaces', WORKSPACE_ID, 'submissions', id));
    },

    async listCustomDevices(): Promise<KawardhaDeviceRecord[]> {
      const { db } = await getFirebaseContext();
      const { collection, getDocs } = await import('firebase/firestore');
      const snap = await getDocs(collection(db, 'workspaces', WORKSPACE_ID, 'devices'));
      return snap.docs.map((d) => d.data() as KawardhaDeviceRecord);
    },

    async upsertDevices(devices: KawardhaDeviceRecord[]): Promise<void> {
      if (devices.length === 0) return;
      const { db } = await getFirebaseContext();
      const { doc, writeBatch } = await import('firebase/firestore');
      for (let i = 0; i < devices.length; i += 450) {
        const batch = writeBatch(db);
        for (const dev of devices.slice(i, i + 450)) {
          const veh = normalizeVehicleNumber(dev.vehicleNumber);
          const imei = dev.trackingCode.trim().toUpperCase();
          const docId = (imei || veh || dev.id).replace(/[/#?]+/g, '_');
          const clean = stripUndefined({ ...dev, vehicleNumber: veh });
          batch.set(doc(db, 'workspaces', WORKSPACE_ID, 'devices', docId), clean);
        }
        await batch.commit();
      }
    },

    async getSettings(): Promise<PortalSettings> {
      const { db } = await getFirebaseContext();
      const { doc, getDoc } = await import('firebase/firestore');
      const snap = await getDoc(doc(db, 'workspaces', WORKSPACE_ID, 'meta', 'settings'));
      if (!snap.exists()) return DEFAULT_SETTINGS;
      return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<PortalSettings>) };
    },

    async saveSettings(settings: PortalSettings): Promise<PortalSettings> {
      const { db } = await getFirebaseContext();
      const { doc, setDoc } = await import('firebase/firestore');
      const clean = stripUndefined(settings);
      await setDoc(doc(db, 'workspaces', WORKSPACE_ID, 'meta', 'settings'), clean);
      return clean;
    },

    async clearAll(): Promise<void> {
      const [mills, subs, customDevs] = await Promise.all([
        this.listMillProfiles(),
        this.listSubmissions(),
        this.listCustomDevices(),
      ]);
      const { db } = await getFirebaseContext();
      const { doc, writeBatch } = await import('firebase/firestore');
      const refs = [
        ...mills.map((m) => doc(db, 'workspaces', WORKSPACE_ID, 'mills', m.id)),
        ...subs.map((s) => doc(db, 'workspaces', WORKSPACE_ID, 'submissions', s.id)),
        ...customDevs.map((d) => {
          const key = (d.trackingCode.trim().toUpperCase() || normalizeVehicleNumber(d.vehicleNumber) || d.id).replace(/[/#?]+/g, '_');
          return doc(db, 'workspaces', WORKSPACE_ID, 'devices', key);
        }),
      ];
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(db);
        for (const ref of refs.slice(i, i + 450)) {
          batch.delete(ref);
        }
        await batch.commit();
      }
    },
  };
}
