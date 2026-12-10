import React, { useEffect, useState } from 'react';
import { Calendar, MapPin, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { CampusConfig, DEFAULT_CAMPUS_CONFIG, ITEM_CATEGORIES, PublicItem } from '../types';
import { StatusPill } from '../components/ConfidenceBadge';
import { useAuth } from '../context/AuthContext';

export const ExplorePage: React.FC = () => {
  const { user } = useAuth();
  const [campus, setCampus] = useState<CampusConfig>(DEFAULT_CAMPUS_CONFIG);
  const [items, setItems] = useState<PublicItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('newest');

  const fetchItems = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (type !== 'all') params.set('type', type);
    if (category) params.set('category', category);
    if (location) params.set('location', location);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (status) params.set('status', status);
    params.set('sort', sort);
    if (sort === 'nearest') {
      params.set('lat', String(campus.centerLat));
      params.set('lng', String(campus.centerLng));
    }

    apiFetch<{ items: PublicItem[] }>(`/items/search?${params.toString()}`)
      .then((res) => setItems(res.items))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    apiFetch<{ campus: CampusConfig }>('/public/campus')
      .then((res) => setCampus(res.campus))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchItems();
  }, [type, category, sort, status, location]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchItems();
  };

  const handleReportListing = async (item: PublicItem) => {
    if (!user) {
      alert('Please sign in to report suspicious listings.');
      return;
    }
    const reason = window.prompt(`Reason for reporting "${item.item_name}":`) || '';
    if (!reason.trim()) return;
    await apiFetch('/reports', {
      method: 'POST',
      body: JSON.stringify({
        target_type: item.type === 'lost' ? 'lost_item' : 'found_item',
        target_id: item.id,
        reason: reason.trim(),
      }),
    });
    alert('Thank you. Report submitted for administrator review.');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900">Search & Explore Campus Reports</h1>
        <p className="text-sm text-slate-500">
          Showing items reported across {campus.campusName}. Building zones stay approximate and verification clues remain private.
        </p>
      </div>

      {/* Filters */}
      <form onSubmit={handleSearchSubmit} className="card-surface p-5 space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search item name, brand, colour, keywords..."
              className="input-field pl-10"
            />
          </div>
          <select value={location} onChange={(e) => setLocation(e.target.value)} className="input-field">
            <option value="">All Campus Zones</option>
            {campus.zones.map((z) => (
              <option key={z.name} value={z.name}>
                {z.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary">
            <Search className="h-4 w-4" />
            Search
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select value={type} onChange={(e) => setType(e.target.value)} className="input-field text-xs">
            <option value="all">All Reports (Lost & Found)</option>
            <option value="lost">Lost Items Only</option>
            <option value="found">Found Items Only</option>
          </select>

          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field text-xs">
            <option value="">All Categories</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select value={status} onChange={(e) => setStatus(e.target.value)} className="input-field text-xs">
            <option value="">All Statuses</option>
            <option value="reported">Reported</option>
            <option value="ai_analyzed">AI Analyzed</option>
            <option value="potential_match_found">Potential Match Found</option>
            <option value="recovered">Recovered</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date From"
            className="input-field text-xs"
          />

          <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field text-xs">
            <option value="newest">Sort: Newest First</option>
            <option value="confidence">Sort: Match Confidence</option>
            <option value="nearest">Sort: Nearest Location</option>
          </select>
        </div>
      </form>

      {/* Results */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-72 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          No reports matched your search criteria. Try broadening your filters.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={`${item.type}-${item.id}`} className="card-surface overflow-hidden flex flex-col">
              <div className="h-44 bg-slate-100 relative">
                {item.images[0] ? (
                  <img src={item.images[0].file_path} alt={item.item_name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">No Image Uploaded</div>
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

              <div className="p-4 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-navy-900 line-clamp-1">{item.item_name}</h3>
                  <StatusPill status={item.status} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {item.category} • {item.colour}
                  {item.brand_model ? ` • ${item.brand_model}` : ''}
                </div>
                <p className="mt-2 text-xs text-slate-600 line-clamp-3 flex-1">{item.description}</p>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-electric-600" />
                      Approx: {item.area}, {item.city}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {item.date}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    {Number(item.top_match_score || 0) > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-electric-600">
                        <Sparkles className="h-3.5 w-3.5" />
                        Top AI Match: {Math.round(Number(item.top_match_score))}%
                      </span>
                    ) : (
                      <span className="text-slate-400">Awaiting AI Match</span>
                    )}
                    <button
                      onClick={() => handleReportListing(item)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-600"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      Report
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
