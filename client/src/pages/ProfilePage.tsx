import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, Trash2, User as UserIcon } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { StatusPill } from '../components/ConfidenceBadge';

interface ProfileResponse {
  reportHistory: {
    lost: Array<{ id: number; item_name: string; category: string; area: string; date_lost: string; status: string }>;
    found: Array<{ id: number; item_name: string; category: string; area: string; date_found: string; status: string }>;
  };
  recoveryHistory: Array<{
    id: number;
    match_id: number;
    current_stage: number;
    stage_label: string;
    item_name: string;
    updated_at: string;
  }>;
}

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [history, setHistory] = useState<ProfileResponse | null>(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [prefMethod, setPrefMethod] = useState<'in_app' | 'email' | 'sms' | 'whatsapp'>(
    user?.preferred_notification_method || 'in_app'
  );
  const [emailNotif, setEmailNotif] = useState(Boolean(user?.email_notifications));
  const [smsNotif, setSmsNotif] = useState(Boolean(user?.sms_notifications));
  const [waNotif, setWaNotif] = useState(Boolean(user?.whatsapp_notifications));
  const [savedMsg, setSavedMsg] = useState('');

  const loadHistory = () => {
    apiFetch<ProfileResponse>('/auth/me').then(setHistory);
  };

  useEffect(() => {
    loadHistory();
  }, []);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPhone(user.phone || '');
      setPrefMethod(user.preferred_notification_method);
      setEmailNotif(user.email_notifications);
      setSmsNotif(user.sms_notifications);
      setWaNotif(user.whatsapp_notifications);
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    await apiFetch('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify({
        full_name: fullName,
        phone,
        preferred_notification_method: prefMethod,
        email_notifications: emailNotif,
        sms_notifications: smsNotif,
        whatsapp_notifications: waNotif,
      }),
    });
    await refreshUser();
    setSavedMsg('Profile and notification preferences updated.');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('avatar', file);
    await apiFetch('/auth/avatar', { method: 'POST', body: fd, isFormData: true });
    await refreshUser();
  };

  const handleDeleteReport = async (type: 'lost' | 'found', id: number) => {
    if (!window.confirm('Delete this report permanently?')) return;
    await apiFetch(`/items/${type}/${id}`, { method: 'DELETE' });
    loadHistory();
  };

  const handleDeletionRequest = async () => {
    if (!window.confirm('Request account deletion? Safety/dispute audit logs are retained per policy.')) return;
    const res = await apiFetch<{ message: string }>('/auth/request-deletion', { method: 'POST' });
    setSavedMsg(res.message);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <h1 className="text-2xl font-extrabold text-navy-900">Your Profile & Reports</h1>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-tealaccent-200 bg-tealaccent-50 px-4 py-3 text-sm text-tealaccent-800">
          <CheckCircle2 className="h-4 w-4 text-tealaccent-600" />
          {savedMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Profile Form */}
        <form onSubmit={handleSave} className="lg:col-span-2 card-surface p-6 space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
            <div className="h-16 w-16 rounded-2xl bg-navy-900 text-white flex items-center justify-center overflow-hidden">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
              ) : (
                <UserIcon className="h-7 w-7 text-tealaccent-400" />
              )}
            </div>
            <div>
              <div className="font-bold text-navy-900">{user?.full_name}</div>
              <div className="text-xs text-slate-500">{user?.email} • Role: {user?.role}</div>
              <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-electric-600 hover:underline">
                <Camera className="h-3.5 w-3.5" />
                Upload Profile Photo
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number (Private)</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Preferred Notification Channel</label>
            <select
              value={prefMethod}
              onChange={(e) => setPrefMethod(e.target.value as typeof prefMethod)}
              className="input-field"
            >
              <option value="in_app">In-App Notifications</option>
              <option value="email">Email Notifications</option>
              <option value="sms">SMS Notifications</option>
              <option value="whatsapp">WhatsApp Notifications</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={emailNotif} onChange={(e) => setEmailNotif(e.target.checked)} />
              Email Alerts
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={smsNotif} onChange={(e) => setSmsNotif(e.target.checked)} />
              SMS Alerts
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={waNotif} onChange={(e) => setWaNotif(e.target.checked)} />
              WhatsApp Alerts
            </label>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <button type="submit" className="btn-primary text-xs">
              Save Preferences
            </button>
            <button type="button" onClick={handleDeletionRequest} className="text-xs font-semibold text-rose-600 hover:underline">
              Request Account Deletion
            </button>
          </div>
        </form>

        {/* Recovery History */}
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900 mb-3">Recovery History</h2>
          {!history?.recoveryHistory.length ? (
            <p className="text-xs text-slate-500">No recovery workflows yet.</p>
          ) : (
            <div className="space-y-2.5">
              {history.recoveryHistory.map((r) => (
                <Link
                  key={r.id}
                  to={`/recovery/${r.match_id}`}
                  className="block rounded-xl border border-slate-200 p-3 text-xs hover:bg-slate-50"
                >
                  <div className="font-bold text-navy-900">{r.item_name}</div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-slate-500">Stage {r.current_stage}/9</span>
                    <StatusPill status={r.stage_label} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Report History */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900 mb-3">My Lost Item Reports</h2>
          <div className="space-y-2.5">
            {!history?.reportHistory.lost.length ? (
              <p className="text-xs text-slate-500">No lost item reports.</p>
            ) : (
              history.reportHistory.lost.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs">
                  <div>
                    <div className="font-bold text-navy-900">{item.item_name}</div>
                    <div className="text-slate-500">
                      {item.category} • {item.area} • {item.date_lost}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={item.status} />
                    <button
                      onClick={() => handleDeleteReport('lost', item.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      title="Delete Report"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-navy-900 mb-3">My Found Item Reports</h2>
          <div className="space-y-2.5">
            {!history?.reportHistory.found.length ? (
              <p className="text-xs text-slate-500">No found item reports.</p>
            ) : (
              history.reportHistory.found.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs">
                  <div>
                    <div className="font-bold text-navy-900">{item.item_name}</div>
                    <div className="text-slate-500">
                      {item.category} • {item.area} • {item.date_found}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={item.status} />
                    <button
                      onClick={() => handleDeleteReport('found', item.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      title="Delete Report"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
