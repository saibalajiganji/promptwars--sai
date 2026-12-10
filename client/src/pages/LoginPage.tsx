import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogIn, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { User } from '../types';

export const LoginPage: React.FC = () => {
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotStatus, setForgotStatus] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      loginWithToken(res.token, res.user);
      navigate(res.user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemoLogin = async (demoEmail: string, demoPw: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: demoPw }),
      });
      loginWithToken(res.token, res.user);
      navigate(res.user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const googleEmail = window.prompt('Enter your Google email for local OAuth sign-in:') || '';
      if (!googleEmail.trim()) {
        setLoading(false);
        return;
      }
      const res = await apiFetch<{ token: string; user: User }>('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ email: googleEmail.trim() }),
      });
      loginWithToken(res.token, res.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotStatus('');
    try {
      const res = await apiFetch<{ message: string; devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotStatus(
        res.devResetToken
          ? `${res.message} (Dev Reset Token: ${res.devResetToken})`
          : res.message
      );
      if (res.devResetToken) setResetToken(res.devResetToken);
    } catch (err) {
      setForgotStatus(err instanceof Error ? err.message : 'Unable to send reset request');
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      setForgotStatus(res.message);
    } catch (err) {
      setForgotStatus(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="card-surface p-7 sm:p-8">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-tealaccent-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-extrabold text-navy-900">Sign in to FINDIT AI</h1>
        </div>
        <p className="text-sm text-slate-500">Access your lost & found reports, AI matches, and secure verification.</p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input-field"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <button
                type="button"
                onClick={() => setShowForgot(!showForgot)}
                className="text-xs font-semibold text-electric-600 hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field"
            />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <LogIn className="h-4 w-4" />
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px flex-1 bg-slate-200" />
          <span>OR</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button type="button" onClick={handleGoogleSignIn} disabled={loading} className="btn-outline w-full">
          <Mail className="h-4 w-4 text-electric-600" />
          Continue with Google
        </button>

        {showForgot && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-navy-900">
              <KeyRound className="h-4 w-4 text-electric-600" />
              Password Recovery
            </div>
            <form onSubmit={handleRequestReset} className="space-y-2">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="Account email"
                className="input-field text-xs py-2"
              />
              <button type="submit" className="btn-navy w-full py-2 text-xs">
                Request Reset Token
              </button>
            </form>
            {resetToken && (
              <form onSubmit={handleCompleteReset} className="space-y-2 pt-2 border-t border-slate-200">
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Reset token"
                  className="input-field text-xs py-2"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="input-field text-xs py-2"
                />
                <button type="submit" className="btn-teal w-full py-2 text-xs">
                  Update Password
                </button>
              </form>
            )}
            {forgotStatus && <p className="text-xs text-slate-700 break-all">{forgotStatus}</p>}
          </div>
        )}

        {/* Clearly labeled Demo Accounts */}
        <div className="mt-6 rounded-2xl border border-electric-100 bg-electric-50/60 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900 mb-2">
            <Sparkles className="h-3.5 w-3.5 text-electric-600" />
            Demo Accounts (Testing Only)
          </div>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => handleQuickDemoLogin('aarav@demo.findit.ai', 'Demo123!')}
              className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <span className="font-semibold text-navy-900">Owner Demo:</span> aarav@demo.findit.ai
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemoLogin('maya@demo.findit.ai', 'Demo123!')}
              className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <span className="font-semibold text-navy-900">Finder Demo:</span> maya@demo.findit.ai
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemoLogin('admin@findit.ai', 'Admin123!')}
              className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
            >
              <span className="font-semibold text-navy-900">Admin Demo:</span> admin@findit.ai
            </button>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          New to FINDIT AI?{' '}
          <Link to="/register" className="font-semibold text-electric-600 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
