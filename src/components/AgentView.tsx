import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { runAgentTriage } from '../lib/api';
import { createApprovalItem } from '../lib/firestoreService';
import { formatIntentLabel } from '../lib/validation';
import type {
  AppointmentRecord,
  PatientRecord,
  TriageResponse,
} from '../types';
import { ConfidenceText, RiskText } from './StatusText';

interface AgentViewProps {
  user: User;
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  onQueued: () => void;
  onNotify: (msg: string) => void;
}

const EXAMPLE_PROMPTS = [
  {
    label: 'New Registration + Insurance',
    text: 'Please register new patient Jordan Rivera, DOB 1991-06-14, phone (555) 391-4420, email jordan.rivera@example.org. Insurance is Cigna PPO, policy number CGN-440192, group GRP-809.',
  },
  {
    label: 'Appointment Scheduling',
    text: 'Can we book a Follow-Up cardiology visit for Elena Alvarez with Dr. David Okafor on 2026-12-28 at 11:00 AM?',
  },
  {
    label: 'High-Risk Billing Dispute',
    text: 'Patient Marcus Holloway disputes an invoice of $780.00 under claim CLM-2026-9120. He believes pre-authorization was already approved.',
  },
  {
    label: 'Clinical Symptom Exception Test',
    text: 'Hello, I need to reschedule my appointment and also I am having severe chest pain and shortness of breath right now.',
  },
];

export function AgentView({
  user,
  patients,
  appointments,
  onQueued,
  onNotify,
}: AgentViewProps) {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [queuing, setQueuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TriageResponse | null>(null);
  const [editedReply, setEditedReply] = useState('');
  const [queuedSuccess, setQueuedSuccess] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setLoading(true);
    setError(null);
    setQueuedSuccess(false);
    try {
      const response = await runAgentTriage({
        message: message.trim(),
        contextPatients: patients.slice(0, 15).map((p) => ({
          id: p.id,
          fullName: p.fullName,
          mrn: p.mrn,
          insuranceProvider: p.insuranceProvider,
          insuranceStatus: p.insuranceStatus,
        })),
        contextAppointments: appointments.slice(0, 15).map((a) => ({
          id: a.id,
          patientName: a.patientName,
          scheduledDate: a.scheduledDate,
          scheduledTime: a.scheduledTime,
          providerName: a.providerName,
          status: a.status,
        })),
      });
      setResult(response);
      setEditedReply(response.draftReply);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze request.');
    } finally {
      setLoading(false);
    }
  };

  const handleQueueApproval = async () => {
    if (!result) return;
    setQueuing(true);
    setError(null);
    try {
      await createApprovalItem(user, {
        intent: result.intent,
        riskLevel: result.riskLevel,
        confidence: result.confidence,
        rawPrompt: message.trim(),
        aiSummary: result.summary,
        proposedAction: result.proposedAction,
        draftReply: editedReply,
        exceptionFlags: result.exceptionFlags,
      });
      setQueuedSuccess(true);
      onNotify('Action queued for human approval.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save approval item.');
    } finally {
      setQueuing(false);
    }
  };

  const actionEntries = result
    ? Object.entries(result.proposedAction || {}).filter(
        ([, val]) => val !== undefined && val !== null && String(val).trim() !== '',
      )
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          AI Administrative Agent
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit incoming patient messages, intake notes, scheduling requests, or billing questions.
          Proposals are structured and routed through human supervision before updating records.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Composer */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Incoming Request</h2>
            <p className="text-xs text-slate-500 mt-1">
              Provide administrative context. Avoid pasting unnecessary sensitive clinical details.
            </p>
          </div>

          <form onSubmit={handleAnalyze} className="space-y-4">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={7}
              maxLength={2500}
              placeholder="Paste a patient registration email, rescheduling request, insurance update, or billing inquiry..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
            />
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="tabular-nums">{message.length} / 2,500 chars</span>
              <button
                type="submit"
                disabled={loading || message.trim().length < 4}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                {loading ? 'Analyzing...' : 'Analyze Request'}
              </button>
            </div>
          </form>

          <div className="pt-4 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-2.5">Try a sample scenario</p>
            <div className="space-y-1.5">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setMessage(ex.text);
                    setError(null);
                    setQueuedSuccess(false);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium">{ex.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
              {error}
            </div>
          )}
        </section>

        {/* Right: Structured AI Output & Governance Panel */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {!result && !loading && (
            <div className="py-16 text-center max-w-md mx-auto">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-900">
                Controlled AI Triage Output
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Analyze a request to inspect classified intent, extracted administrative fields,
                risk assessment, exception flags, and a privacy-safe drafted response before sending
                it to the approval queue.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-16 space-y-4">
              <div className="h-4 bg-slate-100 rounded w-1/3 animate-pulse" />
              <div className="h-3 bg-slate-100 rounded w-5/6 animate-pulse" />
              <div className="h-24 bg-slate-100 rounded w-full animate-pulse" />
              <div className="h-20 bg-slate-100 rounded w-full animate-pulse" />
            </div>
          )}

          {result && !loading && (
            <div className="space-y-6">
              {/* Top Metadata Line (Zero-Pill!) */}
              <div className="pb-4 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                  <span className="font-semibold text-teal-700">
                    {formatIntentLabel(result.intent)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <RiskText level={result.riskLevel} />
                  <span aria-hidden="true">·</span>
                  <ConfidenceText level={result.confidence} />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {result.proposedAction?.actionTitle || formatIntentLabel(result.intent)}
                </h2>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">{result.summary}</p>
              </div>

              {/* Exception Flags */}
              {result.exceptionFlags.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 mb-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Exceptions & Governance Flags</span>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-900 list-disc list-inside">
                    {result.exceptionFlags.map((flag, idx) => (
                      <li key={idx}>{flag}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Extracted Structured Fields */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-2.5">
                  Extracted Administrative Fields
                </h3>
                <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                  {actionEntries.map(([key, val]) => (
                    <div key={key} className="flex flex-col py-1.5 border-b border-slate-100">
                      <dt className="text-xs text-slate-500">
                        {key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                      </dt>
                      <dd className="text-slate-900 font-medium break-words">{String(val)}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Editable Draft Staff Reply */}
              <div>
                <label
                  htmlFor="agent-draft-reply"
                  className="block text-xs font-semibold text-slate-500 mb-2"
                >
                  Drafted Staff Reply (Review & Edit Before Approval)
                </label>
                <textarea
                  id="agent-draft-reply"
                  value={editedReply}
                  onChange={(e) => setEditedReply(e.target.value)}
                  rows={4}
                  maxLength={2500}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
                <p className="text-xs text-slate-500 mt-1.5">{result.governanceNote}</p>
              </div>

              {/* Queue Action */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                {queuedSuccess ? (
                  <>
                    <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Queued for supervisor review</span>
                    </div>
                    <button
                      type="button"
                      onClick={onQueued}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Open Approval Queue
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-xs text-slate-500">
                      No patient or billing record is modified until approved.
                    </span>
                    <button
                      type="button"
                      onClick={handleQueueApproval}
                      disabled={queuing}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      {queuing ? 'Saving...' : 'Queue for Human Approval'}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
