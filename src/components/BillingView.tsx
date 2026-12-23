import { useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertTriangle, Plus, Receipt, Sparkles, X } from 'lucide-react';
import { runBillingDraft } from '../lib/api';
import { createBillingInquiry, updateBillingInquiry } from '../lib/firestoreService';
import { formatCurrency } from '../lib/validation';
import type {
  BillingCategory,
  BillingInquiryRecord,
  BillingPriority,
  BillingStatus,
} from '../types';
import { RiskText, StatusText } from './StatusText';

interface BillingViewProps {
  user: User;
  inquiries: BillingInquiryRecord[];
  onNotify: (msg: string) => void;
}

export function BillingView({ user, inquiries, onNotify }: BillingViewProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<BillingInquiryRecord | null>(null);
  const [draftText, setDraftText] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [flags, setFlags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    patientName: '',
    claimNumber: '',
    category: 'Insurance Claim' as BillingCategory,
    amountUsd: '',
    priority: 'medium' as BillingPriority,
    summary: '',
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createBillingInquiry(user, {
        patientName: form.patientName,
        claimNumber: form.claimNumber,
        category: form.category,
        amountUsd: Number(form.amountUsd) || 0,
        priority: form.priority,
        summary: form.summary,
      });
      setCreateOpen(false);
      setForm({
        patientName: '',
        claimNumber: '',
        category: 'Insurance Claim',
        amountUsd: '',
        priority: 'medium',
        summary: '',
      });
      onNotify('Billing inquiry logged.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create inquiry.');
    } finally {
      setBusy(false);
    }
  };

  const openInquiry = (inq: BillingInquiryRecord) => {
    setSelected(inq);
    setDraftText(inq.staffResponse || inq.aiDraftResponse || '');
    setInternalNotes('');
    setFlags([]);
    setError(null);
  };

  const handleDraftWithAi = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runBillingDraft({
        patientName: selected.patientName,
        claimNumber: selected.claimNumber,
        category: selected.category,
        amountUsd: selected.amountUsd,
        priority: selected.priority,
        summary: selected.summary,
      });
      setDraftText(res.draftResponse);
      setInternalNotes(res.internalNotes);
      setFlags(res.exceptionFlags || []);
      if (selected.status !== 'resolved') {
        await updateBillingInquiry(user, selected, {
          aiDraftResponse: res.draftResponse,
          status: res.recommendedStatus,
        });
      }
      onNotify('AI billing draft generated for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate billing draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStatus = async (status: BillingStatus) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await updateBillingInquiry(user, selected, {
        staffResponse: draftText,
        status,
      });
      setSelected(null);
      onNotify(`Inquiry marked ${status.replace(/_/g, ' ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update billing inquiry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Billing Inquiries
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track claims, copay checks, and payment questions with AI-drafted responses and escalation controls.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Log Inquiry
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {inquiries.length === 0 ? (
          <div className="p-12 text-center">
            <Receipt className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">No billing inquiries logged</p>
            <p className="text-xs text-slate-500 mt-1">
              Log a claim or copay question to draft a courteous policy-aligned reply.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Patient & Claim</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {inquiries.map((inq) => (
                  <tr key={inq.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-medium text-slate-900 whitespace-nowrap">{inq.patientName}</p>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {inq.claimNumber || 'No claim ID'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {inq.category}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(inq.amountUsd)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <RiskText level={inq.priority} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={inq.status} />
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openInquiry(inq)}
                        className="text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        {inq.status === 'resolved' ? 'View' : 'Review & Draft'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Log Billing Inquiry</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Patient Name</label>
                  <input
                    required
                    value={form.patientName}
                    onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Claim Number</label>
                  <input
                    value={form.claimNumber}
                    onChange={(e) => setForm({ ...form, claimNumber: e.target.value })}
                    placeholder="CLM-2026-9001"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as BillingCategory })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Insurance Claim">Insurance Claim</option>
                    <option value="Copay Check">Copay Check</option>
                    <option value="Balance Clarification">Balance Clarification</option>
                    <option value="Payment Plan">Payment Plan</option>
                    <option value="Pre-Authorization">Pre-Authorization</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (USD)</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.amountUsd}
                    onChange={(e) => setForm({ ...form, amountUsd: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value as BillingPriority })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Inquiry Summary</label>
                <textarea
                  required
                  rows={3}
                  maxLength={1200}
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {error && <p className="text-xs text-rose-700">{error}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  {busy ? 'Saving...' : 'Create Inquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review & AI Draft Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{selected.patientName}</h2>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {selected.category} · {formatCurrency(selected.amountUsd)} · {selected.claimNumber || 'No claim ID'}
                </p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-sm text-slate-700">
                {selected.summary}
              </div>

              {selected.status !== 'resolved' && (
                <button
                  type="button"
                  onClick={handleDraftWithAi}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  {busy ? 'Drafting policy-aligned reply...' : 'Draft Response with AI'}
                </button>
              )}

              {flags.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                  <div className="flex items-center gap-1.5 font-semibold mb-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Escalation & Exception Notes</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5">
                    {flags.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Staff Response Draft
                </label>
                <textarea
                  rows={5}
                  value={draftText}
                  disabled={selected.status === 'resolved'}
                  onChange={(e) => setDraftText(e.target.value)}
                  maxLength={3000}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
                {internalNotes && (
                  <p className="text-xs text-slate-500 mt-1.5">Internal note: {internalNotes}</p>
                )}
              </div>

              {error && <p className="text-xs text-rose-700">{error}</p>}

              {selected.status !== 'resolved' ? (
                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSaveStatus('escalated')}
                    disabled={busy}
                    className="px-4 py-2 text-sm font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-lg"
                  >
                    Escalate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveStatus('in_review')}
                    disabled={busy}
                    className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveStatus('resolved')}
                    disabled={busy}
                    className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    Approve & Resolve
                  </button>
                </div>
              ) : (
                <p className="text-xs text-emerald-700 font-medium pt-2 border-t border-slate-200">
                  This inquiry is resolved and locked against non-admin edits.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
