import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileEdit,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import { LEAVE_STATUS_META, type LeaveStatus } from '../shared/leaveCalculations.ts';

export function StatusText({ status }: { status: LeaveStatus }) {
  const meta = LEAVE_STATUS_META[status] ?? { label: status, tone: 'neutral' as const };

  const toneClasses = {
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    info: 'text-sky-700',
    danger: 'text-red-700',
    neutral: 'text-slate-600',
  }[meta.tone];

  const Icon = {
    success: CheckCircle2,
    warning: Clock,
    info: AlertCircle,
    danger: XCircle,
    neutral: status === 'draft' ? FileEdit : MinusCircle,
  }[meta.tone];

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${toneClasses}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
