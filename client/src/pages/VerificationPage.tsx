import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Lock, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { StatusPill } from '../components/ConfidenceBadge';

interface VerificationState {
  session: {
    id: number;
    match_id: number;
    status: string;
    attempts_used: number;
    max_attempts: number;
    current_question_index: number;
    requires_admin_review: number;
    admin_notes: string;
  } | null;
  questions: Array<{
    id: number;
    question_order: number;
    question_text: string;
    is_high_value_check: number;
  }>;
  responses: Array<{
    id: number;
    question_id: number;
    answer_text: string;
    attempt_number: number;
    ai_evaluation_score: number;
    ai_evaluation_reasoning: string;
    outcome: string;
    created_at: string;
  }>;
  readOnlyFinderView?: boolean;
}

export const VerificationPage: React.FC = () => {
  const { matchId } = useParams();
  const navigate = useNavigate();

  const [state, setState] = useState<VerificationState | null>(null);
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const startOrLoad = () => {
    setLoading(true);
    apiFetch<VerificationState>(`/matches/${matchId}/verification/start`, { method: 'POST' })
      .then(setState)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to start verification'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (matchId) startOrLoad();
  }, [matchId]);

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      const updated = await apiFetch<VerificationState>(`/matches/${matchId}/verification/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer }),
      });
      setState(updated);
      setAnswer('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit answer');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-500">Initializing AI Verification Agent...</div>;
  }

  const session = state?.session;
  const currentQuestion =
    session && state?.questions.length
      ? state.questions[Math.min(session.current_question_index, state.questions.length - 1)]
      : null;

  const isFinalized =
    session?.status === 'Verification Passed' ||
    session?.status === 'Verification Failed' ||
    session?.status === 'Admin Review Required';

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <Link to={`/matches/${matchId}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy-900">
          <ArrowLeft className="h-4 w-4" />
          Back to Match Details
        </Link>
        {session && <StatusPill status={session.status} />}
      </div>

      <div className="card-surface p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-tealaccent-400 shrink-0">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-navy-900">AI Ownership Verification</h1>
            <p className="mt-1 text-sm text-slate-600">
              Questions are asked one at a time. Confidential owner details and finder notes are never exposed.
            </p>
          </div>
        </div>

        {session && (
          <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs">
            <div>
              <div className="text-slate-500">Verification Status</div>
              <div className="mt-0.5 font-bold text-navy-900">{session.status}</div>
            </div>
            <div>
              <div className="text-slate-500">Attempts Used</div>
              <div className="mt-0.5 font-bold text-navy-900">
                {session.attempts_used} / {session.max_attempts}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Question Progress</div>
              <div className="mt-0.5 font-bold text-navy-900">
                {Math.min(session.current_question_index + 1, Math.max(1, state?.questions.length || 1))} of{' '}
                {state?.questions.length || 1}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
        )}

        {state?.readOnlyFinderView ? (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            As the finder, you do not answer verification questions. Once the claimant completes verification, you will be
            notified so you can safely coordinate handover.
          </div>
        ) : session?.status === 'Verification Passed' ? (
          <div className="mt-6 rounded-2xl border border-tealaccent-200 bg-tealaccent-50 p-6">
            <div className="flex items-center gap-2 text-tealaccent-800 font-bold text-base">
              <CheckCircle2 className="h-5 w-5 text-tealaccent-600" />
              Verification Passed
            </div>
            <p className="mt-1.5 text-sm text-tealaccent-900">
              Ownership consistency is confirmed. You can now open secure messaging and schedule a public handover.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button onClick={() => navigate(`/recovery/${matchId}`)} className="btn-teal text-xs">
                Schedule Handover in Recovery Tracker
              </button>
              <Link to={`/matches/${matchId}`} className="btn-outline text-xs">
                Open Match & Messaging
              </Link>
            </div>
          </div>
        ) : session?.status === 'Admin Review Required' ? (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <div className="flex items-center gap-2 text-amber-800 font-bold text-base">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Admin Review Required
            </div>
            <p className="mt-1.5 text-sm text-amber-900">
              For high-value items, identity documents, or uncertain responses, FINDIT AI escalates verification to a
              human administrator to prevent false handovers.
            </p>
          </div>
        ) : session?.status === 'Verification Failed' ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6">
            <div className="font-bold text-rose-800">Verification Failed</div>
            <p className="mt-1 text-sm text-rose-700">
              Maximum verification attempts were reached without sufficient ownership confirmation. An administrator can
              review this case if needed.
            </p>
          </div>
        ) : currentQuestion ? (
          <form onSubmit={handleSubmitAnswer} className="mt-6 space-y-4">
            <div className="rounded-2xl border border-electric-200 bg-electric-50/50 p-5">
              <div className="flex items-center justify-between text-xs font-bold text-electric-700 mb-1.5">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Verification Question #{currentQuestion.question_order + 1}
                </span>
                {Boolean(currentQuestion.is_high_value_check) && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
                    High-Value Security Check
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-navy-900">{currentQuestion.question_text}</p>
            </div>

            {!isFinalized && (
              <>
                <textarea
                  required
                  rows={3}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Enter your detailed answer here..."
                  className="input-field"
                />
                <button type="submit" disabled={submitting} className="btn-primary">
                  <Send className="h-4 w-4" />
                  {submitting ? 'Evaluating Answer...' : 'Submit Verification Answer'}
                </button>
              </>
            )}
          </form>
        ) : null}

        {/* Evaluation History */}
        {state?.responses && state.responses.length > 0 && (
          <div className="mt-8 border-t border-slate-100 pt-6">
            <h2 className="text-sm font-bold text-navy-900 flex items-center gap-2 mb-3">
              <ShieldCheck className="h-4 w-4 text-electric-600" />
              AI Evaluation Log
            </h2>
            <div className="space-y-2.5">
              {state.responses.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy-900">Attempt #{r.attempt_number}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">Consistency: {Math.round(r.ai_evaluation_score * 100)}%</span>
                      <StatusPill status={r.outcome} />
                    </div>
                  </div>
                  <p className="mt-1.5 text-slate-700">Your answer: "{r.answer_text}"</p>
                  <p className="mt-1 text-slate-500">{r.ai_evaluation_reasoning}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
