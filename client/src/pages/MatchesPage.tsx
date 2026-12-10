import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, MapPin, ShieldCheck, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../api';
import { MatchRecord } from '../types';
import { ConfidenceBadge, StatusPill } from '../components/ConfidenceBadge';

export const MatchesPage: React.FC = () => {
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterConfidence, setFilterConfidence] = useState('all');

  const loadMatches = () => {
    setLoading(true);
    apiFetch<{ matches: MatchRecord[] }>('/matches')
      .then((res) => setMatches(res.matches))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load matches'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMatches();
  }, []);

  const handleDecision = async (matchId: number, decision: 'accepted' | 'rejected') => {
    try {
      await apiFetch(`/matches/${matchId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const filtered = matches.filter((m) => {
    if (filterConfidence === 'high') return m.overall_score >= 75;
    if (filterConfidence === 'possible') return m.overall_score >= 50 && m.overall_score < 75;
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 flex items-center gap-2">
            <Sparkles className="h-7 w-7 text-electric-600" />
            AI Discovered Matches
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Candidate matches ranked by multi-modal confidence (Image 30% • NLP 30% • Geo 20% • Time 10% • Category 10%).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {['all', 'high', 'possible'].map((f) => (
            <button
              key={f}
              onClick={() => setFilterConfidence(f)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize transition ${
                filterConfidence === f
                  ? 'bg-navy-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f === 'all' ? 'All Matches' : f === 'high' ? 'High (75%+)' : 'Possible (50–74%)'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <p className="text-sm text-slate-500">No AI matches found in this filter.</p>
          <div className="mt-4 flex justify-center gap-3">
            <Link to="/report-lost" className="btn-primary text-xs">
              Report Lost Item
            </Link>
            <Link to="/report-found" className="btn-teal text-xs">
              Report Found Item
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((m) => (
            <div key={m.id} className="card-surface p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ConfidenceBadge score={m.overall_score} label={m.confidence_label} />
                  <StatusPill status={m.status} />
                  <span className="text-xs font-medium text-slate-500">
                    Verification: <strong className="text-navy-900">{m.verification_status}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/matches/${m.id}`} className="btn-outline py-1.5 px-3 text-xs">
                    Match Details
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {m.viewer_role_in_match === 'owner' && m.status !== 'rejected' && (
                    <Link to={`/verification/${m.id}`} className="btn-primary py-1.5 px-3 text-xs">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {m.verification_status === 'Verification Passed' ? 'Verified' : 'Verify Ownership'}
                    </Link>
                  )}
                  {m.status !== 'rejected' && m.status !== 'recovered' && (
                    <>
                      <button
                        onClick={() => handleDecision(m.id, 'accepted')}
                        className="btn-teal py-1.5 px-3 text-xs"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </button>
                      <button
                        onClick={() => handleDecision(m.id, 'rejected')}
                        className="btn-outline py-1.5 px-3 text-xs text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl bg-rose-50/40 border border-rose-100 p-3.5">
                  <div className="h-16 w-16 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0">
                    {m.lost_item.images[0] ? (
                      <img src={m.lost_item.images[0].file_path} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-slate-400">No Img</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-rose-600">Lost Report</span>
                    <h3 className="font-bold text-sm text-navy-900">{m.lost_item.item_name}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{m.lost_item.description}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <MapPin className="h-3 w-3" /> {m.lost_item.area}, {m.lost_item.city} • {m.lost_item.date_lost}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl bg-tealaccent-50/40 border border-tealaccent-100 p-3.5">
                  <div className="h-16 w-16 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0">
                    {m.found_item.images[0] ? (
                      <img src={m.found_item.images[0].file_path} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-slate-400">No Img</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-tealaccent-700">Found Report</span>
                    <h3 className="font-bold text-sm text-navy-900">{m.found_item.item_name}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{m.found_item.description}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <MapPin className="h-3 w-3" /> {m.found_item.area}, {m.found_item.city} • {m.found_item.date_found}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { label: 'Image (30%)', val: m.image_score },
                  { label: 'NLP Desc (30%)', val: m.description_score },
                  { label: 'Location (20%)', val: m.location_score },
                  { label: 'Time (10%)', val: m.timestamp_score },
                  { label: 'Category (10%)', val: m.category_score },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-slate-50 px-3 py-2">
                    <div className="flex justify-between text-[11px] font-medium text-slate-600">
                      <span>{s.label}</span>
                      <span className="font-bold text-navy-900">{Math.round(s.val)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div className="h-full rounded-full bg-electric-600" style={{ width: `${s.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
