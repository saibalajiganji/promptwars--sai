import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  MapPin,
  MessageSquare,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { MatchRecord } from '../types';
import { ConfidenceBadge, StatusPill } from '../components/ConfidenceBadge';

export const MatchDetailsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbackNote, setFeedbackNote] = useState('');

  const load = () => {
    setLoading(true);
    apiFetch<{ match: MatchRecord }>(`/matches/${id}`)
      .then((res) => setMatch(res.match))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load match'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [id]);

  const handleDecision = async (decision: 'accepted' | 'rejected') => {
    try {
      await apiFetch(`/matches/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, feedback_note: feedbackNote }),
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision update failed');
    }
  };

  const handleOpenMessaging = async () => {
    try {
      const res = await apiFetch<{ conversation: { id: number } }>('/messages/conversations/ensure', {
        method: 'POST',
        body: JSON.stringify({ matchId: Number(id) }),
      });
      navigate(`/messages/${res.conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot open messaging yet');
    }
  };

  const handleFlagMatch = async () => {
    const reason = window.prompt('Describe why you want to report this match or listing:') || '';
    if (!reason.trim()) return;
    try {
      await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({
          target_type: 'match',
          target_id: Number(id),
          reason: reason.trim(),
          details: 'Reported from Match Details view',
        }),
      });
      alert('Safety report submitted to administrators.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report submission failed');
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-slate-500">Loading match analysis...</div>;
  }

  if (!match) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="card-surface p-8 text-center text-rose-600">{error || 'Match not found'}</div>
      </div>
    );
  }

  const isVerified = match.verification_status === 'Verification Passed';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/matches" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900">
          <ArrowLeft className="h-4 w-4" />
          Back to AI Matches
        </Link>
        <button onClick={handleFlagMatch} className="btn-outline py-1.5 px-3 text-xs text-rose-600">
          <ShieldAlert className="h-3.5 w-3.5" />
          Report Suspicious Listing
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {/* Score Banner */}
      <div className="card-surface p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <ConfidenceBadge score={match.overall_score} label={match.confidence_label} />
              <StatusPill status={match.status} />
              <StatusPill status={match.verification_status} />
            </div>
            <h1 className="mt-3 text-2xl font-extrabold text-navy-900">
              Match #{match.id}: {match.lost_item.item_name} ↔ {match.found_item.item_name}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Scores represent candidate similarity only, never proof of ownership. Complete protected verification before handover.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {match.viewer_role_in_match === 'owner' && (
              <Link to={`/verification/${match.id}`} className="btn-primary text-xs">
                <ShieldCheck className="h-4 w-4" />
                {isVerified ? 'View Verification' : 'Start Ownership Verification'}
              </Link>
            )}
            {isVerified && (
              <button onClick={handleOpenMessaging} className="btn-teal text-xs">
                <MessageSquare className="h-4 w-4" />
                Secure Messages
              </button>
            )}
            <Link to={`/recovery/${match.id}`} className="btn-navy text-xs">
              <PackageCheck className="h-4 w-4" />
              Recovery Tracker
            </Link>
          </div>
        </div>

        {/* AI Explanation */}
        <div className="mt-6 rounded-2xl border border-electric-100 bg-electric-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-navy-900 mb-1.5">
            <Cpu className="h-4 w-4 text-electric-600" />
            AI Matching Reasoning & Parameter Breakdown
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{match.ai_explanation}</p>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2 text-xs text-slate-600">
            {match.matching_highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-tealaccent-600 shrink-0 mt-0.5" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Side-by-Side Comparison */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-surface p-6">
          <span className="inline-block rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700">
            Lost Item Report
          </span>
          <h2 className="mt-2 text-lg font-bold text-navy-900">{match.lost_item.item_name}</h2>
          <p className="text-xs text-slate-500">
            {match.lost_item.category} • {match.lost_item.brand_model || 'Brand N/A'} • {match.lost_item.colour}
          </p>
          {match.lost_item.images.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              {match.lost_item.images.map((img) => (
                <img
                  key={img.id}
                  src={img.file_path}
                  alt={img.original_name}
                  className="h-24 w-full rounded-xl object-cover border border-slate-200"
                />
              ))}
            </div>
          )}
          <p className="mt-4 text-sm text-slate-700">{match.lost_item.description}</p>
          <div className="mt-4 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-rose-500" />
              Approx Area: {match.lost_item.area}, {match.lost_item.city}
            </div>
            <div>Date Lost: {match.lost_item.date_lost} {match.lost_item.time_lost}</div>
            {match.lost_item.identifying_characteristics && (
              <div>Characteristics: {match.lost_item.identifying_characteristics}</div>
            )}
          </div>
        </div>

        <div className="card-surface p-6">
          <span className="inline-block rounded-full bg-tealaccent-50 px-2.5 py-0.5 text-xs font-bold text-tealaccent-700">
            Found Item Report
          </span>
          <h2 className="mt-2 text-lg font-bold text-navy-900">{match.found_item.item_name}</h2>
          <p className="text-xs text-slate-500">
            {match.found_item.category} • {match.found_item.brand_model || 'Brand N/A'} • {match.found_item.colour}
          </p>
          {match.found_item.images.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              {match.found_item.images.map((img) => (
                <img
                  key={img.id}
                  src={img.file_path}
                  alt={img.original_name}
                  className="h-24 w-full rounded-xl object-cover border border-slate-200"
                />
              ))}
            </div>
          )}
          <p className="mt-4 text-sm text-slate-700">{match.found_item.description}</p>
          <div className="mt-4 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-tealaccent-600" />
              Approx Area: {match.found_item.area}, {match.found_item.city}
            </div>
            <div>Date Found: {match.found_item.date_found} {match.found_item.time_found}</div>
            <div>Possession Status: {match.found_item.possession_status}</div>
            <div>Preferred Handover: {match.found_item.preferred_handover_location}</div>
          </div>
        </div>
      </div>

      {/* Feedback & Match Decision */}
      <div className="card-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1">
          <h3 className="text-sm font-bold text-navy-900">Match Feedback (Improves AI Matching Accuracy)</h3>
          <input
            type="text"
            value={feedbackNote}
            onChange={(e) => setFeedbackNote(e.target.value)}
            placeholder="Optional note on why this match is accurate or inaccurate..."
            className="input-field mt-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button onClick={() => handleDecision('accepted')} className="btn-teal text-xs">
            <CheckCircle2 className="h-4 w-4" />
            Accept Candidate
          </button>
          <button onClick={() => handleDecision('rejected')} className="btn-outline text-xs text-rose-600">
            <XCircle className="h-4 w-4" />
            Reject Match
          </button>
        </div>
      </div>
    </div>
  );
};
