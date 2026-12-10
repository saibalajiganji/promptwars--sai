import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  MessageSquare,
  Send,
  ShieldBan,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api';
import { StatusPill } from '../components/ConfidenceBadge';

interface ConversationSummary {
  id: number;
  match_id: number;
  lost_item_name: string;
  found_item_name: string;
  overall_score: number;
  verification_status: string;
  status: string;
  owner_consent: boolean;
  finder_consent: boolean;
  my_role: 'owner' | 'finder';
  other_party_label: string;
  ai_summary: string;
}

interface ChatMessage {
  id: number;
  sender_role: 'user' | 'ai_agent' | 'system';
  sender_user_id: number | null;
  content: string;
  is_flagged_suspicious: number;
  suspicious_reason: string;
  created_at: string;
}

export const MessagesPage: React.FC = () => {
  const { conversationId } = useParams();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConv, setActiveConv] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestedResponses, setSuggestedResponses] = useState<string[]>([]);
  const [safeTips, setSafeTips] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const loadList = async () => {
    const res = await apiFetch<{ conversations: ConversationSummary[] }>('/messages/conversations');
    setConversations(res.conversations);
    if (!conversationId && res.conversations.length > 0) {
      navigate(`/messages/${res.conversations[0].id}`, { replace: true });
    }
  };

  const loadThread = async (cid: string) => {
    try {
      const res = await apiFetch<{
        conversation: ConversationSummary;
        messages: ChatMessage[];
        suggestedResponses: string[];
        safeHandoverTips: string[];
      }>(`/messages/conversations/${cid}`);
      setActiveConv(res.conversation);
      setMessages(res.messages);
      setSuggestedResponses(res.suggestedResponses);
      setSafeTips(res.safeHandoverTips);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation');
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    loadThread(conversationId);
    const interval = setInterval(() => loadThread(conversationId), 5000);
    return () => clearInterval(interval);
  }, [conversationId]);

  const grantConsent = async () => {
    if (!activeConv) return;
    await apiFetch(`/messages/conversations/${activeConv.id}/consent`, { method: 'POST' });
    await loadThread(String(activeConv.id));
    await loadList();
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !text.trim()) return;
    setError('');
    try {
      await apiFetch(`/messages/conversations/${activeConv.id}/send`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      setText('');
      await loadThread(String(activeConv.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  const handleBlock = async () => {
    if (!activeConv) return;
    const reason = window.prompt('Reason for blocking & reporting this user:') || 'Suspicious behavior';
    await apiFetch(`/messages/conversations/${activeConv.id}/block`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    await loadThread(String(activeConv.id));
  };

  const hasMyConsent = activeConv
    ? activeConv.my_role === 'owner'
      ? activeConv.owner_consent
      : activeConv.finder_consent
    : false;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-navy-900 flex items-center gap-2">
          <MessageSquare className="h-6 w-6 text-electric-600" />
          AI-Assisted Secure Messaging
        </h1>
        <p className="text-sm text-slate-500">
          Protected communication opened after ownership verification. Suspicious messages are automatically screened.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Conversation List */}
        <div className="lg:col-span-4 space-y-2.5">
          {conversations.length === 0 ? (
            <div className="card-surface p-6 text-sm text-slate-500">
              No active conversations yet. Pass ownership verification on an AI match to unlock secure messaging.
              <div className="mt-3">
                <Link to="/matches" className="btn-primary text-xs">
                  View AI Matches
                </Link>
              </div>
            </div>
          ) : (
            conversations.map((c) => (
              <Link
                key={c.id}
                to={`/messages/${c.id}`}
                className={`block card-surface p-4 ${
                  String(c.id) === conversationId ? 'border-electric-500 ring-2 ring-electric-500/20' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-navy-900 truncate">{c.lost_item_name}</span>
                  <StatusPill status={c.status} />
                </div>
                <div className="mt-1 text-xs text-slate-500">{c.other_party_label}</div>
                <p className="mt-2 text-xs text-slate-600 line-clamp-2">{c.ai_summary}</p>
              </Link>
            ))
          )}
        </div>

        {/* Thread & AI Assistant */}
        <div className="lg:col-span-8">
          {activeConv ? (
            <div className="card-surface flex flex-col overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-navy-900">
                    {activeConv.lost_item_name} — {activeConv.other_party_label}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-electric-600" />
                    <span>AI Summary: {activeConv.ai_summary}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link to={`/recovery/${activeConv.match_id}`} className="btn-teal py-1.5 px-3 text-xs">
                    Schedule Handover
                  </Link>
                  {activeConv.status !== 'blocked' && (
                    <button onClick={handleBlock} className="btn-outline py-1.5 px-3 text-xs text-rose-600">
                      <ShieldBan className="h-3.5 w-3.5" />
                      Block & Report
                    </button>
                  )}
                </div>
              </div>

              {/* Safe Handover Guidance */}
              <div className="border-b border-tealaccent-100 bg-tealaccent-50/50 px-4 py-2.5 text-xs text-tealaccent-900">
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-tealaccent-600" />
                  Safe Handover Checklist
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                  {safeTips.map((tip, idx) => (
                    <span key={idx}>• {tip}</span>
                  ))}
                </div>
              </div>

              {/* Messages Feed */}
              <div className="p-4 space-y-3 min-h-[280px] max-h-[420px] overflow-y-auto bg-white">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl p-3.5 text-sm ${
                      m.sender_role === 'ai_agent'
                        ? 'bg-electric-50 border border-electric-100 text-navy-900'
                        : m.is_flagged_suspicious
                        ? 'bg-amber-50 border border-amber-300 text-slate-900'
                        : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                      <span className="flex items-center gap-1">
                        {m.sender_role === 'ai_agent' && <Bot className="h-3.5 w-3.5 text-electric-600" />}
                        {m.sender_role === 'ai_agent' ? 'FINDIT AI Assistant' : 'Participant'}
                      </span>
                      <span>{new Date(m.created_at + 'Z').toLocaleTimeString()}</span>
                    </div>
                    <p>{m.content}</p>
                    {Boolean(m.is_flagged_suspicious) && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        AI Safety Alert: {m.suspicious_reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Consent Gate or Composer */}
              {activeConv.status === 'blocked' ? (
                <div className="border-t border-slate-200 bg-rose-50 p-4 text-center text-xs font-semibold text-rose-700">
                  This conversation has been blocked and reported to administrators.
                </div>
              ) : !hasMyConsent ? (
                <div className="border-t border-slate-200 bg-slate-50 p-5 text-center space-y-2.5">
                  <p className="text-xs text-slate-600">
                    Privacy Consent Required: Confirm you consent to exchange recovery coordination messages without
                    sharing sensitive personal credentials.
                  </p>
                  <button onClick={grantConsent} className="btn-primary text-xs">
                    <CheckCircle2 className="h-4 w-4" />
                    I Consent to Communicate Safely
                  </button>
                </div>
              ) : (
                <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-3">
                  {suggestedResponses.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                        AI Suggested Replies (click to insert):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {suggestedResponses.map((s, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setText(s)}
                            className="rounded-full border border-electric-200 bg-white px-3 py-1 text-[11px] text-electric-700 hover:bg-electric-50 text-left"
                          >
                            {s.slice(0, 70)}...
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <form onSubmit={sendMessage} className="flex gap-2">
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="Write a polite message to coordinate safe handover..."
                      className="input-field"
                    />
                    <button type="submit" className="btn-primary shrink-0">
                      <Send className="h-4 w-4" />
                      Send
                    </button>
                  </form>
                </div>
              )}
            </div>
          ) : (
            <div className="card-surface p-10 text-center text-sm text-slate-500">
              Select a conversation to view messages.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
