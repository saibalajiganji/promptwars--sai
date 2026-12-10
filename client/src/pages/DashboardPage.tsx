import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileSearch,
  PackageCheck,
  PlusCircle,
  ShieldQuestion,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { ConfidenceBadge, StatusPill } from '../components/ConfidenceBadge';
import { NotificationItem } from '../types';

interface DashboardResponse {
  stats: {
    lostReported: number;
    foundReported: number;
    matchesDiscovered: number;
    successfulRecoveries: number;
    pendingVerifications: number;
  };
  matchRecommendations: Array<{
    id: number;
    overall_score: number;
    confidence_label: string;
    status: string;
    ai_explanation: string;
    lost_name: string;
    found_name: string;
    category: string;
    found_area: string;
    found_city: string;
    lost_thumbnail: string | null;
    found_thumbnail: string | null;
  }>;
  recentNotifications: NotificationItem[];
  recentReports: Array<{
    id: number;
    type: 'lost' | 'found';
    item_name: string;
    category: string;
    area: string;
    city: string;
    date: string;
    status: string;
    is_demo: boolean;
    thumbnail: string | null;
  }>;
  recentActivities: Array<{
    id: number;
    match_id: number;
    stage_number: number;
    stage_label: string;
    notes: string;
    created_at: string;
    item_name: string;
  }>;
}

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<DashboardResponse>('/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="animate-pulse space-y-6">
          <div className="h-24 rounded-2xl bg-slate-200" />
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-slate-200" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header + Quick Actions */}
      <div className="card-surface p-6 bg-gradient-to-r from-navy-900 to-navy-800 text-white border-navy-800">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div>
            <h1 className="text-2xl font-extrabold">Welcome back, {user?.full_name}</h1>
            <p className="mt-1 text-sm text-slate-300">
              Your personalized FINDIT AI command center — monitor active reports, AI matches, and recoveries.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/report-lost" className="btn-primary text-xs">
              <PlusCircle className="h-4 w-4" />
              Report Lost Item
            </Link>
            <Link to="/report-found" className="btn-teal text-xs">
              <PlusCircle className="h-4 w-4" />
              Report Found Item
            </Link>
            <Link to="/matches" className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15">
              View AI Matches
            </Link>
            <Link to="/recovery" className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15">
              Track Recovery
            </Link>
            <Link to="/profile" className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15">
              View My Reports
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: 'Lost Items Reported', value: data?.stats.lostReported ?? 0, icon: FileSearch, color: 'text-rose-600 bg-rose-50' },
          { label: 'Found Items Reported', value: data?.stats.foundReported ?? 0, icon: PlusCircle, color: 'text-tealaccent-600 bg-tealaccent-50' },
          { label: 'AI Matches Discovered', value: data?.stats.matchesDiscovered ?? 0, icon: Sparkles, color: 'text-electric-600 bg-electric-50' },
          { label: 'Successful Recoveries', value: data?.stats.successfulRecoveries ?? 0, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
          { label: 'Pending Verifications', value: data?.stats.pendingVerifications ?? 0, icon: ShieldQuestion, color: 'text-amber-600 bg-amber-50' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="card-surface p-5">
              <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${kpi.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="mt-3 text-2xl font-extrabold text-navy-900">{kpi.value}</div>
              <div className="text-xs font-medium text-slate-500 mt-0.5">{kpi.label}</div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* AI Match Recommendations */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-navy-900 flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-electric-600" />
                AI Match Recommendations
              </h2>
              <Link to="/matches" className="text-xs font-semibold text-electric-600 hover:underline flex items-center gap-1">
                All Matches <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {!data?.matchRecommendations.length ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                No AI matches discovered for your reports yet. Submit a lost or found report to trigger autonomous matching.
              </div>
            ) : (
              <div className="space-y-3">
                {data.matchRecommendations.map((m) => (
                  <Link
                    key={m.id}
                    to={`/matches/${m.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 hover:border-electric-300 hover:bg-electric-50/20 transition"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="h-14 w-14 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                        {m.found_thumbnail || m.lost_thumbnail ? (
                          <img
                            src={m.found_thumbnail || m.lost_thumbnail || ''}
                            alt={m.found_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-slate-400">No Img</div>
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-navy-900">{m.lost_name}</span>
                          <span className="text-xs text-slate-400">↔</span>
                          <span className="font-semibold text-sm text-slate-700">{m.found_name}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {m.category} • Approx {m.found_area}, {m.found_city}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <ConfidenceBadge score={m.overall_score} label={m.confidence_label} />
                      <StatusPill status={m.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent Reports */}
          <div className="card-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-navy-900">Your Recent Reports</h2>
              <Link to="/profile" className="text-xs font-semibold text-electric-600 hover:underline">
                Manage Reports
              </Link>
            </div>
            {!data?.recentReports.length ? (
              <p className="text-sm text-slate-500">You have not submitted any lost or found reports yet.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.recentReports.map((r) => (
                  <div key={`${r.type}-${r.id}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                    <div className="h-12 w-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                      {r.thumbnail ? (
                        <img src={r.thumbnail} alt={r.item_name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] text-slate-400">No Img</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white ${
                            r.type === 'lost' ? 'bg-rose-600' : 'bg-tealaccent-600'
                          }`}
                        >
                          {r.type}
                        </span>
                        <span className="truncate font-semibold text-sm text-navy-900">{r.item_name}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span className="truncate">{r.area}</span>
                        <StatusPill status={r.status} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Notifications + Activity */}
        <div className="space-y-6">
          <div className="card-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <Bell className="h-4 w-4 text-electric-600" />
                Notification Alerts
              </h2>
              <Link to="/notifications" className="text-xs font-semibold text-electric-600 hover:underline">
                View All
              </Link>
            </div>
            {!data?.recentNotifications.length ? (
              <p className="text-xs text-slate-500">No notifications yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 text-xs ${
                      n.is_read ? 'border-slate-200 bg-white' : 'border-electric-200 bg-electric-50/50'
                    }`}
                  >
                    <div className="font-semibold text-navy-900">{n.title}</div>
                    <p className="mt-1 text-slate-600 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-6">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2 mb-4">
              <PackageCheck className="h-4 w-4 text-tealaccent-600" />
              Recent Recovery Activity
            </h2>
            {!data?.recentActivities.length ? (
              <p className="text-xs text-slate-500">No recovery milestones recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {data.recentActivities.map((act) => (
                  <Link
                    key={act.id}
                    to={`/recovery/${act.match_id}`}
                    className="block rounded-xl border border-slate-100 bg-slate-50 p-3 hover:bg-slate-100 transition"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-navy-900">
                      <span>Stage {act.stage_number}: {act.stage_label}</span>
                    </div>
                    <div className="text-[11px] font-medium text-electric-600 mt-0.5">{act.item_name}</div>
                    <p className="text-xs text-slate-600 mt-1">{act.notes}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
