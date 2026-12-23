import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Layers,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  assignStaffRole,
  createAiEvaluation,
  decideApprovalItem,
} from '../lib/firestoreService';
import { formatIntentLabel } from '../lib/validation';
import type {
  AiEvaluationRecord,
  ApprovalItemRecord,
  AuditLogRecord,
  PatientRecord,
  StaffRoleName,
  StaffRoleRecord,
  UserProfile,
} from '../types';
import { ConfidenceText, RiskText, StatusText } from './StatusText';

interface GovernanceViewProps {
  user: User;
  isAdmin: boolean;
  approvals: ApprovalItemRecord[];
  patients: PatientRecord[];
  evaluations: AiEvaluationRecord[];
  auditLogs: AuditLogRecord[];
  staffUsers: UserProfile[];
  staffRoles: StaffRoleRecord[];
  onNotify: (msg: string) => void;
}

type SubTab = 'approvals' | 'evaluations' | 'audit' | 'architecture';

const ARCHITECTURE_LAYERS = [
  {
    layer: '01. Staff Dashboard (Frontend)',
    stack: 'React 19 · TypeScript · Tailwind CSS',
    responsibility:
      'Collects administrative inputs, renders live operational queues, enforces field-length guards, and presents exception flags for human review.',
    security: 'Never holds API keys; attaches Firebase ID tokens on API calls.',
  },
  {
    layer: '02. API & AI Agent Layer',
    stack: 'Express · Gemini Interactions API',
    responsibility:
      'Performs structured intent classification, entity extraction, document OCR/parsing, privacy-safe reminder drafting, and billing response generation.',
    security: 'Verifies Firebase JWTs via Google JWKS; stateless store: false calls; server-only GEMINI_API_KEY.',
  },
  {
    layer: '03. Persistent Data Layer',
    stack: 'Cloud Firestore (Enterprise)',
    responsibility:
      'Stores patients, appointments, billing inquiries, extracted document metadata, pending approval items, quality evaluations, and append-only audit logs.',
    security: 'Zero-trust rules enforce schema validation, size bounds, immutable fields, and owner/admin scoping.',
  },
  {
    layer: '04. Identity & RBAC Layer',
    stack: 'Firebase Authentication (Google)',
    responsibility:
      'Authenticates verified staff accounts and separates privileged admin governance from standard coordinator workspaces.',
    security: 'No self-assigned roles; email_verified enforced across rules and backend routes.',
  },
  {
    layer: '05. Human-in-the-Loop Governance',
    stack: 'Approval Queue · Rubric Evaluations',
    responsibility:
      'Prevents autonomous mutation of clinical-admin records, locks terminal statuses, and captures real evaluator accuracy, privacy, and clarity ratings.',
    security: 'Every approval, rejection, and role update creates an immutable audit log record.',
  },
];

export function GovernanceView({
  user,
  isAdmin,
  approvals,
  patients,
  evaluations,
  auditLogs,
  staffUsers,
  staffRoles,
  onNotify,
}: GovernanceViewProps) {
  const [tab, setTab] = useState<SubTab>('approvals');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [selected, setSelected] = useState<ApprovalItemRecord | null>(null);
  const [editedReply, setEditedReply] = useState('');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Evaluation form state
  const [evalTargetId, setEvalTargetId] = useState('');
  const [accScore, setAccScore] = useState(5);
  const [privScore, setPrivScore] = useState(5);
  const [clarityScore, setClarityScore] = useState(4);
  const [exceptionHandled, setExceptionHandled] = useState(true);
  const [evalNotes, setEvalNotes] = useState('');

  const filteredApprovals = approvals.filter((a) =>
    statusFilter === 'all' ? true : a.status === statusFilter,
  );

  const openApproval = (item: ApprovalItemRecord) => {
    setSelected(item);
    setEditedReply(item.draftReply);
    setDecisionNotes(item.decisionNotes || '');
    setError(null);
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const msg = await decideApprovalItem(
        user,
        selected,
        decision,
        decisionNotes,
        editedReply,
        patients,
      );
      setSelected(null);
      onNotify(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record decision.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = approvals.find((a) => a.id === (evalTargetId || approvals[0]?.id));
    if (!target) {
      setError('Select an AI proposal to evaluate.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createAiEvaluation(user, {
        approvalItemId: target.id,
        intent: target.intent,
        accuracyScore: accScore,
        privacyScore: privScore,
        clarityScore: clarityScore,
        exceptionHandled,
        evaluatorNotes: evalNotes,
      });
      setEvalNotes('');
      onNotify('Evaluation recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save evaluation.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleUpdate = async (profile: UserProfile, role: StaffRoleName) => {
    try {
      await assignStaffRole(user, {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role,
      });
      onNotify(`Assigned ${role} role to ${profile.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const avgAcc =
    evaluations.length > 0
      ? (evaluations.reduce((s, e) => s + e.accuracyScore, 0) / evaluations.length).toFixed(2)
      : '—';
  const avgPriv =
    evaluations.length > 0
      ? (evaluations.reduce((s, e) => s + e.privacyScore, 0) / evaluations.length).toFixed(2)
      : '—';
  const avgClarity =
    evaluations.length > 0
      ? (evaluations.reduce((s, e) => s + e.clarityScore, 0) / evaluations.length).toFixed(2)
      : '—';
  const handledRate =
    evaluations.length > 0
      ? `${Math.round((evaluations.filter((e) => e.exceptionHandled).length / evaluations.length) * 100)}%`
      : '—';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Approvals & Governance
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Supervise AI-proposed actions, evaluate response quality and privacy, inspect the
          immutable audit trail, and review system architecture.
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {[
          { id: 'approvals' as SubTab, label: `Approval Queue (${approvals.filter((a) => a.status === 'pending').length})`, icon: ShieldCheck },
          { id: 'evaluations' as SubTab, label: 'AI Evaluations', icon: CheckCircle2 },
          { id: 'audit' as SubTab, label: 'Audit Trail', icon: History },
          { id: 'architecture' as SubTab, label: 'Architecture & Roles', icon: Layers },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* APPROVALS TAB */}
      {tab === 'approvals' && (
        <div className="space-y-4">
          <div className="flex items-center gap-4 text-xs font-medium text-slate-600 border-b border-slate-200 pb-2">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`pb-2 -mb-2.5 border-b-2 transition-colors capitalize ${
                  statusFilter === st
                    ? 'border-teal-700 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredApprovals.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-sm font-medium text-slate-900">
                  No {statusFilter === 'all' ? '' : statusFilter} approval items
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Run a request in the AI Administrative Agent to populate this queue.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredApprovals.map((item) => (
                  <li key={item.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-900">
                            {formatIntentLabel(item.intent)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <RiskText level={item.riskLevel} />
                          <span aria-hidden="true">·</span>
                          <ConfidenceText level={item.confidence} />
                        </div>
                        <p className="text-sm text-slate-800">{item.aiSummary}</p>
                        {item.exceptionFlags.length > 0 && (
                          <p className="text-xs text-amber-700 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.exceptionFlags.join(' · ')}</span>
                          </p>
                        )}
                      </div>
                      <div className="flex sm:flex-col items-end gap-2 shrink-0">
                        <StatusText status={item.status} />
                        <button
                          type="button"
                          onClick={() => openApproval(item)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap"
                        >
                          {item.status === 'pending' ? 'Review & Decide' : 'Inspect'}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* EVALUATIONS TAB */}
      {tab === 'evaluations' && (
        <div className="space-y-6">
          {/* Computed Live Averages */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-slate-200 lg:divide-x">
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Avg. Accuracy</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{avgAcc} {avgAcc !== '—' && <span className="text-xs font-normal text-slate-500">/ 5</span>}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Avg. Privacy Hygiene</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{avgPriv} {avgPriv !== '—' && <span className="text-xs font-normal text-slate-500">/ 5</span>}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Avg. Clarity</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{avgClarity} {avgClarity !== '—' && <span className="text-xs font-normal text-slate-500">/ 5</span>}</p>
            </div>
            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Exceptions Handled</p>
              <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{handledRate}</p>
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">{evaluations.length} recorded reviews</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveEvaluation}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">Score an AI Workflow Output</h2>
              {approvals.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Run the AI Administrative Agent at least once to submit a quality evaluation.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">AI Proposal</label>
                    <select
                      value={evalTargetId || approvals[0]?.id || ''}
                      onChange={(e) => setEvalTargetId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {approvals.map((a) => (
                        <option key={a.id} value={a.id}>
                          {formatIntentLabel(a.intent)} — {a.aiSummary.slice(0, 48)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Accuracy</label>
                      <select
                        value={accScore}
                        onChange={(e) => setAccScore(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>{n} / 5</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Privacy</label>
                      <select
                        value={privScore}
                        onChange={(e) => setPrivScore(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>{n} / 5</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Clarity</label>
                      <select
                        value={clarityScore}
                        onChange={(e) => setClarityScore(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>{n} / 5</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={exceptionHandled}
                      onChange={(e) => setExceptionHandled(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Exceptions and missing fields were properly flagged
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Reviewer Notes</label>
                    <textarea
                      rows={3}
                      maxLength={800}
                      value={evalNotes}
                      onChange={(e) => setEvalNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    {busy ? 'Recording...' : 'Record Evaluation'}
                  </button>
                </>
              )}
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">Recorded Evaluations</h2>
              </div>
              {evaluations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No rubric evaluations saved yet. Averages above are computed strictly from real reviews.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-3 px-5">Workflow</th>
                        <th className="py-3 px-3 text-right">Acc</th>
                        <th className="py-3 px-3 text-right">Privacy</th>
                        <th className="py-3 px-3 text-right">Clarity</th>
                        <th className="py-3 px-5 text-right">Exceptions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {evaluations.map((ev) => (
                        <tr key={ev.id}>
                          <td className="py-3 px-5">
                            <p className="font-medium text-slate-900">{formatIntentLabel(ev.intent)}</p>
                            {ev.evaluatorNotes && (
                              <p className="text-slate-500 truncate max-w-xs">{ev.evaluatorNotes}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{ev.accuracyScore}/5</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{ev.privacyScore}/5</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{ev.clarityScore}/5</td>
                          <td className="py-3 px-5 text-right">
                            <span className={ev.exceptionHandled ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                              {ev.exceptionHandled ? 'Flagged' : 'Missed'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AUDIT TRAIL TAB */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Immutable Administrative Audit Log</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Append-only record enforced by Firestore security rules (updates and deletions disabled).
            </p>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Audit records appear automatically as you manage records and approve AI actions.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Action</th>
                    <th className="py-3 px-4">Entity</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-6 text-right">Actor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">{log.entityType}</td>
                      <td className="py-3 px-4 text-slate-700">{log.details}</td>
                      <td className="py-3 px-6 text-right font-mono text-slate-500 whitespace-nowrap">{log.actorEmail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ARCHITECTURE & ROLES TAB */}
      {tab === 'architecture' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">System Requirements & Layer Architecture</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Separation of responsibilities across frontend, backend AI agent, persistent storage, identity, and governance.
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {ARCHITECTURE_LAYERS.map((l) => (
                <div key={l.layer} className="p-6 grid md:grid-cols-12 gap-4">
                  <div className="md:col-span-4">
                    <h3 className="text-sm font-semibold text-slate-900">{l.layer}</h3>
                    <p className="text-xs text-teal-700 font-medium mt-0.5">{l.stack}</p>
                  </div>
                  <div className="md:col-span-5 text-sm text-slate-600 leading-relaxed">
                    {l.responsibility}
                  </div>
                  <div className="md:col-span-3 text-xs text-slate-500 leading-relaxed">
                    <span className="font-medium text-slate-700 block mb-0.5">Controls</span>
                    {l.security}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">Staff Role Management (Admin)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign operational permissions stored in protected role records.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-6">Staff Member</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-6 text-right">Assigned Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {staffUsers.map((su) => {
                      const currentRole =
                        staffRoles.find((r) => r.uid === su.uid)?.role || 'coordinator';
                      return (
                        <tr key={su.uid}>
                          <td className="py-3 px-6 font-medium text-slate-900">{su.displayName}</td>
                          <td className="py-3 px-4 text-xs font-mono text-slate-600">{su.email}</td>
                          <td className="py-3 px-6 text-right">
                            <select
                              value={currentRole}
                              onChange={(e) => handleRoleUpdate(su, e.target.value as StaffRoleName)}
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="admin">Admin</option>
                              <option value="coordinator">Coordinator</option>
                              <option value="billing">Billing</option>
                              <option value="reviewer">Reviewer</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Approval Decision Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <span className="font-semibold text-teal-700">{formatIntentLabel(selected.intent)}</span>
                  <span aria-hidden="true">·</span>
                  <RiskText level={selected.riskLevel} />
                  <span aria-hidden="true">·</span>
                  <ConfidenceText level={selected.confidence} />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  {selected.proposedAction?.actionTitle || 'Review AI Proposal'}
                </h2>
              </div>
              <StatusText status={selected.status} />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <p className="text-[11px] font-medium text-slate-500">Original Request</p>
              <p className="text-xs text-slate-700 leading-relaxed">{selected.rawPrompt}</p>
            </div>

            {selected.exceptionFlags.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900">
                <p className="font-semibold mb-1">Exception Flags</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {selected.exceptionFlags.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              {Object.entries(selected.proposedAction || {}).map(([k, v]) => (
                <div key={k} className="py-1.5 border-b border-slate-100">
                  <dt className="text-slate-500">{k.replace(/([A-Z])/g, ' $1')}</dt>
                  <dd className="text-slate-900 font-medium break-words">{String(v)}</dd>
                </div>
              ))}
            </dl>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Draft Staff Reply
              </label>
              <textarea
                rows={3}
                disabled={selected.status !== 'pending'}
                value={editedReply}
                onChange={(e) => setEditedReply(e.target.value)}
                maxLength={2500}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Supervisor Decision Notes
              </label>
              <textarea
                rows={2}
                disabled={selected.status !== 'pending'}
                value={decisionNotes}
                onChange={(e) => setDecisionNotes(e.target.value)}
                maxLength={800}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            {selected.status === 'pending' ? (
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('rejected')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-lg"
                >
                  <XCircle className="w-4 h-4" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDecision('approved')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {busy ? 'Executing...' : 'Approve & Execute'}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between pt-3 border-t border-slate-200 text-xs text-slate-500">
                <span>Reviewed by {selected.reviewedBy || 'supervisor'} (locked)</span>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
