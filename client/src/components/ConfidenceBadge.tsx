import React from 'react';

export function ConfidenceBadge({ score, label }: { score: number; label: string }) {
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (score >= 90) cls = 'bg-tealaccent-50 text-tealaccent-700 border-tealaccent-200';
  else if (score >= 75) cls = 'bg-electric-50 text-electric-700 border-electric-200';
  else if (score >= 50) cls = 'bg-amber-50 text-amber-700 border-amber-200';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      <span>{Math.round(score)}%</span>
      <span>•</span>
      <span>{label}</span>
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = 'bg-slate-100 text-slate-700';
  if (s.includes('recovered') || s.includes('passed') || s.includes('closed') || s.includes('verified')) {
    cls = 'bg-tealaccent-50 text-tealaccent-700';
  } else if (s.includes('match') || s.includes('scheduled') || s.includes('accepted')) {
    cls = 'bg-electric-50 text-electric-700';
  } else if (s.includes('pending') || s.includes('additional') || s.includes('admin')) {
    cls = 'bg-amber-50 text-amber-700';
  } else if (s.includes('failed') || s.includes('rejected') || s.includes('blocked')) {
    cls = 'bg-rose-50 text-rose-700';
  }

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${cls}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}
