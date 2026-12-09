'use client';

import { useState } from 'react';
import { useLanguage } from '@/components/LanguageProvider';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Wallet,
  Coins,
  Crown,
  Gift,
  Share2,
  ShieldAlert,
  BarChart3,
  Settings,
  RadioTower,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'Nexora';

const NAV_ITEMS = [
  { label: 'Overview', href: '/', icon: LayoutDashboard, roles: null },
  { label: 'Users', href: '/users', icon: Users, roles: ['super_admin', 'admin', 'moderator', 'support_agent'] },
  { label: 'Payments', href: '/payments', icon: CreditCard, roles: ['super_admin', 'admin', 'finance_manager'] },
  { label: 'Wallets & Ledger', href: '/wallets', icon: Wallet, roles: ['super_admin', 'admin', 'finance_manager'] },
  { label: 'Coins & Pricing', href: '/coins', icon: Coins, roles: null },
  { label: 'VIP Subscriptions', href: '/subscriptions', icon: Crown, roles: null },
  { label: 'Virtual Gifts', href: '/gifts', icon: Gift, roles: null },
  { label: 'Referrals', href: '/referrals', icon: Share2, roles: null },
  { label: 'Moderation', href: '/moderation', icon: ShieldAlert, roles: ['super_admin', 'admin', 'moderator'] },
  { label: 'Analytics', href: '/analytics', icon: BarChart3, roles: ['super_admin', 'admin', 'finance_manager'] },
  { label: 'Required Channels', href: '/channels', icon: RadioTower, roles: ['super_admin', 'admin'] },
  { label: 'Settings & RBAC', href: '/settings', icon: Settings, roles: ['super_admin', 'admin'] },
];

export function Sidebar({ admin = null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useLanguage();

  const role = admin?.role || '';
  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || !role || item.roles.includes(role)
  );

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <>
      <div className="flex items-center justify-between border-b border-slate-800 bg-surface-900 px-4 py-3 lg:hidden">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-400">
            {APP_NAME}
          </p>
          <span className="text-base font-semibold text-slate-100">{t('admin_console')}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-surface-800"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <aside
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } w-full flex-col justify-between border-b border-slate-800 bg-surface-900 px-4 py-5 lg:flex lg:min-h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r`}
      >
        <div>
          <div className="mb-6 hidden items-center justify-between px-2 lg:flex">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
                {APP_NAME}
              </p>
              <h1 className="text-lg font-semibold text-slate-100">{t('admin_console')}</h1>
            </div>
          </div>

          <nav aria-label={t('admin_navigation')} className="space-y-1">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-inset ring-indigo-500/30'
                      : 'text-slate-400 hover:bg-surface-800 hover:text-slate-100'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-indigo-400' : 'text-slate-500'}`} />
                  {t(item.href === '/' ? 'overview' : item.href.slice(1).replace('-', '_'))}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-6 border-t border-slate-800 pt-4">
          <div className="mb-3 px-2"><LanguageSwitcher /></div>
          {admin ? (
            <div className="mb-3 px-2">
              <p className="truncate text-sm font-medium text-slate-200">{admin.name}</p>
              <p className="truncate text-xs text-slate-400">{admin.email}</p>
              <span className="mt-1.5 inline-block rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-indigo-300">
                {String(admin.role).replace(/_/g, ' ')}
              </span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/10"
          >
            <LogOut className="h-4 w-4" />
            {t('sign_out')}
          </button>
        </div>
      </aside>
    </>
  );
}
