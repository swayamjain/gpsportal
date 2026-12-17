import type { KawardhaDeviceRecord } from '@/types/dispatch';
import { normalizeVehicleNumber } from '@/lib/utils';

export const KAWARDHA_BASE_DEVICE_COUNT = 664;

let cachedBaseDevices: KawardhaDeviceRecord[] | null = null;
let loadPromise: Promise<KawardhaDeviceRecord[]> | null = null;

/**
 * Dynamically loads the 664 Kawardha GPS records into a separate Vite chunk
 * so the initial counter shell renders immediately.
 */
export async function loadKawardhaBaseDevices(): Promise<KawardhaDeviceRecord[]> {
  if (cachedBaseDevices) return cachedBaseDevices;
  if (!loadPromise) {
    loadPromise = import('@/data/kawardhaDevices.json').then((mod) => {
      cachedBaseDevices = (mod.default ?? mod) as KawardhaDeviceRecord[];
      return cachedBaseDevices;
    });
  }
  return loadPromise;
}

/**
 * Merges base Excel records with live Firestore/local overrides.
 * Custom overrides replace any stale base entry matching the same trackingCode (shifted GPS)
 * or the same vehicleNumber (new GPS installed on an enrolled vehicle).
 */
export function mergeKawardhaDevices(
  base: KawardhaDeviceRecord[],
  customOverrides: KawardhaDeviceRecord[]
): KawardhaDeviceRecord[] {
  if (customOverrides.length === 0) return base;

  const sortedCustom = [...customOverrides].sort((a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || '')
  );

  const dedupedCustom: KawardhaDeviceRecord[] = [];
  const overriddenVehicles = new Set<string>();
  const overriddenImeis = new Set<string>();

  for (const rec of sortedCustom) {
    const veh = normalizeVehicleNumber(rec.vehicleNumber);
    const imei = rec.trackingCode.trim().toUpperCase();
    if ((veh && overriddenVehicles.has(veh)) || (imei && overriddenImeis.has(imei))) {
      continue;
    }
    if (veh) overriddenVehicles.add(veh);
    if (imei) overriddenImeis.add(imei);
    dedupedCustom.push({ ...rec, vehicleNumber: veh });
  }

  const remainingBase = base.filter((b) => {
    const veh = normalizeVehicleNumber(b.vehicleNumber);
    const imei = b.trackingCode.trim().toUpperCase();
    if (veh && overriddenVehicles.has(veh)) return false;
    if (imei && overriddenImeis.has(imei)) return false;
    return true;
  });

  return [...dedupedCustom, ...remainingBase];
}

/**
 * Search Kawardha GPS records by vehicle number, tracking code (IMEI), or device name.
 */
export function searchKawardhaDevices(
  query: string,
  limit = 8,
  source: KawardhaDeviceRecord[] = cachedBaseDevices ?? []
): KawardhaDeviceRecord[] {
  const raw = query.trim().toUpperCase();
  if (!raw || source.length === 0) return [];
  const norm = normalizeVehicleNumber(raw);

  const exactOrPrefix: KawardhaDeviceRecord[] = [];
  const partial: KawardhaDeviceRecord[] = [];

  for (const rec of source) {
    const veh = rec.vehicleNumber;
    const track = rec.trackingCode.toUpperCase();
    const dev = rec.deviceName.toUpperCase();

    if (veh.startsWith(norm) || track.startsWith(raw) || dev.startsWith(raw)) {
      exactOrPrefix.push(rec);
    } else if (
      (norm.length >= 2 && veh.includes(norm)) ||
      (raw.length >= 3 && (track.includes(raw) || dev.includes(raw)))
    ) {
      partial.push(rec);
    }

    if (exactOrPrefix.length >= limit) break;
  }

  return [...exactOrPrefix, ...partial].slice(0, limit);
}
