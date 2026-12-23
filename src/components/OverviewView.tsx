import {
  ArrowRight,
  Calendar,
  FileText,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  Database,
} from 'lucide-react';
import type {
  AdminDocumentRecord,
  AiEvaluationRecord,
  AppointmentRecord,
  ApprovalItemRecord,
  AuditLogRecord,
  BillingInquiryRecord,
  NavSection,
  PatientRecord,
} from '../types';
import { formatCurrency, formatIntentLabel } from '../lib/validation';
import { RiskText, StatusText } from './StatusText';

interface OverviewViewProps {
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  billingInquiries: BillingInquiryRecord[];
  documents: AdminDocumentRecord[];
  approvals: ApprovalItemRecord[];
  evaluations: AiEvaluationRecord[];
  auditLogs: AuditLogRecord[];
  sampleLoaded: boolean;
  loadingSample: boolean;
  onLoadSample: () => void;
  onNavigate: (section: NavSection) => void;
}

export function OverviewView({
  patients,
  appointments,
  billingInquiries,
  documents,
  approvals,
  evaluations,
  auditLogs,
  sampleLoaded,
  loadingSample,
  onLoadSample,
  onNavigate,
}: OverviewViewProps) {
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const openBilling = billingInquiries.filter((b) => b.status !== 'resolved');
  const pendingDocs = documents.filter((d) => d.reviewStatus === 'pending_review');
  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled' && a.status !== 'completed');
  const totalOpenBalance = openBilling.reduce((sum, b) => sum + (Number(b.amountUsd) || 0), 0);
  const avgAccuracy =
    evaluations.length > 0
      ? (evaluations.reduce((s, e) => s + e.accuracyScore, 0) / evaluations.length).toFixed(1)
      : null;

  const isEmpty =
    patients.length === 0 &&
    appointments.length === 0 &&
    billingInquiries.length === 0 &&
    documents.length === 0 &&
    approvals.length === 0;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Operations Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor routine administrative queues, scheduled visits, and pending AI approvals.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!sampleLoaded && isEmpty && (
            <button
              type="button"
              onClick={onLoadSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4 text-teal-700" />
              {loadingSample ? 'Loading...' : 'Load Sample Records'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            Launch AI Agent
          </button>
        </div>
      </div>

      {/* KPI Strip (Flat single-elevation hairline grid, tabular-nums) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 divide-slate-200 lg:divide-x">
        <button
          type="button"
          onClick={() => onNavigate('patients')}
          className="p-5 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Patients</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">{patients.length}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {patients.filter((p) => p.insuranceStatus === 'verified').length} verified insurance
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('appointments')}
          className="p-5 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Upcoming Visits</span>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {activeAppointments.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {appointments.filter((a) => a.reminderStatus === 'sent').length} reminders sent
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('governance')}
          className="p-5 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Pending Approvals</span>
            <ShieldCheck className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingApprovals.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {avgAccuracy ? `Avg accuracy ${avgAccuracy}/5` : 'Human supervision active'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="p-5 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Open Billing</span>
            <Receipt className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {openBilling.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatCurrency(totalOpenBalance)} open
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="p-5 text-left hover:bg-slate-50 transition-colors col-span-2 lg:col-span-1 focus-visible:outline-2 focus-visible:outline-teal-700"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Doc Review Queue</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingDocs.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {documents.length} total extracted
          </p>
        </button>
      </div>

      {/* Main Two-Column Operations Grid */}
      <div className="grid lg:grid-cols-3 gap-6 items-start">
        {/* Upcoming Appointments Table (2 cols) */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Upcoming Appointments</h2>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Manage schedule
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {appointments.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600">No appointments scheduled yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Load sample records above or register a patient and schedule their first visit.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Patient</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Reminder</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {appointments.slice(0, 6).map((apt) => (
                    <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">
                        {apt.patientName}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {apt.department}
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-xs text-slate-500">{apt.providerName}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {apt.scheduledDate} · {apt.scheduledTime}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText status={apt.reminderStatus} />
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <StatusText status={apt.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Human Approval Queue Snapshot (1 col) */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Human Approval Queue</h2>
            <button
              type="button"
              onClick={() => onNavigate('governance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Review all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {pendingApprovals.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600">All AI proposals reviewed.</p>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="mt-3 text-xs font-medium text-teal-700 hover:text-teal-800"
              >
                Run an administrative request through the AI Agent
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingApprovals.slice(0, 4).map((item) => (
                <li key={item.id} className="px-6 py-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {formatIntentLabel(item.intent)}
                    </span>
                    <RiskText level={item.riskLevel} />
                  </div>
                  <p className="text-sm text-slate-900 mt-1 line-clamp-2">{item.aiSummary}</p>
                  {item.exceptionFlags.length > 0 && (
                    <p className="text-xs text-amber-700 mt-1.5">
                      Flag: {item.exceptionFlags[0]}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Audit Activity */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Audit Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('governance')}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            View audit log
          </button>
        </div>
        {auditLogs.length === 0 ? (
          <div className="px-6 py-6 text-sm text-slate-500">
            Actions you perform or approve will appear chronologically in this immutable log.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {auditLogs.slice(0, 5).map((log) => (
              <li
                key={log.id}
                className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-slate-900 whitespace-nowrap">{log.action}</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-600 truncate">{log.details}</span>
                </div>
                <span className="text-xs text-slate-500 font-mono whitespace-nowrap shrink-0">
                  {log.actorEmail}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
