import type { KawardhaDeviceRecord } from '@/types/dispatch';
import { normalizeVehicleNumber } from '@/lib/utils';

export const KAWARDHA_DEVICE_COUNT = 664;

let cachedDevices: KawardhaDeviceRecord[] | null = null;
let loadPromise: Promise<KawardhaDeviceRecord[]> | null = null;

/**
 * Dynamically loads the 664 Kawardha GPS records into a separate Vite chunk
 * so the initial counter shell renders immediately.
 */
export async function loadKawardhaDevices(): Promise<KawardhaDeviceRecord[]> {
  if (cachedDevices) return cachedDevices;
  if (!loadPromise) {
    loadPromise = import('@/data/kawardhaDevices.json').then((mod) => {
      cachedDevices = (mod.default ?? mod) as KawardhaDeviceRecord[];
      return cachedDevices;
    });
  }
  return loadPromise;
}

export function getCachedKawardhaDevices(): KawardhaDeviceRecord[] {
  return cachedDevices ?? [];
}

/**
 * Search Kawardha GPS records from DeviceDataList.xlsx by vehicle number,
 * tracking code (IMEI), or device name.
 */
export function searchKawardhaDevices(
  query: string,
  limit = 8,
  source: KawardhaDeviceRecord[] = cachedDevices ?? []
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
