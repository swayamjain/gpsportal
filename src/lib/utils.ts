import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { BatchWindow, Submission, SubmissionCategory } from '@/types/dispatch';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Normalize Indian vehicle registration number: uppercase, strip spaces and hyphens */
export function normalizeVehicleNumber(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '').trim();
}

/** Validate 10-digit Indian mobile number (strips optional +91 or 0 prefix if typed) */
export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidWhatsappNumber(num: string): boolean {
  return /^[6-9]\d{9}$/.test(num);
}

/** Assign batch window based on category and local time (cutoff 14:00) */
export function assignBatchWindow(
  category: SubmissionCategory,
  date: Date = new Date()
): BatchWindow {
  if (category === 'rice_miller') return 'immediate';
  return date.getHours() < 14 ? 'batch_1_2pm' : 'batch_2_6pm';
}

export function formatBatchWindowLabel(window: BatchWindow): string {
  switch (window) {
    case 'immediate':
      return 'Immediate Slip';
    case 'batch_1_2pm':
      return 'Batch 1 · Up to 2:00 PM';
    case 'batch_2_6pm':
      return 'Batch 2 · 2:00 – 6:00 PM';
  }
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** Format date like `17-12-2026` as seen on the DMO letterheads */
export function formatLetterDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
}

export function getLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Build a Set of normalized vehicle numbers logged earlier today */
export function buildTodayVehicleSet(
  submissions: Submission[],
  excludeSubmissionId?: string
): Set<string> {
  const todayKey = getLocalDateKey(new Date());
  const set = new Set<string>();
  for (const sub of submissions) {
    if (excludeSubmissionId && sub.id === excludeSubmissionId) continue;
    if (getLocalDateKey(sub.createdAt) !== todayKey) continue;
    for (const v of sub.vehicles) {
      const norm = normalizeVehicleNumber(v.vehicleNumber);
      if (norm) set.add(norm);
    }
  }
  return set;
}

/** Parse pasted multi-line rows (tab, comma, or pipe separated) */
export function parsePastedVehicleRows(
  rawText: string
): Array<{ vehicleNumber: string; serialNumber: string; deviceName: string }> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Array<{ vehicleNumber: string; serialNumber: string; deviceName: string }> = [];

  for (const line of lines) {
    const parts = line.includes('\t')
      ? line.split('\t')
      : line.includes('|')
        ? line.split('|')
        : line.split(',');

    const cleaned = parts.map((p) => p.trim());
    if (cleaned.length === 0) continue;

    const firstLower = cleaned[0].toLowerCase();
    if (
      firstLower === 'vehicle' ||
      firstLower === 'vehicle number' ||
      firstLower === 's.no' ||
      firstLower === 'sno'
    ) {
      continue;
    }

    let offset = 0;
    if (cleaned.length >= 4 && /^\d+\.?$/.test(cleaned[0])) {
      offset = 1;
    }

    const vehicleNumber = normalizeVehicleNumber(cleaned[offset] ?? '');
    const serialNumber = (cleaned[offset + 1] ?? '').trim();
    const deviceName = (cleaned[offset + 2] ?? '').trim();

    if (vehicleNumber || serialNumber || deviceName) {
      parsed.push({ vehicleNumber, serialNumber, deviceName });
    }
  }

  return parsed;
}

/**
 * Formats the GPS activation message sent to the GPS Provider's WhatsApp Group.
 * NEVER includes Customer/Contact Name.
 */
export function buildProviderGroupMessage(params: {
  category: SubmissionCategory;
  millerId: string;
  createdAt: string;
  vehicles: Array<{ vehicleNumber: string; serialNumber: string; deviceName: string }>;
  batchLabel?: string;
}): string {
  const title =
    params.category === 'rice_miller'
      ? `Markfed GPS Activation — Rice Miller (${params.millerId || 'N/A'})`
      : `Markfed GPS Activation — Truck Owner (${params.batchLabel || 'Batch'})`;

  const idLine =
    params.category === 'rice_miller' && params.millerId
      ? `Miller ID: ${params.millerId}\n`
      : params.millerId
        ? `Transport ID: ${params.millerId}\n`
        : '';

  const vehicleLines = params.vehicles
    .map(
      (v, idx) =>
        `${idx + 1}. ${v.vehicleNumber} | IMEI: ${v.serialNumber} | Device: ${v.deviceName}`
    )
    .join('\n');

  return `${title}\n${idLine}Date: ${formatLetterDate(params.createdAt)}\nVehicles (${params.vehicles.length}):\n${vehicleLines}\n\nPlease activate/integrate for Markfed KMS.`;
}

/** Opens WhatsApp chat/group picker with the activation message ready to send to the GPS Provider group */
export function buildProviderGroupShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** Optional customer callback WhatsApp link (for internal use in Master Log only) */
export function buildCustomerCallbackUrl(submission: Submission): string {
  const phone = normalizeWhatsappNumber(submission.whatsappNumber);
  const lines = submission.vehicles.map((v, i) => `${i + 1}. ${v.vehicleNumber}`).join('\n');
  const text = `Namaste,\nYour GPS activation for ${submission.vehicles.length} vehicle(s) has been processed:\n${lines}`;
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
}
