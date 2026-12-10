import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  HelpCircle,
  Lock,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { StatusPill } from '../components/ConfidenceBadge';
import { CampusConfig, DEFAULT_CAMPUS_CONFIG } from '../types';

interface PublicStatsResponse {
  campus?: CampusConfig;
  stats: {
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    totalRecoveries: number;
    totalUsers: number;
    recoveryRate: number;
  };
  recentReports: Array<{
    id: number;
    type: 'lost' | 'found';
    item_name: string;
    category: string;
    area: string;
    city: string;
    date: string;
    colour: string;
    status: string;
    is_demo: boolean;
    thumbnail: string | null;
  }>;
  successStories: Array<{
    id: number;
    item_name: string;
    category: string;
    city: string;
    area: string;
    overall_score: number;
    owner_feedback: string;
    is_demo: boolean;
  }>;
}

const FAQS = [
  {
    q: 'How does FINDIT AI verify ownership without leaking private details?',
    a: 'Our Verification Agent asks one targeted question at a time derived from protected ownership clues (like wallpaper, internal contents, or hidden scratches). Neither the finder nor claimant sees confidential answers.',
  },
  {
    q: 'Are exact addresses or phone numbers shared publicly?',
    a: 'No. Public listings and maps show only approximate 1 km area zones. Direct messaging and safe handover scheduling open only after ownership verification passes and both parties consent.',
  },
  {
    q: 'What happens for high-value items or identity documents?',
    a: 'High-value categories and identity documents trigger additional verification checks and can be escalated automatically to an administrator for human review before handover.',
  },
  {
    q: 'Can AI automatically declare an item recovered?',
    a: 'Never. Match confidence scores indicate similarity only. Both the owner and the finder must confirm the handover in the Recovery Tracker before a case is marked recovered.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<PublicStatsResponse | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiFetch<PublicStatsResponse>('/public/stats')
      .then(setData)
      .catch(() => setData(null));
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-tealaccent-400/30 bg-tealaccent-500/10 px-3.5 py-1 text-xs font-semibold text-tealaccent-400">
                <Sparkles className="h-3.5 w-3.5" />
                {data?.campus?.campusName || DEFAULT_CAMPUS_CONFIG.campusName} • Campus-Only AI Recovery
              </div>
              <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-tight">
                Lost Something on Campus?{' '}
                <span className="bg-gradient-to-r from-electric-400 to-tealaccent-400 bg-clip-text text-transparent">
                  Let AI Find It.
                </span>
              </h1>
              <p className="mt-5 max-w-xl text-base sm:text-lg text-slate-300 leading-relaxed">
                FINDIT AI connects students and campus staff who lost belongings with finders across your campus
                buildings—using computer vision, NLP matching, building-zone proximity, and safe campus desk handovers.
              </p>

              <div className="mt-8 flex flex-wrap gap-3.5">
                <Link
                  to={user ? '/report-lost' : '/register'}
                  className="inline-flex items-center gap-2 rounded-xl bg-electric-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-electric-500/25 hover:bg-electric-600 transition"
                >
                  Report Lost Item
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to={user ? '/report-found' : '/register'}
                  className="inline-flex items-center gap-2 rounded-xl bg-tealaccent-500 px-6 py-3.5 text-sm font-semibold text-navy-950 shadow-lg hover:bg-tealaccent-400 transition"
                >
                  Report Found Item
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/explore"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition"
                >
                  <Search className="h-4 w-4" />
                  Explore Reports
                </Link>
              </div>
            </div>

            {/* Illustration / Live AI Engine Card */}
            <div className="relative">
              <div className="rounded-3xl border border-white/15 bg-white/5 p-6 backdrop-blur-md shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-electric-500/20 text-electric-400">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold">FINDIT AI Matching Agent</div>
                      <div className="text-xs text-slate-400">Multi-Signal Weighted Scoring Model</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-tealaccent-500/20 px-2.5 py-1 text-xs font-semibold text-tealaccent-400">
                    Autonomous
                  </span>
                </div>

                <div className="mt-5 space-y-3">
                  {[
                    { label: 'Image Recognition & Embeddings', pct: '30%', icon: Eye, color: 'bg-electric-500' },
                    { label: 'NLP Semantic Description Match', pct: '30%', icon: Sparkles, color: 'bg-tealaccent-400' },
                    { label: 'Geospatial Area Proximity', pct: '20%', icon: MapPin, color: 'bg-sky-400' },
                    { label: 'Timeline & Timestamp Logic', pct: '10%', icon: Clock, color: 'bg-indigo-400' },
                    { label: 'Category & Trait Compatibility', pct: '10%', icon: ShieldCheck, color: 'bg-emerald-400' },
                  ].map((row) => {
                    const Icon = row.icon;
                    return (
                      <div key={row.label} className="rounded-xl bg-white/5 p-3">
                        <div className="flex items-center justify-between text-xs font-medium mb-1.5">
                          <span className="flex items-center gap-2 text-slate-200">
                            <Icon className="h-3.5 w-3.5 text-tealaccent-400" />
                            {row.label}
                          </span>
                          <span className="font-bold text-white">{row.pct}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div className={`h-full rounded-full ${row.color}`} style={{ width: row.pct === '30%' ? '85%' : row.pct === '20%' ? '60%' : '35%' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Database Statistics */}
      <section className="mx-auto max-w-7xl px-4 -mt-8 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Lost Items Reported', value: data?.stats.totalLost ?? '—' },
            { label: 'Found Items Logged', value: data?.stats.totalFound ?? '—' },
            { label: 'AI Matches Discovered', value: data?.stats.totalMatches ?? '—' },
            { label: 'Verified Recoveries', value: data?.stats.totalRecoveries ?? '—' },
          ].map((stat) => (
            <div key={stat.label} className="card-surface p-5 text-center">
              <div className="text-2xl sm:text-3xl font-extrabold text-navy-900">{stat.value}</div>
              <div className="mt-1 text-xs font-medium text-slate-500">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900">How FINDIT AI Works</h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600">
            An autonomous 4-stage pipeline designed for accuracy, privacy, and safe item handovers.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '01',
              title: 'Submit Report & Photos',
              desc: 'Report a lost or found item with photos, approximate area, and private identifying details.',
              icon: Search,
            },
            {
              step: '02',
              title: 'AI Multi-Signal Matching',
              desc: 'Our agent analyzes images, NLP embeddings, location distance, and timestamps automatically.',
              icon: Sparkles,
            },
            {
              step: '03',
              title: 'Protected Verification',
              desc: 'AI asks targeted ownership questions one at a time without leaking confidential answers.',
              icon: Lock,
            },
            {
              step: '04',
              title: 'Safe Dual Recovery',
              desc: 'Coordinate via AI-assisted messaging, meet at a public venue, and confirm handover together.',
              icon: CheckCircle2,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="card-surface p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-electric-50 text-electric-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-300">{item.step}</span>
                </div>
                <h3 className="mt-4 text-base font-bold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recently Reported Items */}
      <section className="bg-white border-y border-slate-200/80 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-extrabold text-navy-900">Recently Reported Items</h2>
              <p className="text-sm text-slate-500">Live public feed with approximate locations only</p>
            </div>
            <Link to="/explore" className="btn-outline text-xs">
              View All Reports
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.recentReports || []).map((item) => (
              <Link
                key={`${item.type}-${item.id}`}
                to="/explore"
                className="card-surface overflow-hidden hover:shadow-soft group"
              >
                <div className="h-40 bg-slate-100 relative overflow-hidden">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.item_name}
                      className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400 text-xs">
                      No Image Uploaded
                    </div>
                  )}
                  <span
                    className={`absolute top-3 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase text-white ${
                      item.type === 'lost' ? 'bg-rose-600' : 'bg-tealaccent-600'
                    }`}
                  >
                    {item.type}
                  </span>
                  {item.is_demo && (
                    <span className="absolute top-3 right-3 rounded-full bg-navy-900/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Demo Data
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-navy-900 line-clamp-1">{item.item_name}</h3>
                    <StatusPill status={item.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{item.category} • {item.colour}</p>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-electric-500" />
                      {item.area}, {item.city}
                    </span>
                    <span>{item.date}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Success Stories & Safety */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-2 items-start">
          <div>
            <h2 className="text-2xl font-extrabold text-navy-900">Verified Recovery Stories</h2>
            <p className="mt-1 text-sm text-slate-500">Real database recovery logs from our platform</p>
            <div className="mt-6 space-y-4">
              {(data?.successStories || []).length === 0 ? (
                <div className="card-surface p-6 text-sm text-slate-500">
                  Recovered cases will appear here once dual handover confirmations are completed.
                </div>
              ) : (
                data?.successStories.map((story) => (
                  <div key={story.id} className="card-surface p-5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-navy-900">{story.item_name}</span>
                      <div className="flex items-center gap-2">
                        {story.is_demo && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Demo Data
                          </span>
                        )}
                        <span className="rounded-full bg-tealaccent-50 px-2.5 py-0.5 text-xs font-semibold text-tealaccent-700">
                          {Math.round(story.overall_score)}% AI Match
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {story.category} • Recovered near {story.area}, {story.city}
                    </p>
                    {story.owner_feedback && (
                      <p className="mt-3 text-sm italic text-slate-700">"{story.owner_feedback}"</p>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="mt-6 card-surface p-5 bg-navy-900 text-white border-navy-800">
              <div className="flex items-start gap-3">
                <MessageSquare className="h-5 w-5 text-tealaccent-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-sm">AI-Assisted Safe Communication</h4>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Every conversation includes automated suspicious-message screening, consent gates, AI reply
                    suggestions, and public handover venue guidance.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* FAQs */}
          <div>
            <h2 className="text-2xl font-extrabold text-navy-900 flex items-center gap-2">
              <HelpCircle className="h-6 w-6 text-electric-600" />
              Frequently Asked Questions
            </h2>
            <div className="mt-6 space-y-3">
              {FAQS.map((faq, idx) => (
                <div key={faq.q} className="card-surface overflow-hidden">
                  <button
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm text-navy-900 hover:bg-slate-50"
                  >
                    <span>{faq.q}</span>
                    <span className="text-electric-600 text-lg">{openFaq === idx ? '−' : '+'}</span>
                  </button>
                  {openFaq === idx && (
                    <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
