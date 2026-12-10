import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  PackageCheck,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, unreadNotifications, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = user
    ? [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { to: '/matches', label: 'AI Matches', icon: Sparkles },
        { to: '/explore', label: 'Explore', icon: Search },
        { to: '/map', label: 'Map', icon: MapPin },
        { to: '/messages', label: 'Messages', icon: MessageSquare },
        { to: '/recovery', label: 'Recovery', icon: PackageCheck },
        ...(user.role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: ShieldAlert }] : []),
      ]
    : [
        { to: '/explore', label: 'Explore Items', icon: Compass },
        { to: '/map', label: 'Interactive Map', icon: MapPin },
      ];

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to={user ? '/dashboard' : '/'} className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-white shadow-sm">
                <ShieldCheck className="h-5 w-5 text-tealaccent-400" />
              </div>
              <div>
                <span className="text-lg font-extrabold tracking-tight text-navy-900">FINDIT</span>
                <span className="ml-1 rounded-md bg-electric-50 px-1.5 py-0.5 text-xs font-bold text-electric-600">
                  AI
                </span>
              </div>
            </Link>

            <nav className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                        isActive
                          ? 'bg-navy-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <Link
                  to="/report-lost"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800 transition"
                >
                  <PlusCircle className="h-3.5 w-3.5 text-rose-300" />
                  Report Lost
                </Link>
                <Link
                  to="/report-found"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-tealaccent-600 px-3 py-2 text-xs font-semibold text-white hover:bg-tealaccent-700 transition"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Report Found
                </Link>

                <Link
                  to="/notifications"
                  className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-navy-900 transition"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-electric-600 px-1 text-[10px] font-bold text-white">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                  )}
                </Link>

                <Link
                  to="/profile"
                  className="hidden md:flex items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <UserIcon className="h-4 w-4 text-electric-600" />
                  <span className="max-w-[110px] truncate">{user.full_name.split(' ')[0]}</span>
                </Link>

                <button
                  onClick={handleLogout}
                  className="hidden md:inline-flex rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-rose-600 transition"
                  title="Log out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="btn-outline py-2 text-xs sm:text-sm">
                  Sign In
                </Link>
                <Link to="/register" className="btn-primary py-2 text-xs sm:text-sm">
                  Get Started
                </Link>
              </div>
            )}

            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium ${
                      isActive ? 'bg-navy-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
            {user && (
              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                <Link
                  to="/report-lost"
                  onClick={() => setMobileOpen(false)}
                  className="btn-navy text-xs"
                >
                  Report Lost
                </Link>
                <Link
                  to="/report-found"
                  onClick={() => setMobileOpen(false)}
                  className="btn-teal text-xs"
                >
                  Report Found
                </Link>
                <Link
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="btn-outline text-xs"
                >
                  Profile
                </Link>
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    handleLogout();
                  }}
                  className="btn-outline text-xs text-rose-600"
                >
                  Log Out
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-white py-8 mt-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-tealaccent-600" />
            <span className="font-semibold text-navy-900">FINDIT AI</span>
            <span>— Lost Something? Let AI Find It.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <span>Campus-Only Privacy Verification</span>
            <span>•</span>
            <span>Approximate Building Zones Only</span>
            <span>•</span>
            <span>Campus Security Desk Handovers</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
