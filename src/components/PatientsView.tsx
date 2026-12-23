import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { createPatient, removePatient, updatePatient } from '../lib/firestoreService';
import type { InsuranceStatus, PatientRecord, PatientStatus } from '../types';
import { StatusText } from './StatusText';

interface PatientsViewProps {
  user: User;
  patients: PatientRecord[];
  onNotify: (msg: string) => void;
}

const INSURANCE_FILTERS: Array<{ value: 'all' | InsuranceStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'verified', label: 'Verified' },
  { value: 'pending', label: 'Pending' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'expired', label: 'Expired' },
];

export function PatientsView({ user, patients, onNotify }: PatientsViewProps) {
  const [search, setSearch] = useState('');
  const [insuranceFilter, setInsuranceFilter] = useState<'all' | InsuranceStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PatientRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    phone: '',
    email: '',
    preferredLanguage: 'English',
    insuranceProvider: '',
    policyNumber: '',
    groupNumber: '',
    insuranceStatus: 'pending' as InsuranceStatus,
    status: 'active' as PatientStatus,
    notes: '',
  });

  const openCreate = () => {
    setEditing(null);
    setError(null);
    setForm({
      fullName: '',
      dateOfBirth: '',
      phone: '',
      email: '',
      preferredLanguage: 'English',
      insuranceProvider: '',
      policyNumber: '',
      groupNumber: '',
      insuranceStatus: 'pending',
      status: 'active',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: PatientRecord) => {
    setEditing(p);
    setError(null);
    setForm({
      fullName: p.fullName,
      dateOfBirth: p.dateOfBirth,
      phone: p.phone,
      email: p.email || '',
      preferredLanguage: p.preferredLanguage || 'English',
      insuranceProvider: p.insuranceProvider,
      policyNumber: p.policyNumber || '',
      groupNumber: p.groupNumber || '',
      insuranceStatus: p.insuranceStatus,
      status: p.status,
      notes: p.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) {
      setError('Patient full name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await updatePatient(user, editing, form);
        onNotify(`Updated ${form.fullName}.`);
      } else {
        await createPatient(user, form);
        onNotify(`Registered ${form.fullName}.`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save patient record.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyInsurance = async (p: PatientRecord) => {
    try {
      await updatePatient(user, p, { insuranceStatus: 'verified' });
      onNotify(`Insurance marked verified for ${p.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update insurance status.');
    }
  };

  const handleDelete = async (p: PatientRecord) => {
    try {
      await removePatient(user, p);
      setConfirmDeleteId(null);
      onNotify(`Removed ${p.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove patient.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (insuranceFilter !== 'all' && p.insuranceStatus !== insuranceFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.mrn.toLowerCase().includes(q) ||
        p.insuranceProvider.toLowerCase().includes(q) ||
        (p.policyNumber || '').toLowerCase().includes(q)
      );
    });
  }, [patients, search, insuranceFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Patients & Insurance
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Register patients, maintain contact details, and verify insurance coverage records.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Register Patient
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {INSURANCE_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setInsuranceFilter(f.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                insuranceFilter === f.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, MRN, or insurer"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      {error && !modalOpen && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {patients.length === 0 ? 'No patients registered yet' : 'No matching patients'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {patients.length === 0
                ? 'Click Register Patient to add a record with insurance details.'
                : 'Try adjusting your search or insurance filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Patient</th>
                  <th className="py-3 px-4">MRN</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Insurance</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-medium text-slate-900 whitespace-nowrap">{p.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        DOB {p.dateOfBirth || 'Pending'}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {p.mrn}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs text-slate-800 tabular-nums whitespace-nowrap">{p.phone}</p>
                      {p.email && <p className="text-xs text-slate-500 truncate max-w-[180px]">{p.email}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-800 whitespace-nowrap">
                        {p.insuranceProvider}
                      </p>
                      <p className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {p.policyNumber || 'No policy ID'}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={p.insuranceStatus} />
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {p.insuranceStatus !== 'verified' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyInsurance(p)}
                            className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                          >
                            Verify
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.fullName}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === p.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="text-xs font-medium text-rose-700 hover:text-rose-800 whitespace-nowrap"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label={`Remove ${p.fullName}`}
                            className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Update Patient Record' : 'Register New Patient'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={120}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="(555) 123-4567"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={40}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={200}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Insurance Provider</label>
                  <input
                    value={form.insuranceProvider}
                    onChange={(e) => setForm({ ...form, insuranceProvider: e.target.value })}
                    placeholder="BlueCross Shield PPO"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={120}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Policy Number</label>
                  <input
                    value={form.policyNumber}
                    onChange={(e) => setForm({ ...form, policyNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={64}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Group Number</label>
                  <input
                    value={form.groupNumber}
                    onChange={(e) => setForm({ ...form, groupNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                    maxLength={64}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Insurance Status</label>
                  <select
                    value={form.insuranceStatus}
                    onChange={(e) => setForm({ ...form, insuranceStatus: e.target.value as InsuranceStatus })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:border-teal-600 focus:outline-none"
                  >
                    <option value="pending">Pending</option>
                    <option value="verified">Verified</option>
                    <option value="incomplete">Incomplete</option>
                    <option value="expired">Expired</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Administrative Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  maxLength={1000}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-600 focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-rose-700">{error}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
