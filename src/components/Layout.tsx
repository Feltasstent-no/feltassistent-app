import { ReactNode, useEffect, useState } from 'react';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useOnboarding } from '../contexts/OnboardingContext';
import { useNavGuard } from '../contexts/NavGuardContext';
import { supabase } from '../lib/supabase';
import { Home, User, BookOpen, Clock, Settings, LogOut, Crosshair, ListOrdered, Activity, Shield, Sun, Moon, Palette, Target } from 'lucide-react';
import { InitialsAvatar } from './InitialsAvatar';
import { resolveAppEnv } from '../lib/app-env';

const IS_DEV_BUILD = resolveAppEnv(import.meta.env.VITE_APP_ENV) === 'dev';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { user, signOut, isAdmin } = useAuth();
  const keyboardOpen = useKeyboardVisible();
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { userMode } = useOnboarding();
  const { requestLeave, runPauseIfActive } = useNavGuard();
  const [profileName, setProfileName] = useState<string | null>(null);

  const handleGuardedNav = (destination: string) => (e: React.MouseEvent) => {
    if (requestLeave(destination)) {
      e.preventDefault();
    }
  };

  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.full_name) setProfileName(data.full_name);
      });
  }, [user]);

  const handleSignOut = async () => {
    await runPauseIfActive();
    await signOut();
    navigate('/login');
  };

  const allNavItems = [
    { path: '/match', icon: Home, label: 'Hjem', modes: ['finfelt_only', 'grovfelt'] as const },
    { path: '/training', icon: BookOpen, label: 'Trening', modes: ['finfelt_only', 'grovfelt'] as const },
    { path: '/shot-assistant', icon: Crosshair, label: 'Knepp', modes: ['grovfelt'] as const },
    { path: '/ballistics', icon: Activity, label: 'Ballistikk', modes: ['grovfelt'] as const },
    { path: '/click-tables', icon: ListOrdered, label: 'Knepptabell', modes: ['grovfelt'] as const },
    { path: '/weapons', icon: Target, label: 'Våpen', modes: ['finfelt_only', 'grovfelt'] as const },
    { path: '/field-clock', icon: Clock, label: 'Klokke', modes: ['finfelt_only', 'grovfelt'] as const },
  ];

  const baseNavItems = allNavItems.filter(item =>
    (item.modes as readonly string[]).includes(userMode)
  );

  const sidebarNavItems = [
    ...baseNavItems,
    { path: '/profile', icon: User, label: 'Profil' },
  ];

  const adminNavItem = { path: '/admin', icon: Shield, label: 'Admin' };

  const navItems = isAdmin ? [...baseNavItems, adminNavItem] : baseNavItems;
  const sidebarItems = isAdmin ? [...sidebarNavItems, adminNavItem] : sidebarNavItems;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header
        className="bg-white border-b border-slate-200 sticky top-0 z-50 flex-shrink-0"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="px-4 sm:px-6 lg:px-8 md:ml-64">
          <div className="flex items-center justify-between h-16">
            <Link to="/match" onClick={handleGuardedNav('/match')} className="flex items-center space-x-2.5">
              <img
                src={theme === 'light' ? '/logo/fa-header.png' : '/logo/fa-header-dark.png'}
                alt="Feltassistent"
                className="h-8 w-auto"
              />
              {IS_DEV_BUILD && (
                <span
                  title="Testmiljø – ikke produksjon"
                  className="px-1.5 py-0.5 border border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-bold tracking-wider rounded"
                >
                  DEV
                </span>
              )}
              {isAdmin && (
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-xs font-bold rounded">
                  ADMIN
                </span>
              )}
            </Link>

            <div className="flex items-center space-x-2">
              <div className="relative group">
                <button
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
                >
                  {theme === 'light' && <Sun className="w-5 h-5" />}
                  {theme === 'dark' && <Moon className="w-5 h-5" />}
                  {theme === 'grey' && <Palette className="w-5 h-5" />}
                </button>
                <div
                  className="absolute right-0 mt-2 w-48 rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 border"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-default)' }}
                >
                  <button
                    onClick={() => setTheme('light')}
                    className="w-full flex items-center space-x-2 px-4 py-2 hover:bg-slate-100 transition rounded-t-lg text-slate-700"
                  >
                    <Sun className="w-4 h-4" />
                    <span className="text-sm">Light</span>
                  </button>
                  <button
                    onClick={() => setTheme('dark')}
                    className="w-full flex items-center space-x-2 px-4 py-2 hover:bg-slate-100 transition text-slate-700"
                  >
                    <Moon className="w-4 h-4" />
                    <span className="text-sm">Dark</span>
                  </button>
                  <button
                    onClick={() => setTheme('grey')}
                    className="w-full flex items-center space-x-2 px-4 py-2 hover:bg-slate-100 transition rounded-b-lg text-slate-700"
                  >
                    <Palette className="w-4 h-4" />
                    <span className="text-sm">Dark Grey</span>
                  </button>
                </div>
              </div>
              <Link
                to="/settings"
                onClick={handleGuardedNav('/settings')}
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
              >
                <Settings className="w-5 h-5" />
              </Link>
              <Link
                to="/profile"
                onClick={handleGuardedNav('/profile')}
                className="hover:opacity-80 transition"
              >
                <InitialsAvatar name={profileName} size="sm" />
              </Link>
              <button
                onClick={handleSignOut}
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className={`flex-1 px-4 sm:px-6 lg:px-8 py-4 sm:py-8 md:pb-8 md:ml-64 ${keyboardOpen ? 'pb-4' : 'pb-20'}`}>
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 md:hidden z-40" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', display: keyboardOpen ? 'none' : undefined }}>
        <div className="flex justify-around gap-1 px-2 py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={handleGuardedNav(item.path)}
                className={`flex flex-col items-center justify-center py-2 px-1 min-w-0 flex-1 rounded-lg transition active:scale-95 ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'text-slate-600 active:bg-slate-100'
                }`}
              >
                <Icon className="w-5 h-5 sm:w-6 sm:h-6 flex-shrink-0" />
                <span className="text-[10px] sm:text-xs mt-1 font-medium leading-tight truncate w-full text-center">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <nav className="hidden md:block fixed left-0 top-16 bottom-0 w-64 bg-white border-r border-slate-200 z-30">
        <div className="p-4 space-y-1">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={handleGuardedNav(item.path)}
                className={`flex items-center space-x-3 px-4 py-3 rounded-lg transition ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="font-medium">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
