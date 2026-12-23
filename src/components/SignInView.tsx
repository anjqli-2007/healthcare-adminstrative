import { ArrowRight, CheckCircle2, FileText, ShieldCheck, Calendar, CreditCard } from 'lucide-react';

interface SignInViewProps {
  onSignIn: () => void;
  signingIn: boolean;
  error: string | null;
}

const CAPABILITIES = [
  {
    icon: CheckCircle2,
    title: 'Patient Registration & Insurance',
    description: 'Standardize intake details, capture policy numbers, and flag missing fields before check-in.',
  },
  {
    icon: Calendar,
    title: 'Scheduling & Privacy-Safe Reminders',
    description: 'Coordinate appointments, reschedules, and non-clinical SMS or email reminders.',
  },
  {
    icon: CreditCard,
    title: 'Billing Inquiries & Claims Support',
    description: 'Draft policy-aligned responses for copays, claims, and balances with escalation gates.',
  },
  {
    icon: FileText,
    title: 'Document Processing & Human Approval',
    description: 'Extract structured data from cards and referrals while enforcing supervisor sign-off.',
  },
];

export function SignInView({ onSignIn, signingIn, error }: SignInViewProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Column: Crisp Editorial Brand & Sign-In */}
      <div className="lg:w-[50%] flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
        <div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            MediAdmin AI
          </span>
        </div>

        <div className="my-12 lg:my-0 max-w-lg">
          <p className="text-xs font-medium text-teal-700 mb-3">
            Healthcare Administrative Automation
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight mb-4">
            Coordinate clinic operations with AI precision and human oversight
          </h1>
          <p className="text-base text-slate-600 leading-relaxed mb-8">
            Streamline patient registration, scheduling, reminders, insurance collection, billing
            inquiries, and document processing in one audited workspace.
          </p>

          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 whitespace-nowrap"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
            <ArrowRight className="w-4 h-4" />
          </button>

          {error && (
            <p className="mt-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
              {error}
            </p>
          )}

          <div className="mt-10 pt-8 border-t border-slate-200 grid sm:grid-cols-2 gap-x-6 gap-y-5">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="space-y-1">
                  <div className="flex items-center gap-2 text-slate-900 font-medium text-sm">
                    <Icon className="w-4 h-4 text-teal-700 shrink-0" />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Verified staff authentication · Role-based access · Audit logging</span>
        </div>
      </div>

      {/* Right Column: Serene Clinical Photography */}
      <div className="lg:w-[50%] relative min-h-[320px] lg:min-h-screen bg-slate-200 overflow-hidden">
        <img
          src="/src/assets/images/hero_clinical_workspace_1798018069068.jpg"
          alt="Sunlit modern hospital administrative coordination suite"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-8 sm:p-12 text-white">
          <p className="text-sm sm:text-base font-medium leading-relaxed max-w-md text-slate-100">
            Every automated triage decision, insurance extraction, and billing response passes
            through exception flags and staff approval before updating records.
          </p>
          <p className="mt-3 text-xs text-slate-300">
            Human-in-the-loop governance · Data privacy by design
          </p>
        </div>
      </div>
    </div>
  );
}
