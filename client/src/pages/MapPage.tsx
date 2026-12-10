import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { CampusConfig, DEFAULT_CAMPUS_CONFIG, ITEM_CATEGORIES } from '../types';
import { MapPin as MapPinData, MapWidget } from '../components/MapWidget';
import { ConfidenceBadge } from '../components/ConfidenceBadge';

interface LocationMatch {
  id: number;
  overall_score: number;
  confidence_label: string;
  location_score: number;
  lost_name: string;
  lost_area: string;
  found_name: string;
  found_area: string;
}

export const MapPage: React.FC = () => {
  const [campus, setCampus] = useState<CampusConfig>(DEFAULT_CAMPUS_CONFIG);
  const [pins, setPins] = useState<MapPinData[]>([]);
  const [locationMatches, setLocationMatches] = useState<LocationMatch[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [selectedPin, setSelectedPin] = useState<MapPinData | null>(null);

  useEffect(() => {
    apiFetch<{ campus: CampusConfig }>('/public/campus')
      .then((res) => setCampus(res.campus))
      .catch(() => {});
    apiFetch<{ pins: MapPinData[]; locationMatches: LocationMatch[] }>('/items/map').then((res) => {
      setPins(res.pins);
      setLocationMatches(res.locationMatches);
    });
  }, []);

  const filteredPins = pins.filter((p) => {
    if (typeFilter !== 'all' && p.type !== typeFilter) return false;
    if (categoryFilter && p.category !== categoryFilter) return false;
    if (areaFilter && !`${p.area} ${p.city}`.toLowerCase().includes(areaFilter.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 flex items-center gap-2">
            <MapPin className="h-7 w-7 text-electric-600" />
            Interactive Campus Map ({campus.campusName})
          </h1>
          <p className="text-sm text-slate-500">
            Displays approximate campus building zones inside the campus boundary. Exact handover desks unlock after verification.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 font-semibold text-rose-700">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Lost Item Zone
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-tealaccent-50 px-3 py-1 font-semibold text-tealaccent-700">
            <span className="h-2.5 w-2.5 rounded-full bg-tealaccent-600" /> Found Item Zone
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card-surface p-4 grid gap-3 sm:grid-cols-3">
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="input-field text-xs">
          <option value="all">Show All Campus Pins</option>
          <option value="lost">Lost Reports Only</option>
          <option value="found">Found Reports Only</option>
        </select>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="input-field text-xs">
          <option value="">All Categories</option>
          {ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} className="input-field text-xs">
          <option value="">All Campus Zones</option>
          {campus.zones.map((z) => (
            <option key={z.name} value={z.name}>
              {z.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <MapWidget
            pins={filteredPins}
            center={[campus.centerLat, campus.centerLng]}
            zoom={16}
            campusBoundaryRadiusKm={campus.geofenceRadiusKm}
            heightClass="h-[460px]"
            onPinClick={(p) => setSelectedPin(p)}
          />
          {selectedPin && (
            <div className="mt-3 card-surface p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold uppercase text-electric-600">{selectedPin.type} report</div>
                <div className="font-bold text-navy-900">{selectedPin.item_name}</div>
                <div className="text-xs text-slate-500">
                  {selectedPin.category} • Approx {selectedPin.area}, {selectedPin.city}
                </div>
              </div>
              <Link to="/explore" className="btn-outline py-1.5 px-3 text-xs">
                View in Explore
              </Link>
            </div>
          )}
        </div>

        {/* Location-based AI Match Suggestions */}
        <div className="space-y-4">
          <div className="card-surface p-5">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2 mb-3">
              <Sparkles className="h-4 w-4 text-electric-600" />
              Location-Based Match Suggestions
            </h2>
            {locationMatches.length === 0 ? (
              <p className="text-xs text-slate-500">No high-proximity match suggestions yet.</p>
            ) : (
              <div className="space-y-3">
                {locationMatches.map((m) => (
                  <div key={m.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <ConfidenceBadge score={m.overall_score} label={m.confidence_label} />
                      <span className="text-[11px] font-semibold text-tealaccent-700">
                        Geo {Math.round(m.location_score)}%
                      </span>
                    </div>
                    <div className="font-bold text-navy-900">{m.lost_name}</div>
                    <div className="text-slate-600">Matched near {m.found_area} ({m.found_name})</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-surface p-5">
            <h3 className="text-sm font-bold text-navy-900 mb-2">Reports in View ({filteredPins.length})</h3>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {filteredPins.map((p) => (
                <button
                  key={`${p.type}-${p.id}`}
                  onClick={() => setSelectedPin(p)}
                  className="w-full text-left rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100"
                >
                  <div className="font-semibold text-navy-900">{p.item_name}</div>
                  <div className="text-slate-500">
                    {p.type.toUpperCase()} • {p.area}, {p.city}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
