/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Calendar,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import { ensureUserProfile, loadSampleWorkspaceData } from './lib/firestoreService';
import type {
  AdminDocumentRecord,
  AiEvaluationRecord,
  AppointmentRecord,
  ApprovalItemRecord,
  AuditLogRecord,
  BillingInquiryRecord,
  NavSection,
  PatientRecord,
  StaffRoleRecord,
  UserProfile,
} from './types';
import { AgentView } from './components/AgentView';
import { AppointmentsView } from './components/AppointmentsView';
import { BillingView } from './components/BillingView';
import { DocumentsView } from './components/DocumentsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GovernanceView } from './components/GovernanceView';
import { OverviewView } from './components/OverviewView';
import { PatientsView } from './components/PatientsView';
import { SignInView } from './components/SignInView';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'agent', label: 'AI Agent', icon: Sparkles },
  { id: 'patients', label: 'Patients', icon: Users },
  { id: 'appointments', label: 'Appointments', icon: Calendar },
  { id: 'billing', label: 'Billing', icon: Receipt },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'governance', label: 'Approvals & Governance', icon: ShieldCheck },
];

function MediAdminWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Firestore Live State
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [billingInquiries, setBillingInquiries] = useState<BillingInquiryRecord[]>([]);
  const [documents, setDocuments] = useState<AdminDocumentRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItemRecord[]>([]);
  const [evaluations, setEvaluations] = useState<AiEvaluationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRoleRecord[]>([]);
  const [sampleLoaded, setSampleLoaded] = useState(true);
  const [loadingSample, setLoadingSample] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  // Startup connectivity check
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        if (!nextUser.emailVerified) {
          setAuthError('A verified Google email address is required to access MediAdmin AI.');
          setIsAdmin(false);
          setAuthReady(true);
          return;
        }
        setAuthError(null);
        await ensureUserProfile(nextUser);
        let adminFlag = nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
        if (!adminFlag) {
          const adminDoc = await getDoc(doc(db, 'admins', nextUser.uid)).catch(() => null);
          adminFlag = Boolean(adminDoc?.exists());
        }
        setIsAdmin(adminFlag);

        const metaSnap = await getDoc(doc(db, 'workspaceMeta', nextUser.uid)).catch(() => null);
        setSampleLoaded(Boolean(metaSnap?.exists() && metaSnap.data()?.sampleDataLoaded));
      } else {
        setIsAdmin(false);
        setPatients([]);
        setAppointments([]);
        setBillingInquiries([]);
        setDocuments([]);
        setApprovals([]);
        setEvaluations([]);
        setAuditLogs([]);
        setStaffUsers([]);
        setStaffRoles([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Scoped real-time Firestore listeners gated on auth readiness
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const uid = user.uid;

    const scopedQuery = (colName: string, maxRows = 50) =>
      isAdmin
        ? query(collection(db, colName), limit(maxRows))
        : query(collection(db, colName), where('ownerId', '==', uid), limit(maxRows));

    const sortByCreatedDesc = <T extends { createdAt?: { toMillis?: () => number } }>(rows: T[]) =>
      [...rows].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

    const unsubs = [
      onSnapshot(
        scopedQuery('patients'),
        (snap) => setPatients(sortByCreatedDesc(snap.docs.map((d) => d.data() as PatientRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'patients'),
      ),
      onSnapshot(
        scopedQuery('appointments'),
        (snap) =>
          setAppointments(
            [...snap.docs.map((d) => d.data() as AppointmentRecord)].sort((a, b) =>
              a.scheduledDate.localeCompare(b.scheduledDate),
            ),
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'appointments'),
      ),
      onSnapshot(
        scopedQuery('billingInquiries'),
        (snap) =>
          setBillingInquiries(sortByCreatedDesc(snap.docs.map((d) => d.data() as BillingInquiryRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'billingInquiries'),
      ),
      onSnapshot(
        scopedQuery('documents'),
        (snap) => setDocuments(sortByCreatedDesc(snap.docs.map((d) => d.data() as AdminDocumentRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'documents'),
      ),
      onSnapshot(
        scopedQuery('approvalQueue'),
        (snap) => setApprovals(sortByCreatedDesc(snap.docs.map((d) => d.data() as ApprovalItemRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'approvalQueue'),
      ),
      onSnapshot(
        scopedQuery('aiEvaluations'),
        (snap) => setEvaluations(sortByCreatedDesc(snap.docs.map((d) => d.data() as AiEvaluationRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'aiEvaluations'),
      ),
      onSnapshot(
        scopedQuery('auditLogs', 60),
        (snap) => setAuditLogs(sortByCreatedDesc(snap.docs.map((d) => d.data() as AuditLogRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs'),
      ),
    ];

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(50)),
          (snap) => setStaffUsers(snap.docs.map((d) => d.data() as UserProfile)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
        ),
        onSnapshot(
          query(collection(db, 'staffRoles'), limit(50)),
          (snap) => setStaffRoles(snap.docs.map((d) => d.data() as StaffRoleRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffRoles'),
        ),
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, isAdmin]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleLoadSample = async () => {
    if (!user) return;
    setLoadingSample(true);
    try {
      const created = await loadSampleWorkspaceData(user);
      setSampleLoaded(true);
      if (created) {
        notify('Sample healthcare administrative records loaded.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setLoadingSample(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading MediAdmin AI...</p>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return <SignInView onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  const pendingCount = approvals.filter((a) => a.status === 'pending').length;
  const activeLabel = NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            MediAdmin AI
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'governance' && pendingCount > 0 && (
                  <span className="text-xs font-mono tabular-nums text-amber-700 font-semibold">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Staff profile'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 bg-slate-200"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-semibold shrink-0">
                {(user.displayName || user.email || 'S')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {user.displayName || 'Staff Coordinator'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {isAdmin ? 'Administrator' : 'Operations Coordinator'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-bold text-slate-900">MediAdmin AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.id === 'governance' && pendingCount > 0 && (
                      <span className="text-xs font-mono text-amber-700 font-semibold">{pendingCount}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {pendingCount > 0 && activeNav !== 'governance' && (
              <button
                type="button"
                onClick={() => setActiveNav('governance')}
                className="text-xs font-medium text-amber-800 hover:text-amber-900 whitespace-nowrap"
              >
                {pendingCount} pending review
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveNav('agent')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              New AI Task
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">
          {toast && (
            <div className="mb-6 bg-slate-900 text-white text-sm px-4 py-2.5 rounded-lg flex items-center justify-between gap-4">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeNav === 'overview' && (
            <OverviewView
              patients={patients}
              appointments={appointments}
              billingInquiries={billingInquiries}
              documents={documents}
              approvals={approvals}
              evaluations={evaluations}
              auditLogs={auditLogs}
              sampleLoaded={sampleLoaded}
              loadingSample={loadingSample}
              onLoadSample={handleLoadSample}
              onNavigate={setActiveNav}
            />
          )}

          {activeNav === 'agent' && (
            <AgentView
              user={user}
              patients={patients}
              appointments={appointments}
              onQueued={() => setActiveNav('governance')}
              onNotify={notify}
            />
          )}

          {activeNav === 'patients' && (
            <PatientsView user={user} patients={patients} onNotify={notify} />
          )}

          {activeNav === 'appointments' && (
            <AppointmentsView
              user={user}
              patients={patients}
              appointments={appointments}
              onNotify={notify}
            />
          )}

          {activeNav === 'billing' && (
            <BillingView user={user} inquiries={billingInquiries} onNotify={notify} />
          )}

          {activeNav === 'documents' && (
            <DocumentsView user={user} documents={documents} onNotify={notify} />
          )}

          {activeNav === 'governance' && (
            <GovernanceView
              user={user}
              isAdmin={isAdmin}
              approvals={approvals}
              patients={patients}
              evaluations={evaluations}
              auditLogs={auditLogs}
              staffUsers={staffUsers}
              staffRoles={staffRoles}
              onNotify={notify}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MediAdminWorkspace />
    </ErrorBoundary>
  );
}
