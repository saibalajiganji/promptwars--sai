import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { apiFetch } from '../api';
import { CampusConfig, DEFAULT_CAMPUS_CONFIG, ITEM_CATEGORIES, POSSESSION_STATUSES } from '../types';
import { MapWidget } from '../components/MapWidget';

export const ReportFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);
  const [campus, setCampus] = useState<CampusConfig>(DEFAULT_CAMPUS_CONFIG);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [dateFound, setDateFound] = useState(today);
  const [timeFound, setTimeFound] = useState('15:00');
  const [locationFound, setLocationFound] = useState('');
  const [area, setArea] = useState<string>(DEFAULT_CAMPUS_CONFIG.zones[0].name);
  const [coords, setCoords] = useState<[number, number] | null>([
    DEFAULT_CAMPUS_CONFIG.zones[0].latitude,
    DEFAULT_CAMPUS_CONFIG.zones[0].longitude,
  ]);
  const [colour, setColour] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [visibleChars, setVisibleChars] = useState('');
  const [possessionStatus, setPossessionStatus] = useState<string>(POSSESSION_STATUSES[0]);
  const [preferredHandover, setPreferredHandover] = useState<string>(DEFAULT_CAMPUS_CONFIG.zones[0].handoverSpot);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultInfo, setResultInfo] = useState<{ itemId: number; matchCount: number } | null>(null);

  useEffect(() => {
    apiFetch<{ campus: CampusConfig }>('/public/campus')
      .then((res) => {
        setCampus(res.campus);
        if (res.campus.zones[0]) {
          setArea(res.campus.zones[0].name);
          setCoords([res.campus.zones[0].latitude, res.campus.zones[0].longitude]);
          setPreferredHandover(res.campus.zones[0].handoverSpot);
        }
      })
      .catch(() => {});
  }, []);

  const handleZoneChange = (zoneName: string) => {
    setArea(zoneName);
    const z = campus.zones.find((item) => item.name === zoneName);
    if (z) {
      setCoords([z.latitude, z.longitude]);
      setPreferredHandover(z.handoverSpot);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []).slice(0, 5);
    setFiles(selected);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('item_name', itemName);
      fd.append('category', category);
      fd.append('description', description);
      fd.append('date_found', dateFound);
      fd.append('time_found', timeFound);
      fd.append('location_found', locationFound);
      fd.append('city', campus.campusName);
      fd.append('area', area);
      if (coords) {
        fd.append('latitude', String(coords[0]));
        fd.append('longitude', String(coords[1]));
      }
      fd.append('colour', colour);
      fd.append('brand_model', brandModel);
      fd.append('visible_characteristics', visibleChars);
      fd.append('possession_status', possessionStatus);
      fd.append('preferred_handover_location', preferredHandover);
      files.forEach((f) => fd.append('images', f));

      const res = await apiFetch<{ item: { id: number }; matchesDiscovered: Array<{ matchId: number }> }>('/items/found', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });

      setResultInfo({
        itemId: res.item.id,
        matchCount: res.matchesDiscovered.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit found item report');
    } finally {
      setSubmitting(false);
    }
  };

  if (resultInfo) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-tealaccent-50 text-tealaccent-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-navy-900">Found Item Logged & AI Matched</h1>
          <p className="mt-2 text-sm text-slate-600">
            Thank you for helping return a lost item! FINDIT AI compared your report against lost items and found{' '}
            <span className="font-bold text-tealaccent-600">{resultInfo.matchCount}</span> candidate match(es).
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button onClick={() => navigate('/matches')} className="btn-teal">
              <Sparkles className="h-4 w-4" />
              View AI Matches
            </button>
            <button onClick={() => navigate('/dashboard')} className="btn-outline">
              Go to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <span className="inline-block rounded-full bg-tealaccent-50 px-3 py-1 text-xs font-semibold text-tealaccent-700 mb-2">
          {campus.campusName} Only
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900">Report Found Item on Campus</h1>
        <p className="mt-1 text-sm text-slate-600">
          Help return a lost item to a fellow student or staff member. Never post private ID numbers or passwords.
        </p>
      </div>

      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-tealaccent-200 bg-tealaccent-50/70 px-4 py-3 text-xs text-tealaccent-800">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-tealaccent-600" />
        <span>
          Privacy Protection: Never reveal confidential details (serial numbers, passcodes, or full document numbers) in
          public descriptions. Our AI Verification Agent handles ownership verification privately.
        </span>
      </div>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="card-surface p-6 sm:p-8 space-y-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Item Name *</label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g., Black Smartphone, Silver Headphones"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category *</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field">
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Colour *</label>
            <input
              type="text"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              placeholder="e.g., Black, Silver"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Brand & Model (if identifiable)</label>
            <input
              type="text"
              value={brandModel}
              onChange={(e) => setBrandModel(e.target.value)}
              placeholder="e.g., Apple iPhone, Sony"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date Found *</label>
            <input type="date" required value={dateFound} onChange={(e) => setDateFound(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Time Found</label>
            <input type="time" value={timeFound} onChange={(e) => setTimeFound(e.target.value)} className="input-field" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Description of Found Item *</label>
          <textarea
            required
            rows={3}
            minLength={10}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe general appearance without exposing sensitive private identifiers..."
            className="input-field"
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Campus Zone / Building *</label>
            <select value={area} onChange={(e) => handleZoneChange(e.target.value)} className="input-field">
              {campus.zones.map((z) => (
                <option key={z.name} value={z.name}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Specific Spot / Room Found *</label>
            <input
              type="text"
              required
              value={locationFound}
              onChange={(e) => setLocationFound(e.target.value)}
              placeholder="e.g., Library Study Desk 4, Canteen Counter"
              className="input-field"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Pin Location on Campus Map (restricted to {campus.campusName} boundary)
          </label>
          <MapWidget
            pickerMode
            center={[campus.centerLat, campus.centerLng]}
            campusBoundaryRadiusKm={campus.geofenceRadiusKm}
            selectedCoords={coords}
            onSelectCoords={(lat, lng) => setCoords([lat, lng])}
            heightClass="h-64"
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Visible Identifying Characteristics</label>
            <input
              type="text"
              value={visibleChars}
              onChange={(e) => setVisibleChars(e.target.value)}
              placeholder="e.g., Navy silicone case, minor corner scuff"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Possession Status *</label>
            <select value={possessionStatus} onChange={(e) => setPossessionStatus(e.target.value)} className="input-field">
              {POSSESSION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 items-start">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Preferred Safe Handover Location *</label>
            <input
              type="text"
              required
              value={preferredHandover}
              onChange={(e) => setPreferredHandover(e.target.value)}
              placeholder="e.g., Indiranagar Metro Security Helpdesk"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload Item Images (up to 5)</label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 hover:border-tealaccent-400 transition">
              <Upload className="h-4 w-4 text-tealaccent-600" />
              <span>{files.length ? `${files.length} image(s) selected` : 'Choose photos'}</span>
              <input type="file" accept="image/*" multiple onChange={handleFileChange} className="hidden" />
            </label>
          </div>
        </div>

        <div className="pt-2 flex justify-end gap-3">
          <button type="button" onClick={() => navigate(-1)} className="btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-teal">
            <Sparkles className="h-4 w-4" />
            {submitting ? 'Analyzing & Submitting...' : 'Submit Found Item & Run AI Matching'}
          </button>
        </div>
      </form>
    </div>
  );
};
