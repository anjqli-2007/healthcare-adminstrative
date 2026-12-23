import { auth } from '../firebase';
import type {
  BillingDraftResponse,
  DocumentExtractionResponse,
  ReminderDraftResponse,
  TriageResponse,
} from '../types';

async function postAuthed<T>(url: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to run AI administrative workflows.');
  }
  const token = await user.getIdToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Request failed (${res.status}).`);
  }
  return payload;
}

export function runAgentTriage(input: {
  message: string;
  contextPatients?: Array<{
    id: string;
    fullName: string;
    mrn: string;
    insuranceProvider: string;
    insuranceStatus: string;
  }>;
  contextAppointments?: Array<{
    id: string;
    patientName: string;
    scheduledDate: string;
    scheduledTime: string;
    providerName: string;
    status: string;
  }>;
}): Promise<TriageResponse> {
  return postAuthed<TriageResponse>('/api/agent/triage', input);
}

export function runDocumentExtraction(input: {
  fileName: string;
  mimeType?: string;
  base64Data?: string;
  rawText?: string;
}): Promise<DocumentExtractionResponse> {
  return postAuthed<DocumentExtractionResponse>('/api/agent/extract-document', input);
}

export function runReminderComposer(input: {
  patientName: string;
  department: string;
  providerName: string;
  scheduledDate: string;
  scheduledTime: string;
  visitType: string;
  channel: 'sms' | 'email';
  preferredLanguage?: string;
}): Promise<ReminderDraftResponse> {
  return postAuthed<ReminderDraftResponse>('/api/agent/compose-reminder', input);
}

export function runBillingDraft(input: {
  patientName: string;
  claimNumber?: string;
  category: string;
  amountUsd: number;
  priority: 'low' | 'medium' | 'high';
  summary: string;
  insuranceProvider?: string;
}): Promise<BillingDraftResponse> {
  return postAuthed<BillingDraftResponse>('/api/agent/billing-response', input);
}
