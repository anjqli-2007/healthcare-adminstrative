import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Bell, Calendar, Plus, Sparkles, X } from 'lucide-react';
import { runReminderComposer } from '../lib/api';
import {
  createAppointment,
  saveAppointmentReminder,
  updateAppointmentDetails,
} from '../lib/firestoreService';
import type {
  AppointmentRecord,
  AppointmentStatus,
  PatientRecord,
  VisitType,
} from '../types';
import { StatusText } from './StatusText';

interface AppointmentsViewProps {
  user: User;
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  onNotify: (msg: string) => void;
}

const STATUS_TABS: Array<{ value: 'all' | AppointmentStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'rescheduled', label: 'Rescheduled' },
  { value: 'completed', label: 'Completed' },
];

export function AppointmentsView({
  user,
  patients,
  appointments,
  onNotify,
}: AppointmentsViewProps) {
  const [filter, setFilter] = useState<'all' | AppointmentStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentRecord | null>(null);
  const [reminderTarget, setReminderTarget] = useState<AppointmentRecord | null>(null);
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [reminderDraft, setReminderDraft] = useState('');
  const [privacyChecklist, setPrivacyChecklist] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    department: 'Internal Medicine',
    providerName: 'Dr. Hannah Chen',
    scheduledDate: new Date().toISOString().slice(0, 10),
    scheduledTime: '10:30 AM',
    visitType: 'Consultation' as VisitType,
    reason: '',
  });

  const [rescheduleForm, setRescheduleForm] = useState({
    scheduledDate: '',
    scheduledTime: '',
  });

  const filtered = useMemo(() => {
    if (filter === 'all') return appointments;
    return appointments.filter((a) => a.status === filter);
  }, [appointments, filter]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const patient = patients.find((p) => p.id === form.patientId);
    if (!patient) {
      setError('Please select a registered patient first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createAppointment(user, {
        ...form,
        patientId: patient.id,
        patientName: patient.fullName,
      });
      setCreateOpen(false);
      onNotify(`Scheduled ${patient.fullName} for ${form.scheduledDate}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule appointment.');
    } finally {
      setBusy(false);
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setBusy(true);
    setError(null);
    try {
      await updateAppointmentDetails(user, rescheduleTarget, {
        scheduledDate: rescheduleForm.scheduledDate,
        scheduledTime: rescheduleForm.scheduledTime,
        status: 'rescheduled',
      });
      setRescheduleTarget(null);
      onNotify(`Rescheduled ${rescheduleTarget.patientName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reschedule appointment.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (apt: AppointmentRecord, status: AppointmentStatus) => {
    try {
      await updateAppointmentDetails(user, apt, { status });
      onNotify(`Marked ${apt.patientName} as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const openReminder = (apt: AppointmentRecord) => {
    setReminderTarget(apt);
    setReminderDraft(apt.reminderMessage || '');
    setPrivacyChecklist([]);
    setError(null);
  };

  const handleGenerateReminder = async () => {
    if (!reminderTarget) return;
    setBusy(true);
    setError(null);
    try {
      const patient = patients.find((p) => p.id === reminderTarget.patientId);
      const res = await runReminderComposer({
        patientName: reminderTarget.patientName,
        department: reminderTarget.department,
        providerName: reminderTarget.providerName,
        scheduledDate: reminderTarget.scheduledDate,
        scheduledTime: reminderTarget.scheduledTime,
        visitType: reminderTarget.visitType,
        channel,
        preferredLanguage: patient?.preferredLanguage || 'English',
      });
      setReminderDraft(res.message);
      setPrivacyChecklist(res.privacyChecklist || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to draft reminder.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReminder = async (status: 'drafted' | 'sent') => {
    if (!reminderTarget || !reminderDraft.trim()) return;
    setBusy(true);
    try {
      await saveAppointmentReminder(user, reminderTarget, status, reminderDraft.trim());
      setReminderTarget(null);
      onNotify(status === 'sent' ? 'Reminder logged as sent.' : 'Reminder draft saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reminder.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Appointments & Reminders
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Schedule and reschedule visits, and compose privacy-safe appointment reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setForm((f) => ({ ...f, patientId: f.patientId || patients[0]?.id || '' }));
            setCreateOpen(true);
          }}
          disabled={patients.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Schedule Appointment
        </button>
      </div>

      {/* Status Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setFilter(t.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === t.value
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && !createOpen && !reminderTarget && !rescheduleTarget && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Appointments Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Calendar className="w-7 h-7 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">No appointments in this view</p>
            <p className="text-xs text-slate-500 mt-1">
              {patients.length === 0
                ? 'Register a patient first before scheduling an appointment.'
                : 'Schedule a new appointment or change the status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Patient</th>
                  <th className="py-3 px-4">Department & Provider</th>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Reminder</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-medium text-slate-900 whitespace-nowrap">{apt.patientName}</p>
                      <p className="text-xs text-slate-500">{apt.visitType}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-800 whitespace-nowrap">{apt.department}</p>
                      <p className="text-xs text-slate-500 whitespace-nowrap">{apt.providerName}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {apt.scheduledDate} · {apt.scheduledTime}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={apt.status} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={apt.reminderStatus} />
                      {apt.reminderSentAt && (
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          {apt.reminderSentAt}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => openReminder(apt)}
                          className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          Remind
                        </button>
                        {apt.status !== 'cancelled' && apt.status !== 'completed' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleTarget(apt);
                                setRescheduleForm({
                                  scheduledDate: apt.scheduledDate,
                                  scheduledTime: apt.scheduledTime,
                                });
                              }}
                              className="text-slate-600 hover:text-slate-900"
                            >
                              Reschedule
                            </button>
                            {apt.status !== 'confirmed' ? (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(apt, 'confirmed')}
                                className="text-emerald-700 hover:text-emerald-800"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(apt, 'completed')}
                                className="text-slate-700 hover:text-slate-900"
                              >
                                Complete
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Appointment Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Schedule Appointment</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient</label>
                <select
                  required
                  value={form.patientId}
                  onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select patient...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.mrn})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Provider</label>
                  <input
                    required
                    value={form.providerName}
                    onChange={(e) => setForm({ ...form, providerName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    required
                    type="date"
                    value={form.scheduledDate}
                    onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Time</label>
                  <input
                    required
                    value={form.scheduledTime}
                    onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })}
                    placeholder="10:30 AM"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visit Type</label>
                <select
                  value={form.visitType}
                  onChange={(e) => setForm({ ...form, visitType: e.target.value as VisitType })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="New Patient">New Patient</option>
                  <option value="Follow-Up">Follow-Up</option>
                  <option value="Consultation">Consultation</option>
                  <option value="Diagnostic">Diagnostic</option>
                  <option value="Telehealth">Telehealth</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason (Admin only)</label>
                <input
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  maxLength={500}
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
                  {busy ? 'Scheduling...' : 'Save Appointment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Reschedule Visit</h2>
              <button type="button" onClick={() => setRescheduleTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRescheduleSubmit} className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                Updating slot for <span className="font-medium text-slate-900">{rescheduleTarget.patientName}</span>.
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">New Date</label>
                  <input
                    required
                    type="date"
                    value={rescheduleForm.scheduledDate}
                    onChange={(e) => setRescheduleForm({ ...rescheduleForm, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">New Time</label>
                  <input
                    required
                    value={rescheduleForm.scheduledTime}
                    onChange={(e) => setRescheduleForm({ ...rescheduleForm, scheduledTime: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  {busy ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Privacy-Safe AI Reminder Composer Modal */}
      {reminderTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">AI Appointment Reminder</h2>
              <button type="button" onClick={() => setReminderTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  {reminderTarget.patientName} · {reminderTarget.scheduledDate} at {reminderTarget.scheduledTime}
                </span>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setChannel('sms')}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${channel === 'sms' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                  >
                    SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('email')}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${channel === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                  >
                    Email
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerateReminder}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                {busy ? 'Generating privacy-safe draft...' : `Generate ${channel.toUpperCase()} Reminder`}
              </button>

              <textarea
                rows={4}
                value={reminderDraft}
                onChange={(e) => setReminderDraft(e.target.value)}
                maxLength={1200}
                placeholder="Draft reminder message will appear here..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
              />

              {privacyChecklist.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <p className="text-xs font-medium text-slate-700 mb-1">Privacy checks</p>
                  <ul className="text-xs text-slate-600 list-disc list-inside space-y-0.5">
                    {privacyChecklist.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {error && <p className="text-xs text-rose-700">{error}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleSaveReminder('drafted')}
                  disabled={busy || !reminderDraft.trim()}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg disabled:opacity-50"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveReminder('sent')}
                  disabled={busy || !reminderDraft.trim()}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  Log as Sent
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
