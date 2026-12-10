import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Calendar, CheckCircle2, MapPin, PackageCheck, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import { StatusPill } from '../components/ConfidenceBadge';

interface RecoveryItem {
  id: number;
  match_id: number;
  current_stage: number;
  stage_label: string;
  lost_item_name: string;
  found_item_name: string;
  verification_status: string;
  suggested_handover_location: string;
  scheduled_datetime: string;
  owner_confirmed_handover: boolean;
  finder_confirmed_handover: boolean;
  preferred_handover_location?: string;
  viewer_role_in_match?: 'owner' | 'finder' | 'admin';
  has_dispute?: boolean;
}

interface RecoveryStage {
  stage: number;
  label: string;
}

interface HistoryRow {
  id: number;
  stage_number: number;
  stage_label: string;
  actor_type: string;
  notes: string;
  created_at: string;
}

export const RecoveryPage: React.FC = () => {
  const { matchId } = useParams();
  const navigate = useNavigate();

  const [list, setList] = useState<RecoveryItem[]>([]);
  const [stages, setStages] = useState<RecoveryStage[]>([]);
  const [detail, setDetail] = useState<RecoveryItem | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);

  const [handoverLocation, setHandoverLocation] = useState('');
  const [scheduledDatetime, setScheduledDatetime] = useState('2026-12-12T15:00');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const loadList = async () => {
    const res = await apiFetch<{ recoveries: RecoveryItem[]; stages: RecoveryStage[] }>('/recovery');
    setList(res.recoveries);
    setStages(res.stages);
    if (!matchId && res.recoveries.length > 0) {
      navigate(`/recovery/${res.recoveries[0].match_id}`, { replace: true });
    }
  };

  const loadDetail = async (mid: string) => {
    setError('');
    try {
      const res = await apiFetch<{
        recovery: RecoveryItem;
        history: HistoryRow[];
        stages: RecoveryStage[];
      }>(`/recovery/${mid}`);
      setDetail(res.recovery);
      setHistory(res.history);
      setStages(res.stages);
      setHandoverLocation(
        res.recovery.suggested_handover_location || res.recovery.preferred_handover_location || ''
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recovery tracker');
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    if (matchId) loadDetail(matchId);
  }, [matchId]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError('');
    setStatusMsg('');
    try {
      await apiFetch(`/recovery/${detail.match_id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          suggested_handover_location: handoverLocation,
          scheduled_datetime: scheduledDatetime,
        }),
      });
      setStatusMsg('Handover meeting scheduled and notification sent.');
      await loadDetail(String(detail.match_id));
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scheduling failed');
    }
  };

  const handleConfirmHandover = async () => {
    if (!detail) return;
    setError('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ message: string }>(`/recovery/${detail.match_id}/confirm`, {
        method: 'POST',
      });
      setStatusMsg(res.message);
      await loadDetail(String(detail.match_id));
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed');
    }
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !feedback.trim()) return;
    await apiFetch(`/recovery/${detail.match_id}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    });
    setFeedback('');
    setStatusMsg('Feedback recorded. Thank you!');
  };

  const handleDispute = async () => {
    if (!detail) return;
    const reason = window.prompt('Brief dispute reason:') || '';
    if (!reason.trim()) return;
    const details = window.prompt('Provide details for administrator review:') || reason;
    await apiFetch(`/recovery/${detail.match_id}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ reason, details }),
    });
    setStatusMsg('Dispute escalated to administrators.');
    loadDetail(String(detail.match_id));
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-navy-900 flex items-center gap-2">
          <PackageCheck className="h-6 w-6 text-tealaccent-600" />
          Item Recovery Tracking
        </h1>
        <p className="text-sm text-slate-500">
          9-stage verified recovery workflow. Both owner and finder must confirm handover before a case closes.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {statusMsg && (
        <div className="rounded-xl border border-tealaccent-200 bg-tealaccent-50 px-4 py-3 text-sm text-tealaccent-800">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-3">
          {list.length === 0 ? (
            <div className="card-surface p-6 text-sm text-slate-500">
              No active recovery workflows yet. Accept an AI match and begin verification first.
              <div className="mt-3">
                <Link to="/matches" className="btn-primary text-xs">
                  View AI Matches
                </Link>
              </div>
            </div>
          ) : (
            list.map((r) => (
              <Link
                key={r.id}
                to={`/recovery/${r.match_id}`}
                className={`block card-surface p-4 ${
                  String(r.match_id) === matchId ? 'border-tealaccent-500 ring-2 ring-tealaccent-500/20' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-navy-900 truncate">{r.lost_item_name}</span>
                  <StatusPill status={r.stage_label} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Stage {r.current_stage} of 9 • Verification: {r.verification_status}
                </div>
              </Link>
            ))
          )}
        </div>

        <div className="lg:col-span-8">
          {detail ? (
            <div className="space-y-6">
              {/* 9-Stage Progress */}
              <div className="card-surface p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="text-lg font-bold text-navy-900">
                      {detail.lost_item_name} ↔ {detail.found_item_name}
                    </h2>
                    <p className="text-xs text-slate-500">Match #{detail.match_id}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={detail.stage_label} />
                    <button onClick={handleDispute} className="btn-outline py-1.5 px-3 text-xs text-rose-600">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Report Dispute
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-9 gap-2">
                  {stages.map((s) => {
                    const done = detail.current_stage >= s.stage;
                    const active = detail.current_stage === s.stage;
                    return (
                      <div
                        key={s.stage}
                        className={`rounded-xl p-2 text-center border text-[10px] font-semibold ${
                          active
                            ? 'border-electric-500 bg-electric-50 text-electric-700'
                            : done
                            ? 'border-tealaccent-200 bg-tealaccent-50 text-tealaccent-800'
                            : 'border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{s.stage}</div>
                        <div className="mt-0.5 leading-tight">{s.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Actions */}
              {detail.verification_status !== 'Verification Passed' ? (
                <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-amber-50/50 border-amber-200">
                  <div>
                    <h3 className="font-bold text-sm text-navy-900">Ownership Verification Required</h3>
                    <p className="text-xs text-slate-600 mt-1">
                      Complete AI ownership verification before scheduling a handover location.
                    </p>
                  </div>
                  <Link to={`/verification/${detail.match_id}`} className="btn-primary text-xs shrink-0">
                    <ShieldCheck className="h-4 w-4" />
                    Go to Verification
                  </Link>
                </div>
              ) : (
                <div className="grid gap-6 md:grid-cols-2">
                  <form onSubmit={handleSchedule} className="card-surface p-6 space-y-4">
                    <h3 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-electric-600" />
                      Schedule Public Handover
                    </h3>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Public Handover Location
                      </label>
                      <input
                        type="text"
                        required
                        value={handoverLocation}
                        onChange={(e) => setHandoverLocation(e.target.value)}
                        placeholder="e.g., Central Metro Security Helpdesk"
                        className="input-field text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Meeting Date & Time</label>
                      <input
                        type="datetime-local"
                        required
                        value={scheduledDatetime}
                        onChange={(e) => setScheduledDatetime(e.target.value)}
                        className="input-field text-xs"
                      />
                    </div>
                    <button type="submit" disabled={detail.current_stage >= 8} className="btn-primary w-full text-xs">
                      <MapPin className="h-4 w-4" />
                      Propose / Update Handover
                    </button>
                  </form>

                  <div className="card-surface p-6 space-y-4">
                    <h3 className="font-bold text-sm text-navy-900 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-tealaccent-600" />
                      Dual-Party Handover Confirmation
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                        <span>Owner Confirmed Handover</span>
                        <span className={detail.owner_confirmed_handover ? 'font-bold text-tealaccent-700' : 'text-slate-400'}>
                          {detail.owner_confirmed_handover ? 'Confirmed' : 'Pending'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                        <span>Finder Confirmed Handover</span>
                        <span className={detail.finder_confirmed_handover ? 'font-bold text-tealaccent-700' : 'text-slate-400'}>
                          {detail.finder_confirmed_handover ? 'Confirmed' : 'Pending'}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={handleConfirmHandover}
                      disabled={detail.current_stage >= 8}
                      className="btn-teal w-full text-xs"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {detail.current_stage >= 8 ? 'Recovery Completed & Closed' : 'Confirm Successful Handover'}
                    </button>

                    <form onSubmit={handleFeedback} className="pt-2 border-t border-slate-100 flex gap-2">
                      <input
                        type="text"
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        placeholder="Share recovery feedback..."
                        className="input-field text-xs py-2"
                      />
                      <button type="submit" className="btn-outline py-2 px-3 text-xs">
                        Save
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* Audit History */}
              <div className="card-surface p-6">
                <h3 className="font-bold text-sm text-navy-900 mb-3">Recovery Timeline Log</h3>
                <div className="space-y-2.5">
                  {history.map((h) => (
                    <div key={h.id} className="flex items-start justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 text-xs">
                      <div>
                        <div className="font-bold text-navy-900">
                          Stage {h.stage_number}: {h.stage_label}
                        </div>
                        <p className="text-slate-600 mt-0.5">{h.notes}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {new Date(h.created_at + 'Z').toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="card-surface p-10 text-center text-sm text-slate-500">
              Select a recovery case to view progress.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
