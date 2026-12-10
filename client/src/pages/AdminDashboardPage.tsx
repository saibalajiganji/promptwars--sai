import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Cpu,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { StatusPill } from '../components/ConfidenceBadge';

interface AdminOverview {
  kpis: {
    totalUsers: number;
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    totalRecoveries: number;
    recoveryPercentage: number;
    pendingVerifications: number;
    suspiciousActivities: number;
  };
  categoryBreakdown: Array<{ category: string; count: number }>;
  areaHotspots: Array<{ area: string; city: string; count: number }>;
  monthlyTrends: Array<{ month: string; total_cases: number; recovered_cases: number }>;
}

export const AdminDashboardPage: React.FC = () => {
  const [tab, setTab] = useState<'analytics' | 'verifications' | 'disputes' | 'listings' | 'users' | 'ai'>('analytics');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [verifications, setVerifications] = useState<Array<Record<string, unknown>>>([]);
  const [disputes, setDisputes] = useState<Array<Record<string, unknown>>>([]);
  const [flaggedMsgs, setFlaggedMsgs] = useState<Array<Record<string, unknown>>>([]);
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [aiLogs, setAiLogs] = useState<Array<Record<string, unknown>>>([]);
  const [weights, setWeights] = useState({ image: 0.3, description: 0.3, location: 0.2, timestamp: 0.1, category: 0.1 });
  const [campusCfg, setCampusCfg] = useState({
    campusName: 'Main University Campus',
    shortName: 'Campus',
    centerLat: 12.9718,
    centerLng: 77.5948,
    geofenceRadiusKm: 3.5,
  });
  const [statusMsg, setStatusMsg] = useState('');

  const loadAll = async () => {
    const [ov, ver, disp, it, us, ai, camp] = await Promise.all([
      apiFetch<AdminOverview>('/admin/overview'),
      apiFetch<{ verifications: Array<Record<string, unknown>> }>('/admin/verifications'),
      apiFetch<{ disputes: Array<Record<string, unknown>>; flaggedMessages: Array<Record<string, unknown>> }>('/admin/disputes'),
      apiFetch<{ items: Array<Record<string, unknown>> }>('/admin/items'),
      apiFetch<{ users: Array<Record<string, unknown>> }>('/admin/users'),
      apiFetch<{ logs: Array<Record<string, unknown>>; weights: typeof weights }>('/admin/ai-activity'),
      apiFetch<{ campus: typeof campusCfg }>('/admin/settings/campus'),
    ]);
    setOverview(ov);
    setVerifications(ver.verifications);
    setDisputes(disp.disputes);
    setFlaggedMsgs(disp.flaggedMessages);
    setItems(it.items);
    setUsers(us.users);
    setAiLogs(ai.logs);
    setWeights(ai.weights);
    setCampusCfg({
      campusName: camp.campus.campusName,
      shortName: camp.campus.shortName,
      centerLat: camp.campus.centerLat,
      centerLng: camp.campus.centerLng,
      geofenceRadiusKm: camp.campus.geofenceRadiusKm,
    });
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleResolveVerification = async (matchId: number, decision: 'approve' | 'reject') => {
    await apiFetch(`/admin/verifications/${matchId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ decision, admin_notes: `Admin ${decision}d from console` }),
    });
    setStatusMsg(`Verification #${matchId} ${decision}d.`);
    loadAll();
  };

  const handleResolveDispute = async (id: number, status: 'resolved' | 'dismissed') => {
    await apiFetch(`/admin/disputes/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, admin_resolution: `Marked ${status} by administrator.` }),
    });
    loadAll();
  };

  const handleRemoveItem = async (type: string, id: number) => {
    if (!window.confirm('Remove this listing?')) return;
    await apiFetch(`/admin/items/${type}/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const handleToggleSuspend = async (userId: number) => {
    await apiFetch(`/admin/users/${userId}/toggle-suspend`, { method: 'POST' });
    loadAll();
  };

  const handleUpdateWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ weights: typeof weights; reEvaluation?: { evaluatedPairs: number } }>(
      '/admin/settings/weights',
      {
        method: 'PUT',
        body: JSON.stringify({ ...weights, reEvaluate: true }),
      }
    );
    setWeights(res.weights);
    setStatusMsg(
      `AI scoring weights updated and ${res.reEvaluation?.evaluatedPairs ?? 0} pairs re-evaluated.`
    );
    loadAll();
  };

  const handleUpdateCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/settings/campus', {
      method: 'PUT',
      body: JSON.stringify(campusCfg),
    });
    setStatusMsg(`Campus geofence updated for "${campusCfg.campusName}".`);
    loadAll();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 flex items-center gap-2">
            <ShieldAlert className="h-7 w-7 text-electric-600" />
            Administrator Control Center
          </h1>
          <p className="text-sm text-slate-500">
            Platform analytics, AI matching oversight, verification escalations, moderation, and system settings.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'analytics', label: 'Analytics' },
            { id: 'verifications', label: 'Verifications' },
            { id: 'disputes', label: 'Disputes & Flags' },
            { id: 'listings', label: 'All Listings' },
            { id: 'users', label: 'Users' },
            { id: 'ai', label: 'AI Engine & Logs' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-navy-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-tealaccent-200 bg-tealaccent-50 px-4 py-3 text-sm text-tealaccent-800">
          {statusMsg}
        </div>
      )}

      {/* KPIs */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Users', val: overview.kpis.totalUsers },
            { label: 'Lost Reports', val: overview.kpis.totalLost },
            { label: 'Found Reports', val: overview.kpis.totalFound },
            { label: 'AI Matches', val: overview.kpis.totalMatches },
            { label: 'Recovery %', val: `${overview.kpis.recoveryPercentage}%` },
            { label: 'Pending Verify', val: overview.kpis.pendingVerifications },
            { label: 'Alerts / Flags', val: overview.kpis.suspiciousActivities },
          ].map((k) => (
            <div key={k.label} className="card-surface p-4">
              <div className="text-xl font-extrabold text-navy-900">{k.val}</div>
              <div className="text-[11px] font-medium text-slate-500 mt-0.5">{k.label}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'analytics' && overview && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="card-surface p-6">
            <h2 className="text-sm font-bold text-navy-900 flex items-center gap-2 mb-4">
              <BarChart3 className="h-4 w-4 text-electric-600" />
              Most Frequently Lost Categories
            </h2>
            <div className="space-y-3">
              {overview.categoryBreakdown.map((c) => (
                <div key={c.category}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">{c.category}</span>
                    <span className="font-bold text-navy-900">{c.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-electric-600"
                      style={{ width: `${Math.min(100, c.count * 25)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="text-sm font-bold text-navy-900 flex items-center gap-2 mb-4">
              <Activity className="h-4 w-4 text-tealaccent-600" />
              High-Activity Areas
            </h2>
            <div className="space-y-2.5">
              {overview.areaHotspots.map((a) => (
                <div key={`${a.area}-${a.city}`} className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-navy-900">{a.area}, {a.city}</span>
                  <span className="rounded-full bg-tealaccent-100 px-2 py-0.5 font-bold text-tealaccent-800">
                    {a.count} reports
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="text-sm font-bold text-navy-900 mb-4">Monthly Recovery Trends</h2>
            {overview.monthlyTrends.length === 0 ? (
              <p className="text-xs text-slate-500">No recovery trend records yet.</p>
            ) : (
              <div className="space-y-2.5">
                {overview.monthlyTrends.map((m) => (
                  <div key={m.month} className="rounded-xl border border-slate-200 p-3 text-xs">
                    <div className="flex justify-between font-bold text-navy-900">
                      <span>{m.month}</span>
                      <span>{m.recovered_cases} / {m.total_cases} recovered</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'verifications' && (
        <div className="card-surface p-6 space-y-3">
          <h2 className="text-base font-bold text-navy-900">Verification & High-Value Escalations</h2>
          {verifications.length === 0 ? (
            <p className="text-sm text-slate-500">No verification sessions yet.</p>
          ) : (
            <div className="space-y-3">
              {verifications.map((v) => (
                <div key={String(v.id)} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-navy-900">{String(v.lost_item_name)}</span>
                      <StatusPill status={String(v.status)} />
                    </div>
                    <div className="mt-1 text-slate-500">
                      Claimant: {String(v.claimant_name)} ({String(v.claimant_email)}) • Category: {String(v.category)} • Attempts: {String(v.attempts_used)}/{String(v.max_attempts)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleResolveVerification(Number(v.match_id), 'approve')}
                      className="btn-teal py-1.5 px-3 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      onClick={() => handleResolveVerification(Number(v.match_id), 'reject')}
                      className="btn-outline py-1.5 px-3 text-xs text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'disputes' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card-surface p-6 space-y-3">
            <h2 className="text-base font-bold text-navy-900">Reports & Disputes</h2>
            {disputes.length === 0 ? (
              <p className="text-xs text-slate-500">No open reports or disputes.</p>
            ) : (
              disputes.map((d) => (
                <div key={String(d.id)} className="rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-navy-900">
                      {String(d.target_type)} #{String(d.target_id)} — {String(d.reason)}
                    </span>
                    <StatusPill status={String(d.status)} />
                  </div>
                  <p className="text-slate-600">{String(d.details)}</p>
                  <div className="flex gap-2">
                    <button onClick={() => handleResolveDispute(Number(d.id), 'resolved')} className="btn-teal py-1 px-2.5 text-[11px]">
                      Resolve
                    </button>
                    <button onClick={() => handleResolveDispute(Number(d.id), 'dismissed')} className="btn-outline py-1 px-2.5 text-[11px]">
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card-surface p-6 space-y-3">
            <h2 className="text-base font-bold text-navy-900">Flagged Suspicious Messages</h2>
            {flaggedMsgs.length === 0 ? (
              <p className="text-xs text-slate-500">No suspicious messages flagged by AI moderation.</p>
            ) : (
              flaggedMsgs.map((m) => (
                <div key={String(m.id)} className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs">
                  <div className="font-bold text-navy-900">
                    Sender: {String(m.sender_name || 'User')} (Match #{String(m.match_id)})
                  </div>
                  <p className="mt-1 text-slate-700">"{String(m.content)}"</p>
                  <p className="mt-1 font-semibold text-amber-800">{String(m.suspicious_reason)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <div className="card-surface p-6 overflow-x-auto">
          <h2 className="text-base font-bold text-navy-900 mb-4">All Lost & Found Reports</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Area</th>
                <th className="py-2 pr-3">Reporter</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => (
                <tr key={`${it.type}-${it.id}`}>
                  <td className="py-2.5 pr-3 font-bold uppercase">{String(it.type)}</td>
                  <td className="py-2.5 pr-3 font-semibold text-navy-900">{String(it.item_name)}</td>
                  <td className="py-2.5 pr-3">{String(it.category)}</td>
                  <td className="py-2.5 pr-3">{String(it.area)}</td>
                  <td className="py-2.5 pr-3">{String(it.reporter_name)}</td>
                  <td className="py-2.5 pr-3">
                    <StatusPill status={String(it.status)} />
                  </td>
                  <td className="py-2.5">
                    <button
                      onClick={() => handleRemoveItem(String(it.type), Number(it.id))}
                      className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="card-surface p-6 overflow-x-auto">
          <h2 className="text-base font-bold text-navy-900 flex items-center gap-2 mb-4">
            <Users className="h-4 w-4 text-electric-600" />
            Registered Users
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Email</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={String(u.id)}>
                  <td className="py-2.5 pr-3 font-semibold text-navy-900">{String(u.full_name)}</td>
                  <td className="py-2.5 pr-3">{String(u.email)}</td>
                  <td className="py-2.5 pr-3 uppercase font-bold">{String(u.role)}</td>
                  <td className="py-2.5 pr-3">{String(u.preferred_notification_method)}</td>
                  <td className="py-2.5 pr-3">
                    <StatusPill status={u.is_suspended ? 'suspended' : 'active'} />
                  </td>
                  <td className="py-2.5">
                    {u.role !== 'admin' && (
                      <button
                        onClick={() => handleToggleSuspend(Number(u.id))}
                        className="text-electric-600 font-semibold hover:underline"
                      >
                        {u.is_suspended ? 'Reinstate' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ai' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6">
            <form onSubmit={handleUpdateWeights} className="card-surface p-6 space-y-4">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <Sliders className="h-4 w-4 text-electric-600" />
                AI Matching Weights
              </h2>
              <p className="text-xs text-slate-500">
                Adjust scoring weights and automatically re-evaluate all active lost/found pairs.
              </p>
              {(['image', 'description', 'location', 'timestamp', 'category'] as const).map((k) => (
                <div key={k}>
                  <div className="flex justify-between text-xs font-semibold mb-1 capitalize">
                    <span>{k}</span>
                    <span>{Math.round(weights[k] * 100)}%</span>
                  </div>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={weights[k]}
                    onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })}
                    className="input-field py-1.5 text-xs"
                  />
                </div>
              ))}
              <button type="submit" className="btn-primary w-full text-xs">
                Save Weights & Re-Evaluate
              </button>
            </form>

            <form onSubmit={handleUpdateCampus} className="card-surface p-6 space-y-3">
              <h2 className="text-base font-bold text-navy-900">Campus Geofence Settings</h2>
              <p className="text-xs text-slate-500">
                Restricts reporting and map discovery strictly to your campus boundary.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Campus Name</label>
                <input
                  type="text"
                  required
                  value={campusCfg.campusName}
                  onChange={(e) => setCampusCfg({ ...campusCfg, campusName: e.target.value })}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Center Lat</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={campusCfg.centerLat}
                    onChange={(e) => setCampusCfg({ ...campusCfg, centerLat: Number(e.target.value) })}
                    className="input-field py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Center Lng</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={campusCfg.centerLng}
                    onChange={(e) => setCampusCfg({ ...campusCfg, centerLng: Number(e.target.value) })}
                    className="input-field py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Campus Radius (km)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="15"
                  required
                  value={campusCfg.geofenceRadiusKm}
                  onChange={(e) => setCampusCfg({ ...campusCfg, geofenceRadiusKm: Number(e.target.value) })}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <button type="submit" className="btn-teal w-full text-xs">
                Save Campus Boundary
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 card-surface p-6 space-y-3">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-tealaccent-600" />
              Autonomous AI Agent Activity Log
            </h2>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
              {aiLogs.map((log) => (
                <div key={String(log.id)} className="rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between font-bold text-navy-900">
                    <span>{String(log.workflow_name)}</span>
                    <span className="text-[11px] font-normal text-slate-400">
                      {new Date(String(log.created_at) + 'Z').toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{String(log.summary)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
