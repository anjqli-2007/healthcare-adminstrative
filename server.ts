import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '8mb' }));

// Read Firebase projectId from provisioned config without exposing secrets
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = raw.projectId || '';
  } catch {
    firebaseProjectId = '';
  }
}

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface VerifiedStaffUser {
  uid: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      staffUser?: VerifiedStaffUser;
    }
  }
}

async function requireVerifiedAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  if (!firebaseProjectId) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authentication token.' });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    if (typeof payload.sub !== 'string' || !payload.sub) {
      res.status(401).json({ error: 'Invalid token subject.' });
      return;
    }

    if (payload.email_verified !== true || typeof payload.email !== 'string') {
      res.status(403).json({ error: 'Verified staff email is required.' });
      return;
    }

    req.staffUser = { uid: payload.sub, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function handleGeminiError(err: unknown, res: express.Response): void {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
    res.status(502).json({
      error: 'The AI service rejected the API key. Please check Settings > Secrets in AI Studio.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    res.status(429).json({
      error: 'AI request quota reached. Please retry shortly or verify your billing-enabled API key in Settings > Secrets.',
    });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }
  res.status(500).json({ error: `AI processing error: ${message.slice(0, 240)}` });
}

function parseJsonSafe<T>(text: string | undefined, fallbackError: string): T {
  const trimmed = (text ?? '').trim();
  if (!trimmed) {
    throw new Error(fallbackError);
  }
  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

// Validation schemas
const triageSchema = z.object({
  message: z.string().min(4).max(2500),
  contextPatients: z
    .array(
      z.object({
        id: z.string().max(128),
        fullName: z.string().max(120),
        mrn: z.string().max(32),
        insuranceProvider: z.string().max(120),
        insuranceStatus: z.string().max(32),
      }),
    )
    .max(20)
    .optional(),
  contextAppointments: z
    .array(
      z.object({
        id: z.string().max(128),
        patientName: z.string().max(120),
        scheduledDate: z.string().max(20),
        scheduledTime: z.string().max(20),
        providerName: z.string().max(120),
        status: z.string().max(32),
      }),
    )
    .max(20)
    .optional(),
});

const extractDocSchema = z.object({
  fileName: z.string().min(1).max(180),
  mimeType: z.string().max(80).optional(),
  base64Data: z.string().max(5_800_000).optional(),
  rawText: z.string().max(12000).optional(),
});

const reminderSchema = z.object({
  patientName: z.string().min(2).max(120),
  department: z.string().min(2).max(80),
  providerName: z.string().min(2).max(120),
  scheduledDate: z.string().min(4).max(20),
  scheduledTime: z.string().min(2).max(20),
  visitType: z.string().max(60),
  channel: z.enum(['sms', 'email']),
  preferredLanguage: z.string().max(40).optional(),
});

const billingSchema = z.object({
  patientName: z.string().min(2).max(120),
  claimNumber: z.string().max(64).optional(),
  category: z.string().max(60),
  amountUsd: z.number().min(0).max(1_000_000),
  priority: z.enum(['low', 'medium', 'high']),
  summary: z.string().min(3).max(1200),
  insuranceProvider: z.string().max(120).optional(),
});

const ALLOWED_MULTIMODAL_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

// 1. Primary AI Administrative Automation Triage Agent
app.post('/api/agent/triage', requireVerifiedAuth, async (req, res) => {
  const parsed = triageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid triage request payload.' });
    return;
  }

  const { message, contextPatients = [], contextAppointments = [] } = parsed.data;
  const todayIso = new Date().toISOString().slice(0, 10);

  const contextBlock = [
    `Current date: ${todayIso}`,
    contextPatients.length > 0
      ? `Existing patients (name | MRN | insurer | status): ${contextPatients
          .map((p) => `${p.fullName} | ${p.mrn} | ${p.insuranceProvider} | ${p.insuranceStatus} | id=${p.id}`)
          .join('; ')}`
      : 'Existing patients: none provided.',
    contextAppointments.length > 0
      ? `Existing appointments: ${contextAppointments
          .map((a) => `${a.patientName} on ${a.scheduledDate} at ${a.scheduledTime} with ${a.providerName} (${a.status}) | id=${a.id}`)
          .join('; ')}`
      : 'Existing appointments: none provided.',
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are MediAdmin AI, a cautious healthcare administrative automation assistant. ' +
        'You ONLY handle administrative operations (patient registration, scheduling, rescheduling, reminders, insurance collection, billing inquiries, document processing). ' +
        'Never provide medical advice or diagnoses. If the message describes urgent clinical symptoms (chest pain, shortness of breath, bleeding, emergency), add an immediate clinical escalation flag advising staff to contact clinical triage or emergency services. ' +
        'Always minimize PHI exposure in drafted replies. Never invent missing dates of birth, policy numbers, or claim IDs—flag missing required data in exceptionFlags. ' +
        'Set riskLevel to high for billing disputes > $500, urgent clinical keywords, missing critical identity data, or policy/insurance exceptions; medium for rescheduling, insurance changes, or new registrations with minor omissions; low for routine complete confirmations or reminders.',
      input: `${contextBlock}\n\nIncoming administrative request:\n${message}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            intent: {
              type: 'string',
              enum: [
                'patient_registration',
                'appointment_schedule',
                'appointment_reschedule',
                'appointment_reminder',
                'insurance_intake',
                'billing_inquiry',
                'document_processing',
              ],
            },
            riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
            confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
            summary: { type: 'string' },
            proposedAction: {
              type: 'object',
              properties: {
                actionTitle: { type: 'string' },
                patientName: { type: 'string' },
                dateOfBirth: { type: 'string' },
                phone: { type: 'string' },
                email: { type: 'string' },
                insuranceProvider: { type: 'string' },
                policyNumber: { type: 'string' },
                groupNumber: { type: 'string' },
                department: { type: 'string' },
                providerName: { type: 'string' },
                scheduledDate: { type: 'string' },
                scheduledTime: { type: 'string' },
                visitType: { type: 'string' },
                claimNumber: { type: 'string' },
                category: { type: 'string' },
                amountUsd: { type: 'string' },
                reason: { type: 'string' },
                targetAppointmentId: { type: 'string' },
                targetPatientId: { type: 'string' },
              },
              required: ['actionTitle', 'patientName'],
            },
            exceptionFlags: {
              type: 'array',
              items: { type: 'string' },
            },
            draftReply: { type: 'string' },
            governanceNote: { type: 'string' },
          },
          required: [
            'intent',
            'riskLevel',
            'confidence',
            'summary',
            'proposedAction',
            'exceptionFlags',
            'draftReply',
            'governanceNote',
          ],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'The AI agent returned an empty triage response.',
    );
    res.json(result);
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 2. Multimodal Administrative Document Extraction
app.post('/api/agent/extract-document', requireVerifiedAuth, async (req, res) => {
  const parsed = extractDocSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document payload.' });
    return;
  }

  const { fileName, mimeType = 'text/plain', base64Data, rawText } = parsed.data;
  if (!base64Data && (!rawText || rawText.trim().length < 5)) {
    res.status(400).json({ error: 'Please upload an image/PDF or paste document text.' });
    return;
  }

  try {
    const promptText =
      `Analyze this healthcare administrative document (file: ${fileName}). ` +
      'Classify docType, extract key administrative fields without fabricating missing values, ' +
      'list any completeness/expiration/legibility issues in exceptionFlags, and produce a brief operational summary. ' +
      'Never include diagnoses in the summary.';

    const input =
      base64Data && ALLOWED_MULTIMODAL_TYPES.has(mimeType)
        ? [
            {
              type: mimeType === 'application/pdf' ? ('document' as const) : ('image' as const),
              mime_type: mimeType,
              data: base64Data,
            },
            { type: 'text' as const, text: promptText },
          ]
        : `${promptText}\n\nDocument text:\n${(rawText || '').slice(0, 10000)}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a careful healthcare administrative document extraction assistant. Extract only what is visibly present. Mark missing, blurred, expired, or inconsistent items inside exceptionFlags.',
      input,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            docType: {
              type: 'string',
              enum: [
                'Insurance Card',
                'Referral Letter',
                'Intake Form',
                'Billing Invoice',
                'Authorization Notice',
                'Other',
              ],
            },
            patientName: { type: 'string' },
            summary: { type: 'string' },
            confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
            extractedFields: {
              type: 'object',
              properties: {
                memberName: { type: 'string' },
                memberId: { type: 'string' },
                policyNumber: { type: 'string' },
                groupNumber: { type: 'string' },
                insurerName: { type: 'string' },
                planType: { type: 'string' },
                effectiveDate: { type: 'string' },
                providerName: { type: 'string' },
                serviceDate: { type: 'string' },
                amountDue: { type: 'string' },
                invoiceNumber: { type: 'string' },
                authorizationCode: { type: 'string' },
              },
            },
            exceptionFlags: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['docType', 'patientName', 'summary', 'confidence', 'extractedFields', 'exceptionFlags'],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'The AI agent returned an empty extraction result.',
    );
    res.json(result);
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 3. Privacy-Safe Appointment Reminder Composer
app.post('/api/agent/compose-reminder', requireVerifiedAuth, async (req, res) => {
  const parsed = reminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reminder payload.' });
    return;
  }

  const data = parsed.data;
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You compose polite, privacy-safe healthcare appointment reminders. ' +
        'NEVER disclose medical diagnoses, test names, medications, or sensitive clinical reasons in reminders. ' +
        'Keep SMS reminders concise (under 300 characters) and email reminders clear with arrival/rescheduling guidance.',
      input:
        `Channel: ${data.channel}\n` +
        `Language: ${data.preferredLanguage || 'English'}\n` +
        `Patient: ${data.patientName}\n` +
        `Department: ${data.department}\n` +
        `Provider: ${data.providerName}\n` +
        `Date: ${data.scheduledDate}\n` +
        `Time: ${data.scheduledTime}\n` +
        `Visit Type: ${data.visitType}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            subject: { type: 'string' },
            message: { type: 'string' },
            privacyChecklist: { type: 'array', items: { type: 'string' } },
          },
          required: ['subject', 'message', 'privacyChecklist'],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'The AI agent returned an empty reminder draft.',
    );
    res.json(result);
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// 4. Billing Inquiry Response Drafter
app.post('/api/agent/billing-response', requireVerifiedAuth, async (req, res) => {
  const parsed = billingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid billing inquiry payload.' });
    return;
  }

  const data = parsed.data;
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You draft courteous, accurate, policy-aligned healthcare billing inquiry responses for staff review. ' +
        'Do not make binding coverage guarantees or waive balances autonomously. Recommend escalation for claims or disputes over $500 or missing claim IDs.',
      input:
        `Patient: ${data.patientName}\n` +
        `Claim Number: ${data.claimNumber || 'Not provided'}\n` +
        `Insurance Provider: ${data.insuranceProvider || 'On file'}\n` +
        `Category: ${data.category}\n` +
        `Amount (USD): ${data.amountUsd.toFixed(2)}\n` +
        `Priority: ${data.priority}\n` +
        `Inquiry Summary: ${data.summary}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            draftResponse: { type: 'string' },
            internalNotes: { type: 'string' },
            recommendedStatus: {
              type: 'string',
              enum: ['draft_ready', 'in_review', 'escalated'],
            },
            exceptionFlags: { type: 'array', items: { type: 'string' } },
          },
          required: ['draftResponse', 'internalNotes', 'recommendedStatus', 'exceptionFlags'],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'The AI agent returned an empty billing draft.',
    );
    res.json(result);
  } catch (err) {
    handleGeminiError(err, res);
  }
});

// Health endpoint (lightweight, no secrets)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediAdmin AI server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
