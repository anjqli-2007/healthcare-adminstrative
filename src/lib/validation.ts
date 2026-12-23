// Volumetric boundaries and regex constants synced verbatim with firebase-blueprint.json
export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const MRN_PATTERN = /^[A-Za-z0-9\-]+$/;

export const LIMITS = {
  id: 128,
  mrn: 32,
  fullName: 120,
  dateOfBirth: 20,
  phone: 40,
  email: 200,
  preferredLanguage: 40,
  insuranceProvider: 120,
  policyNumber: 64,
  groupNumber: 64,
  notes: 1000,
  department: 80,
  providerName: 120,
  scheduledDate: 20,
  scheduledTime: 20,
  reason: 500,
  reminderMessage: 1200,
  reminderSentAt: 40,
  claimNumber: 64,
  billingSummary: 1200,
  aiDraftResponse: 3000,
  staffResponse: 3000,
  fileName: 180,
  mimeType: 80,
  docSummary: 1200,
  reviewerNotes: 800,
  rawPrompt: 2500,
  aiSummary: 1000,
  draftReply: 2500,
  decisionNotes: 800,
  evaluatorNotes: 800,
  auditAction: 100,
  auditEntityType: 60,
  auditDetails: 600,
  mapMaxKeys: 20,
  listMaxItems: 10,
  listItemMaxLen: 240,
} as const;

export function clip(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  const raw = `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
  return raw.slice(0, LIMITS.id);
}

export function sanitizeMrn(raw?: string): string {
  const cleaned = (raw || '').replace(/[^A-Za-z0-9\-]/g, '').slice(0, LIMITS.mrn);
  if (cleaned.length >= 3 && MRN_PATTERN.test(cleaned)) return cleaned;
  const suffix = Math.floor(10000 + Math.random() * 89999);
  return `MRN-${suffix}`;
}

export function sanitizeStringMap(input: Record<string, unknown> | undefined, maxKeys = LIMITS.mapMaxKeys): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  const entries = Object.entries(input).slice(0, maxKeys);
  for (const [k, v] of entries) {
    const cleanKey = k.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 48);
    if (!cleanKey) continue;
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      out[cleanKey] = String(v).trim().slice(0, 300);
    }
  }
  return out;
}

export function sanitizeStringList(input: unknown, maxItems = LIMITS.listMaxItems): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => clip(item, LIMITS.listItemMaxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function formatIntentLabel(intent: string): string {
  const labels: Record<string, string> = {
    patient_registration: 'Patient Registration',
    appointment_schedule: 'Appointment Scheduling',
    appointment_reschedule: 'Appointment Reschedule',
    appointment_reminder: 'Appointment Reminder',
    insurance_intake: 'Insurance Intake',
    billing_inquiry: 'Billing Inquiry',
    document_processing: 'Document Processing',
  };
  return labels[intent] || intent.replace(/_/g, ' ');
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}
