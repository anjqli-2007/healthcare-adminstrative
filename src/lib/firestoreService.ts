import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminDocumentRecord,
  AgentIntent,
  AppointmentRecord,
  AppointmentStatus,
  ApprovalItemRecord,
  BillingCategory,
  BillingInquiryRecord,
  BillingPriority,
  BillingStatus,
  ConfidenceLevel,
  DocumentReviewStatus,
  DocumentType,
  InsuranceStatus,
  PatientRecord,
  PatientStatus,
  StaffRoleName,
  VisitType,
} from '../types';
import {
  clip,
  LIMITS,
  sanitizeId,
  sanitizeMrn,
  sanitizeStringList,
  sanitizeStringMap,
} from './validation';

// -------------------------------------------------------------------------
// User Profile & Audit Logging
// -------------------------------------------------------------------------
export async function ensureUserProfile(user: User): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clip(user.displayName || user.email?.split('@')[0] || 'Staff Member', 120),
        email: clip(user.email || '', LIMITS.email),
        photoURL: clip(user.photoURL || '', 600),
        department: 'Patient Access & Operations',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function logAuditEvent(
  user: User,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
  ownerIdOverride?: string,
): Promise<void> {
  const id = sanitizeId('log');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      id,
      ownerId: ownerIdOverride || user.uid,
      actorUid: user.uid,
      actorEmail: clip(user.email || '', LIMITS.email),
      action: clip(action, LIMITS.auditAction),
      entityType: clip(entityType, LIMITS.auditEntityType),
      entityId: clip(entityId, LIMITS.id),
      details: clip(details, LIMITS.auditDetails),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// -------------------------------------------------------------------------
// Patients & Insurance
// -------------------------------------------------------------------------
export async function createPatient(
  user: User,
  data: {
    mrn?: string;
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
  },
): Promise<string> {
  const id = sanitizeId('pat');
  const payload = {
    id,
    ownerId: user.uid,
    mrn: sanitizeMrn(data.mrn),
    fullName: clip(data.fullName, LIMITS.fullName),
    dateOfBirth: clip(data.dateOfBirth, LIMITS.dateOfBirth),
    phone: clip(data.phone, LIMITS.phone),
    email: clip(data.email || '', LIMITS.email),
    preferredLanguage: clip(data.preferredLanguage || 'English', LIMITS.preferredLanguage),
    insuranceProvider: clip(data.insuranceProvider || 'Pending Collection', LIMITS.insuranceProvider),
    policyNumber: clip(data.policyNumber || '', LIMITS.policyNumber),
    groupNumber: clip(data.groupNumber || '', LIMITS.groupNumber),
    insuranceStatus: data.insuranceStatus,
    status: data.status,
    notes: clip(data.notes || '', LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'patients', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${id}`);
  }
  await logAuditEvent(user, 'Patient Registered', 'patient', id, `Registered ${payload.fullName} (${payload.mrn}).`);
  return id;
}

export async function updatePatient(
  user: User,
  patient: PatientRecord,
  patch: Partial<{
    fullName: string;
    dateOfBirth: string;
    phone: string;
    email: string;
    preferredLanguage: string;
    insuranceProvider: string;
    policyNumber: string;
    groupNumber: string;
    insuranceStatus: InsuranceStatus;
    status: PatientStatus;
    notes: string;
  }>,
): Promise<void> {
  const ref = doc(db, 'patients', patient.id);
  const next: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.fullName !== undefined) next.fullName = clip(patch.fullName, LIMITS.fullName);
  if (patch.dateOfBirth !== undefined) next.dateOfBirth = clip(patch.dateOfBirth, LIMITS.dateOfBirth);
  if (patch.phone !== undefined) next.phone = clip(patch.phone, LIMITS.phone);
  if (patch.email !== undefined) next.email = clip(patch.email, LIMITS.email);
  if (patch.preferredLanguage !== undefined) next.preferredLanguage = clip(patch.preferredLanguage, LIMITS.preferredLanguage);
  if (patch.insuranceProvider !== undefined) next.insuranceProvider = clip(patch.insuranceProvider, LIMITS.insuranceProvider);
  if (patch.policyNumber !== undefined) next.policyNumber = clip(patch.policyNumber, LIMITS.policyNumber);
  if (patch.groupNumber !== undefined) next.groupNumber = clip(patch.groupNumber, LIMITS.groupNumber);
  if (patch.insuranceStatus !== undefined) next.insuranceStatus = patch.insuranceStatus;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.notes !== undefined) next.notes = clip(patch.notes, LIMITS.notes);

  try {
    await updateDoc(ref, next);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `patients/${patient.id}`);
  }
  await logAuditEvent(
    user,
    'Patient Record Updated',
    'patient',
    patient.id,
    `Updated ${patient.fullName} (insurance: ${patch.insuranceStatus || patient.insuranceStatus}).`,
  );
}

export async function removePatient(user: User, patient: PatientRecord): Promise<void> {
  try {
    await deleteDoc(doc(db, 'patients', patient.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `patients/${patient.id}`);
  }
  await logAuditEvent(user, 'Patient Removed', 'patient', patient.id, `Removed ${patient.fullName} (${patient.mrn}).`);
}

// -------------------------------------------------------------------------
// Appointments & Reminders
// -------------------------------------------------------------------------
export async function createAppointment(
  user: User,
  data: {
    patientId: string;
    patientName: string;
    department: string;
    providerName: string;
    scheduledDate: string;
    scheduledTime: string;
    visitType: VisitType;
    reason?: string;
    status?: AppointmentStatus;
  },
): Promise<string> {
  const id = sanitizeId('apt');
  try {
    await setDoc(doc(db, 'appointments', id), {
      id,
      ownerId: user.uid,
      patientId: clip(data.patientId, LIMITS.id),
      patientName: clip(data.patientName, LIMITS.fullName),
      department: clip(data.department, LIMITS.department),
      providerName: clip(data.providerName, LIMITS.providerName),
      scheduledDate: clip(data.scheduledDate, LIMITS.scheduledDate),
      scheduledTime: clip(data.scheduledTime, LIMITS.scheduledTime),
      visitType: data.visitType,
      reason: clip(data.reason || '', LIMITS.reason),
      status: data.status || 'scheduled',
      reminderStatus: 'unsent',
      reminderMessage: '',
      reminderSentAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${id}`);
  }
  await logAuditEvent(
    user,
    'Appointment Scheduled',
    'appointment',
    id,
    `Scheduled ${data.patientName} with ${data.providerName} on ${data.scheduledDate} at ${data.scheduledTime}.`,
  );
  return id;
}

export async function updateAppointmentDetails(
  user: User,
  apt: AppointmentRecord,
  patch: Partial<{
    scheduledDate: string;
    scheduledTime: string;
    department: string;
    providerName: string;
    visitType: VisitType;
    reason: string;
    status: AppointmentStatus;
  }>,
): Promise<void> {
  const next: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.scheduledDate !== undefined) next.scheduledDate = clip(patch.scheduledDate, LIMITS.scheduledDate);
  if (patch.scheduledTime !== undefined) next.scheduledTime = clip(patch.scheduledTime, LIMITS.scheduledTime);
  if (patch.department !== undefined) next.department = clip(patch.department, LIMITS.department);
  if (patch.providerName !== undefined) next.providerName = clip(patch.providerName, LIMITS.providerName);
  if (patch.visitType !== undefined) next.visitType = patch.visitType;
  if (patch.reason !== undefined) next.reason = clip(patch.reason, LIMITS.reason);
  if (patch.status !== undefined) next.status = patch.status;

  try {
    await updateDoc(doc(db, 'appointments', apt.id), next);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${apt.id}`);
  }
  await logAuditEvent(
    user,
    'Appointment Updated',
    'appointment',
    apt.id,
    `${apt.patientName} status=${patch.status || apt.status}, date=${patch.scheduledDate || apt.scheduledDate}.`,
  );
}

export async function saveAppointmentReminder(
  user: User,
  apt: AppointmentRecord,
  reminderStatus: 'drafted' | 'sent',
  reminderMessage: string,
): Promise<void> {
  const sentAt = reminderStatus === 'sent' ? new Date().toISOString().slice(0, 16).replace('T', ' ') : '';
  try {
    await updateDoc(doc(db, 'appointments', apt.id), {
      reminderStatus,
      reminderMessage: clip(reminderMessage, LIMITS.reminderMessage),
      reminderSentAt: sentAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${apt.id}`);
  }
  await logAuditEvent(
    user,
    reminderStatus === 'sent' ? 'Reminder Logged Sent' : 'Reminder Draft Saved',
    'appointment',
    apt.id,
    `Privacy-safe reminder ${reminderStatus} for ${apt.patientName}.`,
  );
}

// -------------------------------------------------------------------------
// Billing Inquiries
// -------------------------------------------------------------------------
export async function createBillingInquiry(
  user: User,
  data: {
    patientName: string;
    claimNumber?: string;
    category: BillingCategory;
    amountUsd: number;
    priority: BillingPriority;
    summary: string;
    status?: BillingStatus;
    aiDraftResponse?: string;
  },
): Promise<string> {
  const id = sanitizeId('bil');
  const amount = Math.min(Math.max(Number(data.amountUsd) || 0, 0), 1_000_000);
  try {
    await setDoc(doc(db, 'billingInquiries', id), {
      id,
      ownerId: user.uid,
      patientName: clip(data.patientName, LIMITS.fullName),
      claimNumber: clip(data.claimNumber || '', LIMITS.claimNumber),
      category: data.category,
      amountUsd: amount,
      priority: data.priority,
      summary: clip(data.summary, LIMITS.billingSummary),
      status: data.status || 'open',
      aiDraftResponse: clip(data.aiDraftResponse || '', LIMITS.aiDraftResponse),
      staffResponse: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `billingInquiries/${id}`);
  }
  await logAuditEvent(
    user,
    'Billing Inquiry Created',
    'billing',
    id,
    `${data.category} for ${data.patientName} ($${amount.toFixed(2)}).`,
  );
  return id;
}

export async function updateBillingInquiry(
  user: User,
  inq: BillingInquiryRecord,
  patch: Partial<{
    claimNumber: string;
    category: BillingCategory;
    amountUsd: number;
    priority: BillingPriority;
    summary: string;
    status: BillingStatus;
    aiDraftResponse: string;
    staffResponse: string;
  }>,
): Promise<void> {
  const next: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.claimNumber !== undefined) next.claimNumber = clip(patch.claimNumber, LIMITS.claimNumber);
  if (patch.category !== undefined) next.category = patch.category;
  if (patch.amountUsd !== undefined) next.amountUsd = Math.min(Math.max(Number(patch.amountUsd) || 0, 0), 1_000_000);
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.summary !== undefined) next.summary = clip(patch.summary, LIMITS.billingSummary);
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.aiDraftResponse !== undefined) next.aiDraftResponse = clip(patch.aiDraftResponse, LIMITS.aiDraftResponse);
  if (patch.staffResponse !== undefined) next.staffResponse = clip(patch.staffResponse, LIMITS.staffResponse);

  try {
    await updateDoc(doc(db, 'billingInquiries', inq.id), next);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `billingInquiries/${inq.id}`);
  }
  await logAuditEvent(
    user,
    'Billing Inquiry Updated',
    'billing',
    inq.id,
    `${inq.patientName} billing status set to ${patch.status || inq.status}.`,
  );
}

// -------------------------------------------------------------------------
// Administrative Documents (Metadata only — never raw blobs)
// -------------------------------------------------------------------------
export async function createDocumentRecord(
  user: User,
  data: {
    patientName?: string;
    fileName: string;
    mimeType?: string;
    docType: DocumentType;
    summary: string;
    extractedFields: Record<string, unknown>;
    exceptionFlags: string[];
    confidence: ConfidenceLevel;
  },
): Promise<string> {
  const id = sanitizeId('doc');
  try {
    await setDoc(doc(db, 'documents', id), {
      id,
      ownerId: user.uid,
      patientName: clip(data.patientName || '', LIMITS.fullName),
      fileName: clip(data.fileName, LIMITS.fileName),
      mimeType: clip(data.mimeType || 'text/plain', LIMITS.mimeType),
      docType: data.docType,
      summary: clip(data.summary, LIMITS.docSummary),
      extractedFields: sanitizeStringMap(data.extractedFields),
      exceptionFlags: sanitizeStringList(data.exceptionFlags),
      confidence: data.confidence,
      reviewStatus: 'pending_review',
      reviewerNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
  }
  await logAuditEvent(
    user,
    'Document Processed',
    'document',
    id,
    `Extracted ${data.docType} from ${clip(data.fileName, 80)}.`,
  );
  return id;
}

export async function reviewDocumentRecord(
  user: User,
  docRec: AdminDocumentRecord,
  reviewStatus: DocumentReviewStatus,
  reviewerNotes: string,
  patientName?: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'documents', docRec.id), {
      patientName: clip(patientName ?? docRec.patientName ?? '', LIMITS.fullName),
      docType: docRec.docType,
      reviewStatus,
      reviewerNotes: clip(reviewerNotes, LIMITS.reviewerNotes),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `documents/${docRec.id}`);
  }
  await logAuditEvent(
    user,
    `Document ${reviewStatus === 'verified' ? 'Verified' : 'Flagged'}`,
    'document',
    docRec.id,
    `${docRec.fileName} marked ${reviewStatus}.`,
  );
}

// -------------------------------------------------------------------------
// AI Approval Queue (Human-in-the-Loop Governance)
// -------------------------------------------------------------------------
export async function createApprovalItem(
  user: User,
  data: {
    intent: AgentIntent;
    riskLevel: 'low' | 'medium' | 'high';
    confidence: ConfidenceLevel;
    rawPrompt: string;
    aiSummary: string;
    proposedAction: Record<string, unknown>;
    draftReply: string;
    exceptionFlags: string[];
  },
): Promise<string> {
  const id = sanitizeId('apr');
  try {
    await setDoc(doc(db, 'approvalQueue', id), {
      id,
      ownerId: user.uid,
      intent: data.intent,
      riskLevel: data.riskLevel,
      confidence: data.confidence,
      rawPrompt: clip(data.rawPrompt, LIMITS.rawPrompt),
      aiSummary: clip(data.aiSummary, LIMITS.aiSummary),
      proposedAction: sanitizeStringMap(data.proposedAction),
      draftReply: clip(data.draftReply, LIMITS.draftReply),
      exceptionFlags: sanitizeStringList(data.exceptionFlags),
      status: 'pending',
      decisionNotes: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `approvalQueue/${id}`);
  }
  await logAuditEvent(
    user,
    'AI Action Queued',
    'approval',
    id,
    `Queued ${data.intent.replace(/_/g, ' ')} (${data.riskLevel} risk) for human review.`,
  );
  return id;
}

export async function decideApprovalItem(
  user: User,
  item: ApprovalItemRecord,
  decision: 'approved' | 'rejected',
  decisionNotes: string,
  editedDraftReply: string,
  patients: PatientRecord[],
): Promise<string> {
  const ref = doc(db, 'approvalQueue', item.id);
  try {
    await updateDoc(ref, {
      status: decision,
      decisionNotes: clip(decisionNotes, LIMITS.decisionNotes),
      reviewedBy: clip(user.email || user.uid, LIMITS.email),
      draftReply: clip(editedDraftReply, LIMITS.draftReply),
      proposedAction: sanitizeStringMap(item.proposedAction),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `approvalQueue/${item.id}`);
  }

  let executionSummary = `Decision recorded: ${decision}.`;

  // Execute approved domain action under human supervision
  if (decision === 'approved') {
    const p = item.proposedAction || {};
    const name = p.patientName || 'New Patient';

    if (item.intent === 'patient_registration' || item.intent === 'insurance_intake') {
      const existingMatch = patients.find(
        (pt) =>
          (p.targetPatientId && pt.id === p.targetPatientId) ||
          pt.fullName.toLowerCase() === name.toLowerCase(),
      );
      if (existingMatch && item.intent === 'insurance_intake') {
        await updatePatient(user, existingMatch, {
          insuranceProvider: p.insuranceProvider || existingMatch.insuranceProvider,
          policyNumber: p.policyNumber || existingMatch.policyNumber || '',
          groupNumber: p.groupNumber || existingMatch.groupNumber || '',
          insuranceStatus: p.policyNumber ? 'verified' : 'pending',
        });
        executionSummary = `Approved & updated insurance for ${existingMatch.fullName}.`;
      } else {
        const newId = await createPatient(user, {
          fullName: name,
          dateOfBirth: p.dateOfBirth || 'Pending DOB',
          phone: p.phone || 'Pending Phone',
          email: p.email || '',
          insuranceProvider: p.insuranceProvider || 'Pending Collection',
          policyNumber: p.policyNumber || '',
          groupNumber: p.groupNumber || '',
          insuranceStatus: p.policyNumber ? 'pending' : 'incomplete',
          status: p.dateOfBirth ? 'active' : 'pending_intake',
          notes: `Created via approved AI workflow (${item.id}).`,
        });
        executionSummary = `Approved & registered patient ${name} (${newId}).`;
      }
    } else if (item.intent === 'appointment_schedule') {
      let patientId = p.targetPatientId || patients.find((pt) => pt.fullName.toLowerCase() === name.toLowerCase())?.id;
      if (!patientId) {
        patientId = await createPatient(user, {
          fullName: name,
          dateOfBirth: p.dateOfBirth || 'Pending DOB',
          phone: p.phone || 'Pending Phone',
          insuranceProvider: p.insuranceProvider || 'Pending Collection',
          insuranceStatus: 'pending',
          status: 'pending_intake',
          notes: `Auto-registered from approved scheduling action (${item.id}).`,
        });
      }
      const visitRaw = p.visitType || 'Consultation';
      const allowedVisits: VisitType[] = ['New Patient', 'Follow-Up', 'Consultation', 'Diagnostic', 'Telehealth'];
      const visitType: VisitType = allowedVisits.includes(visitRaw as VisitType) ? (visitRaw as VisitType) : 'Consultation';
      await createAppointment(user, {
        patientId,
        patientName: name,
        department: p.department || 'General Medicine',
        providerName: p.providerName || 'Dr. Hannah Chen',
        scheduledDate: p.scheduledDate || new Date().toISOString().slice(0, 10),
        scheduledTime: p.scheduledTime || '10:30 AM',
        visitType,
        reason: p.reason || item.aiSummary,
        status: 'scheduled',
      });
      executionSummary = `Approved & scheduled appointment for ${name}.`;
    } else if (item.intent === 'billing_inquiry') {
      const catRaw = p.category || 'Insurance Claim';
      const allowedCats: BillingCategory[] = [
        'Insurance Claim',
        'Copay Check',
        'Balance Clarification',
        'Payment Plan',
        'Pre-Authorization',
      ];
      const category: BillingCategory = allowedCats.includes(catRaw as BillingCategory)
        ? (catRaw as BillingCategory)
        : 'Insurance Claim';
      const amount = Number(String(p.amountUsd || '0').replace(/[^0-9.]/g, '')) || 0;
      await createBillingInquiry(user, {
        patientName: name,
        claimNumber: p.claimNumber || '',
        category,
        amountUsd: amount,
        priority: item.riskLevel,
        summary: item.aiSummary,
        status: 'draft_ready',
        aiDraftResponse: editedDraftReply,
      });
      executionSummary = `Approved & logged billing inquiry for ${name}.`;
    }
  }

  await logAuditEvent(
    user,
    decision === 'approved' ? 'AI Action Approved' : 'AI Action Rejected',
    'approval',
    item.id,
    executionSummary,
  );
  return executionSummary;
}

// -------------------------------------------------------------------------
// AI Performance & Governance Evaluations
// -------------------------------------------------------------------------
export async function createAiEvaluation(
  user: User,
  data: {
    approvalItemId: string;
    intent: string;
    accuracyScore: number;
    privacyScore: number;
    clarityScore: number;
    exceptionHandled: boolean;
    evaluatorNotes: string;
  },
): Promise<void> {
  const id = sanitizeId('evl');
  try {
    await setDoc(doc(db, 'aiEvaluations', id), {
      id,
      ownerId: user.uid,
      approvalItemId: data.approvalItemId,
      intent: clip(data.intent, 64),
      accuracyScore: Math.min(Math.max(Number(data.accuracyScore), 1), 5),
      privacyScore: Math.min(Math.max(Number(data.privacyScore), 1), 5),
      clarityScore: Math.min(Math.max(Number(data.clarityScore), 1), 5),
      exceptionHandled: Boolean(data.exceptionHandled),
      evaluatorNotes: clip(data.evaluatorNotes, LIMITS.evaluatorNotes),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `aiEvaluations/${id}`);
  }
  await logAuditEvent(
    user,
    'AI Evaluation Recorded',
    'evaluation',
    id,
    `Scored ${data.intent.replace(/_/g, ' ')} (Acc ${data.accuracyScore}/5, Privacy ${data.privacyScore}/5).`,
  );
}

// -------------------------------------------------------------------------
// Admin-only Staff Role Assignment
// -------------------------------------------------------------------------
export async function assignStaffRole(
  adminUser: User,
  target: { uid: string; email: string; displayName: string; role: StaffRoleName },
): Promise<void> {
  try {
    await setDoc(doc(db, 'staffRoles', target.uid), {
      uid: target.uid,
      email: clip(target.email, LIMITS.email),
      displayName: clip(target.displayName, LIMITS.fullName),
      role: target.role,
      assignedBy: adminUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffRoles/${target.uid}`);
  }
  await logAuditEvent(
    adminUser,
    'Staff Role Updated',
    'role',
    target.uid,
    `Assigned role "${target.role}" to ${target.email}.`,
  );
}

// -------------------------------------------------------------------------
// Explicit One-Time Sample Data Seeding (<= 10 documents total)
// -------------------------------------------------------------------------
export async function loadSampleWorkspaceData(user: User): Promise<boolean> {
  const metaRef = doc(db, 'workspaceMeta', user.uid);
  const existingMeta = await getDoc(metaRef).catch(() => null);
  if (existingMeta?.exists() && existingMeta.data()?.sampleDataLoaded) {
    return false;
  }

  const batch = writeBatch(db);
  const uid = user.uid;
  const suffix = uid.slice(0, 6).replace(/[^a-zA-Z0-9]/g, 'x');
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const p1Id = `pat-sample-1-${suffix}`;
  const p2Id = `pat-sample-2-${suffix}`;
  const p3Id = `pat-sample-3-${suffix}`;

  batch.set(doc(db, 'patients', p1Id), {
    id: p1Id,
    ownerId: uid,
    mrn: 'MRN-48210',
    fullName: 'Elena Alvarez',
    dateOfBirth: '1986-04-12',
    phone: '(555) 234-8910',
    email: 'elena.alvarez@example.org',
    preferredLanguage: 'English',
    insuranceProvider: 'BlueCross Shield PPO',
    policyNumber: 'BCB-9920418',
    groupNumber: 'GRP-442',
    insuranceStatus: 'verified',
    status: 'active',
    notes: 'Routine primary care intake completed.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'patients', p2Id), {
    id: p2Id,
    ownerId: uid,
    mrn: 'MRN-48219',
    fullName: 'Marcus Holloway',
    dateOfBirth: '1972-11-03',
    phone: '(555) 641-2204',
    email: 'm.holloway@example.org',
    preferredLanguage: 'English',
    insuranceProvider: 'Aetna Choice POS',
    policyNumber: 'AET-7731094',
    groupNumber: 'GRP-118',
    insuranceStatus: 'pending',
    status: 'active',
    notes: 'Updated group ID submitted; awaiting card verification.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'patients', p3Id), {
    id: p3Id,
    ownerId: uid,
    mrn: 'MRN-48227',
    fullName: 'Priya Nair',
    dateOfBirth: '1994-07-29',
    phone: '(555) 782-0041',
    email: 'priya.nair@example.org',
    preferredLanguage: 'English',
    insuranceProvider: 'UnitedHealthcare Open',
    policyNumber: '',
    groupNumber: '',
    insuranceStatus: 'incomplete',
    status: 'pending_intake',
    notes: 'Missing policy number on intake portal submission.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const a1Id = `apt-sample-1-${suffix}`;
  const a2Id = `apt-sample-2-${suffix}`;

  batch.set(doc(db, 'appointments', a1Id), {
    id: a1Id,
    ownerId: uid,
    patientId: p1Id,
    patientName: 'Elena Alvarez',
    department: 'Cardiology',
    providerName: 'Dr. David Okafor',
    scheduledDate: today,
    scheduledTime: '10:30 AM',
    visitType: 'Follow-Up',
    reason: 'Annual follow-up consultation.',
    status: 'confirmed',
    reminderStatus: 'sent',
    reminderMessage: 'Reminder: You have a scheduled Cardiology visit with Dr. David Okafor today at 10:30 AM. Please arrive 15 minutes early.',
    reminderSentAt: `${today} 08:00`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'appointments', a2Id), {
    id: a2Id,
    ownerId: uid,
    patientId: p2Id,
    patientName: 'Marcus Holloway',
    department: 'Internal Medicine',
    providerName: 'Dr. Hannah Chen',
    scheduledDate: tomorrow,
    scheduledTime: '02:00 PM',
    visitType: 'Consultation',
    reason: 'Requested afternoon slot for routine consultation.',
    status: 'scheduled',
    reminderStatus: 'unsent',
    reminderMessage: '',
    reminderSentAt: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const b1Id = `bil-sample-1-${suffix}`;
  const b2Id = `bil-sample-2-${suffix}`;

  batch.set(doc(db, 'billingInquiries', b1Id), {
    id: b1Id,
    ownerId: uid,
    patientName: 'Elena Alvarez',
    claimNumber: 'CLM-2026-8834',
    category: 'Insurance Claim',
    amountUsd: 640.0,
    priority: 'high',
    summary: 'Patient asking why out-of-network coinsurance was applied to an in-network diagnostic visit.',
    status: 'in_review',
    aiDraftResponse: '',
    staffResponse: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'billingInquiries', b2Id), {
    id: b2Id,
    ownerId: uid,
    patientName: 'Marcus Holloway',
    claimNumber: 'CLM-2026-8901',
    category: 'Copay Check',
    amountUsd: 45.0,
    priority: 'low',
    summary: 'Confirm specialist copay amount prior to next clinic visit.',
    status: 'open',
    aiDraftResponse: '',
    staffResponse: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const d1Id = `doc-sample-1-${suffix}`;
  batch.set(doc(db, 'documents', d1Id), {
    id: d1Id,
    ownerId: uid,
    patientName: 'Elena Alvarez',
    fileName: 'bluecross_ppo_card_front.png',
    mimeType: 'image/png',
    docType: 'Insurance Card',
    summary: 'Active BlueCross Shield PPO subscriber card with legible member and group IDs.',
    extractedFields: {
      memberName: 'Elena Alvarez',
      policyNumber: 'BCB-9920418',
      groupNumber: 'GRP-442',
      insurerName: 'BlueCross Shield PPO',
      planType: 'PPO',
    },
    exceptionFlags: ['Verify back of card for claims mailing address'],
    confidence: 'high',
    reviewStatus: 'pending_review',
    reviewerNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const q1Id = `apr-sample-1-${suffix}`;
  batch.set(doc(db, 'approvalQueue', q1Id), {
    id: q1Id,
    ownerId: uid,
    intent: 'appointment_schedule',
    riskLevel: 'medium',
    confidence: 'high',
    rawPrompt: 'Hi, Priya Nair would like to schedule a New Patient visit in Family Medicine next Tuesday morning with Dr. Maya Patel.',
    aiSummary: 'Schedule New Patient Family Medicine visit for Priya Nair with Dr. Maya Patel; insurance policy ID is still incomplete.',
    proposedAction: {
      actionTitle: 'Schedule New Patient Appointment',
      patientName: 'Priya Nair',
      department: 'Family Medicine',
      providerName: 'Dr. Maya Patel',
      scheduledDate: tomorrow,
      scheduledTime: '09:30 AM',
      visitType: 'New Patient',
      targetPatientId: p3Id,
    },
    draftReply: 'Hello Priya, we have received your request for a New Patient visit in Family Medicine. Our coordinator is confirming your appointment time and will request your insurance policy ID prior to check-in.',
    exceptionFlags: ['Insurance policy number missing on file'],
    status: 'pending',
    decisionNotes: '',
    reviewedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(metaRef, {
    ownerId: uid,
    sampleDataLoaded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspaceMeta/sampleSeed');
  }
  return true;
}
