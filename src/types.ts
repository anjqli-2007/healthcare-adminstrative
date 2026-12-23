import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'overview'
  | 'agent'
  | 'patients'
  | 'appointments'
  | 'billing'
  | 'documents'
  | 'governance';

export type StaffRoleName = 'admin' | 'coordinator' | 'billing' | 'reviewer';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  department: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffRoleRecord {
  uid: string;
  email: string;
  displayName: string;
  role: StaffRoleName;
  assignedBy: string;
  updatedAt?: Timestamp;
}

export type InsuranceStatus = 'pending' | 'verified' | 'incomplete' | 'expired';
export type PatientStatus = 'active' | 'pending_intake' | 'inactive';

export interface PatientRecord {
  id: string;
  ownerId: string;
  mrn: string;
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email?: string;
  preferredLanguage?: string;
  insuranceProvider: string;
  policyNumber?: string;
  groupNumber?: string;
  insuranceStatus: InsuranceStatus;
  status: PatientStatus;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type VisitType = 'New Patient' | 'Follow-Up' | 'Consultation' | 'Diagnostic' | 'Telehealth';
export type AppointmentStatus = 'scheduled' | 'confirmed' | 'rescheduled' | 'completed' | 'cancelled';
export type ReminderStatus = 'unsent' | 'drafted' | 'sent';

export interface AppointmentRecord {
  id: string;
  ownerId: string;
  patientId: string;
  patientName: string;
  department: string;
  providerName: string;
  scheduledDate: string;
  scheduledTime: string;
  visitType: VisitType;
  reason?: string;
  status: AppointmentStatus;
  reminderStatus: ReminderStatus;
  reminderMessage?: string;
  reminderSentAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type BillingCategory =
  | 'Insurance Claim'
  | 'Copay Check'
  | 'Balance Clarification'
  | 'Payment Plan'
  | 'Pre-Authorization';
export type BillingPriority = 'low' | 'medium' | 'high';
export type BillingStatus = 'open' | 'draft_ready' | 'in_review' | 'resolved' | 'escalated';

export interface BillingInquiryRecord {
  id: string;
  ownerId: string;
  patientName: string;
  claimNumber?: string;
  category: BillingCategory;
  amountUsd: number;
  priority: BillingPriority;
  summary: string;
  status: BillingStatus;
  aiDraftResponse?: string;
  staffResponse?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DocumentType =
  | 'Insurance Card'
  | 'Referral Letter'
  | 'Intake Form'
  | 'Billing Invoice'
  | 'Authorization Notice'
  | 'Other';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type DocumentReviewStatus = 'pending_review' | 'verified' | 'rejected';

export interface AdminDocumentRecord {
  id: string;
  ownerId: string;
  patientName?: string;
  fileName: string;
  mimeType?: string;
  docType: DocumentType;
  summary: string;
  extractedFields: Record<string, string>;
  exceptionFlags: string[];
  confidence: ConfidenceLevel;
  reviewStatus: DocumentReviewStatus;
  reviewerNotes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AgentIntent =
  | 'patient_registration'
  | 'appointment_schedule'
  | 'appointment_reschedule'
  | 'appointment_reminder'
  | 'insurance_intake'
  | 'billing_inquiry'
  | 'document_processing';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ApprovalItemRecord {
  id: string;
  ownerId: string;
  intent: AgentIntent;
  riskLevel: 'low' | 'medium' | 'high';
  confidence: ConfidenceLevel;
  rawPrompt: string;
  aiSummary: string;
  proposedAction: Record<string, string>;
  draftReply: string;
  exceptionFlags: string[];
  status: ApprovalStatus;
  decisionNotes?: string;
  reviewedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AiEvaluationRecord {
  id: string;
  ownerId: string;
  approvalItemId: string;
  intent: string;
  accuracyScore: number;
  privacyScore: number;
  clarityScore: number;
  exceptionHandled: boolean;
  evaluatorNotes?: string;
  createdAt?: Timestamp;
}

export interface AuditLogRecord {
  id: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt?: Timestamp;
}

export interface TriageResponse {
  intent: AgentIntent;
  riskLevel: 'low' | 'medium' | 'high';
  confidence: ConfidenceLevel;
  summary: string;
  proposedAction: Record<string, string>;
  exceptionFlags: string[];
  draftReply: string;
  governanceNote: string;
}

export interface DocumentExtractionResponse {
  docType: DocumentType;
  patientName: string;
  summary: string;
  confidence: ConfidenceLevel;
  extractedFields: Record<string, string>;
  exceptionFlags: string[];
}

export interface ReminderDraftResponse {
  subject: string;
  message: string;
  privacyChecklist: string[];
}

export interface BillingDraftResponse {
  draftResponse: string;
  internalNotes: string;
  recommendedStatus: 'draft_ready' | 'in_review' | 'escalated';
  exceptionFlags: string[];
}
