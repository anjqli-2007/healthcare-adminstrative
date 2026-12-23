import { formatStatusLabel } from '../lib/validation';

interface StatusTextProps {
  status: string;
  className?: string;
}

const TONE_MAP: Record<string, string> = {
  // Positive / Verified / Approved / Active
  verified: 'text-emerald-700',
  approved: 'text-emerald-700',
  resolved: 'text-emerald-700',
  completed: 'text-emerald-700',
  confirmed: 'text-emerald-700',
  sent: 'text-emerald-700',
  active: 'text-emerald-700',
  low: 'text-emerald-700',
  high_confidence: 'text-emerald-700',

  // Pending / Scheduled / Review
  pending: 'text-amber-700',
  pending_review: 'text-amber-700',
  pending_intake: 'text-amber-700',
  in_review: 'text-amber-700',
  draft_ready: 'text-teal-700',
  drafted: 'text-teal-700',
  scheduled: 'text-slate-700',
  rescheduled: 'text-amber-700',
  medium: 'text-amber-700',
  unsent: 'text-slate-500',
  inactive: 'text-slate-500',

  // Alerts / Exceptions / Rejected
  rejected: 'text-rose-700',
  cancelled: 'text-rose-700',
  escalated: 'text-rose-700',
  expired: 'text-rose-700',
  incomplete: 'text-rose-700',
  high: 'text-rose-700',
  open: 'text-amber-700',
};

export function StatusText({ status, className = '' }: StatusTextProps) {
  const tone = TONE_MAP[status] || 'text-slate-700';
  return (
    <span className={`font-medium text-xs whitespace-nowrap ${tone} ${className}`}>
      {formatStatusLabel(status)}
    </span>
  );
}

export function ConfidenceText({ level }: { level: 'low' | 'medium' | 'high' }) {
  const tone =
    level === 'high' ? 'text-emerald-700' : level === 'medium' ? 'text-amber-700' : 'text-rose-700';
  const label = level === 'high' ? 'High' : level === 'medium' ? 'Medium' : 'Low';
  return <span className={`text-xs font-medium whitespace-nowrap ${tone}`}>{label} confidence</span>;
}

export function RiskText({ level }: { level: 'low' | 'medium' | 'high' }) {
  const tone =
    level === 'high' ? 'text-rose-700' : level === 'medium' ? 'text-amber-700' : 'text-emerald-700';
  const label = level === 'high' ? 'High risk' : level === 'medium' ? 'Medium risk' : 'Low risk';
  return <span className={`text-xs font-medium whitespace-nowrap ${tone}`}>{label}</span>;
}
