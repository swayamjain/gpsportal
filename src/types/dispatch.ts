export type SubmissionCategory = 'rice_miller' | 'truck_owner';

export type BatchWindow = 'immediate' | 'batch_1_2pm' | 'batch_2_6pm';

export type SubmissionStatus = 'pending' | 'printed' | 'sent';

export type PaymentStatus = 'paid' | 'unpaid';

export type LetterheadMode = 'header_banner' | 'full_page';

export interface KawardhaDeviceRecord {
  id: string;
  vehicleNumber: string;
  entityName: string;
  deviceName: string;
  deviceType: string;
  trackingCode: string;
  expiryDate: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface MillProfile {
  id: string;
  millName: string;
  millerId: string;
  letterheadImageDataUrl: string;
  letterheadFooterDataUrl?: string;
  letterheadMode: LetterheadMode;
  topMarginMm: number;
  letterheadHasSignature?: boolean;
  defaultContactName: string;
  defaultWhatsapp: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface VehicleRow {
  id: string;
  vehicleNumber: string;
  serialNumber: string;
  deviceName: string;
  /** Optional per-vehicle payment status (falls back to Submission.paymentStatus for legacy rows) */
  paymentStatus?: PaymentStatus;
}

export interface Submission {
  id: string;
  category: SubmissionCategory;
  /** INTERNAL ONLY — never rendered on printed letterhead, PNG export, or PDF output */
  customerName: string;
  whatsappNumber: string;
  millProfileId: string | null;
  millNameSnapshot?: string;
  millerId: string;
  ratePerVehicle: number;
  totalAmount: number;
  batchWindow: BatchWindow;
  status: SubmissionStatus;
  paymentStatus?: PaymentStatus;
  paidAt?: string;
  createdAt: string;
  vehicles: VehicleRow[];
  isDemo?: boolean;
}

export interface PortalSettings {
  riceMillerRate: number;
  truckOwnerRate: number;
  truckOwnerLetterheadUrl: string;
  truckOwnerFooterUrl: string;
  truckOwnerLetterheadMode: LetterheadMode;
  truckOwnerTopMarginMm: number;
  truckOwnerLetterheadHasSignature: boolean;
  truckOwnerDefaultIdLabel: string;
  gpsProviderGroupName: string;
  dmoOfficeLine1: string;
  dmoOfficeLine2: string;
  dmoSubject: string;
  gpsProviderName: string;
}

export interface FlattenedBatchRow {
  serialIndex: number;
  submissionId: string;
  vehicleId: string;
  vehicleNumber: string;
  serialNumber: string;
  deviceName: string;
  /** Shown only in the counter UI; stripped automatically when printing */
  internalCustomerName: string;
  whatsappNumber: string;
  status: SubmissionStatus;
  paymentStatus?: PaymentStatus;
  createdAt: string;
}

export interface DispatchDataStore {
  listMillProfiles(): Promise<MillProfile[]>;
  saveMillProfile(profile: MillProfile): Promise<MillProfile>;
  deleteMillProfile(id: string): Promise<void>;
  listSubmissions(): Promise<Submission[]>;
  saveSubmission(submission: Submission): Promise<Submission>;
  updateSubmissionStatus(id: string, status: SubmissionStatus): Promise<void>;
  updateSubmissionPayment(id: string, paymentStatus: PaymentStatus): Promise<void>;
  updateSubmissionsStatus(ids: string[], status: SubmissionStatus): Promise<void>;
  deleteSubmission(id: string): Promise<void>;
  listCustomDevices(): Promise<KawardhaDeviceRecord[]>;
  upsertDevices(devices: KawardhaDeviceRecord[]): Promise<void>;
  getSettings(): Promise<PortalSettings>;
  saveSettings(settings: PortalSettings): Promise<PortalSettings>;
  clearAll(): Promise<void>;
}
