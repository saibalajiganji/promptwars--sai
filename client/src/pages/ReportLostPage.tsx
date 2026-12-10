import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock, Sparkles, Upload } from 'lucide-react';
import { apiFetch } from '../api';
import { CampusConfig, DEFAULT_CAMPUS_CONFIG, ITEM_CATEGORIES } from '../types';
import { MapWidget } from '../components/MapWidget';

export const ReportLostPage: React.FC = () => {
  const navigate = useNavigate();
  const today = new Date().toISOString().slice(0, 10);
  const [campus, setCampus] = useState<CampusConfig>(DEFAULT_CAMPUS_CONFIG);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [dateLost, setDateLost] = useState(today);
  const [timeLost, setTimeLost] = useState('14:00');
  const [lastKnownLocation, setLastKnownLocation] = useState('');
  const [area, setArea] = useState<string>(DEFAULT_CAMPUS_CONFIG.zones[0].name);
  const [coords, setCoords] = useState<[number, number] | null>([
    DEFAULT_CAMPUS_CONFIG.zones[0].latitude,
    DEFAULT_CAMPUS_CONFIG.zones[0].longitude,
  ]);
  const [brandModel, setBrandModel] = useState('');
  const [colour, setColour] = useState('');
  const [distinguishingMarks, setDistinguishingMarks] = useState('');
  const [identifyingChars, setIdentifyingChars] = useState('');
  const [confidentialDetails, setConfidentialDetails] = useState('');
  const [rewardInfo, setRewardInfo] = useState('');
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
        }
      })
      .catch(() => {});
  }, []);

  const handleZoneChange = (zoneName: string) => {
    setArea(zoneName);
    const z = campus.zones.find((item) => item.name === zoneName);
    if (z) setCoords([z.latitude, z.longitude]);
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
      fd.append('date_lost', dateLost);
      fd.append('time_lost', timeLost);
      fd.append('last_known_location', lastKnownLocation);
      fd.append('city', campus.campusName);
      fd.append('area', area);
      if (coords) {
        fd.append('latitude', String(coords[0]));
        fd.append('longitude', String(coords[1]));
      }
      fd.append('brand_model', brandModel);
      fd.append('colour', colour);
      fd.append('distinguishing_marks', distinguishingMarks);
      fd.append('identifying_characteristics', identifyingChars);
      fd.append('confidential_details', confidentialDetails);
      fd.append('reward_info', rewardInfo);
      files.forEach((f) => fd.append('images', f));

      const res = await apiFetch<{ item: { id: number }; matchesDiscovered: Array<{ matchId: number }> }>('/items/lost', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });

      setResultInfo({
        itemId: res.item.id,
        matchCount: res.matchesDiscovered.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit lost item report');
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
          <h1 className="mt-4 text-2xl font-extrabold text-navy-900">Lost Item Reported & AI Analyzed</h1>
          <p className="mt-2 text-sm text-slate-600">
            FINDIT AI analyzed your description and uploaded photos, and discovered{' '}
            <span className="font-bold text-electric-600">{resultInfo.matchCount}</span> potential match(es) against
            existing found-item reports.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button onClick={() => navigate('/matches')} className="btn-primary">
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
        <span className="inline-block rounded-full bg-electric-50 px-3 py-1 text-xs font-semibold text-electric-700 mb-2">
          {campus.campusName} Only
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900">Report Lost Item on Campus</h1>
        <p className="mt-1 text-sm text-slate-600">
          Select the campus building/zone where you last had it. Submitting automatically runs the FINDIT AI campus matching agent.
        </p>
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
              placeholder="e.g., iPhone 15 Pro, Leather Wallet"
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
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Brand & Model (if applicable)</label>
            <input
              type="text"
              value={brandModel}
              onChange={(e) => setBrandModel(e.target.value)}
              placeholder="e.g., Apple iPhone 15 Pro, Fossil"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Primary Colour *</label>
            <input
              type="text"
              required
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              placeholder="e.g., Midnight Black, Chestnut Brown"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date Lost *</label>
            <input type="date" required value={dateLost} onChange={(e) => setDateLost(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Approximate Time Lost</label>
            <input type="time" value={timeLost} onChange={(e) => setTimeLost(e.target.value)} className="input-field" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Detailed Description *</label>
          <textarea
            required
            rows={3}
            minLength={10}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe appearance, accessories, case, condition, and context..."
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
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Specific Spot / Room / Floor *</label>
            <input
              type="text"
              required
              value={lastKnownLocation}
              onChange={(e) => setLastKnownLocation(e.target.value)}
              placeholder="e.g., 2nd Floor Reading Desk, CS Lab 302"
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
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Distinguishing Marks</label>
            <input
              type="text"
              value={distinguishingMarks}
              onChange={(e) => setDistinguishingMarks(e.target.value)}
              placeholder="e.g., Small scratch on lower corner, sticker"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Additional Identifying Characteristics</label>
            <input
              type="text"
              value={identifyingChars}
              onChange={(e) => setIdentifyingChars(e.target.value)}
              placeholder="e.g., Keyring charm, protective sleeve"
              className="input-field"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-electric-200 bg-electric-50/50 p-4">
          <label className="flex items-center gap-1.5 text-xs font-bold text-navy-900 mb-1.5">
            <Lock className="h-3.5 w-3.5 text-electric-600" />
            Protected Verification Details (Private — Never Shown Publicly or to Finders)
          </label>
          <textarea
            rows={2}
            value={confidentialDetails}
            onChange={(e) => setConfidentialDetails(e.target.value)}
            placeholder="e.g., Lock screen wallpaper, wallet contents, last 4 digits of serial/IMEI — used solely by the AI Verification Agent."
            className="input-field bg-white"
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2 items-start">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload up to 5 Images (JPEG/PNG/WebP)</label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs font-medium text-slate-600 hover:border-electric-400 hover:bg-electric-50/30 transition">
              <Upload className="h-4 w-4 text-electric-600" />
              <span>{files.length ? `${files.length} image(s) selected` : 'Choose up to 5 photos'}</span>
              <input type="file" accept="image/*" multiple onChange={handleFileChange} className="hidden" />
            </label>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Optional Reward Information</label>
            <input
              type="text"
              value={rewardInfo}
              onChange={(e) => setRewardInfo(e.target.value)}
              placeholder="e.g., Grateful reward offered upon verified return"
              className="input-field"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end gap-3">
          <button type="button" onClick={() => navigate(-1)} className="btn-outline">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            <Sparkles className="h-4 w-4" />
            {submitting ? 'Analyzing & Submitting...' : 'Submit Lost Item & Run AI Matching'}
          </button>
        </div>
      </form>
    </div>
  );
};
