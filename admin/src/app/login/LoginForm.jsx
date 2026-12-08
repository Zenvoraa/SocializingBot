'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Lock } from 'lucide-react';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useLanguage } from '@/components/LanguageProvider';

export function LoginForm() {
  const router = useRouter();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [require2FA, setRequire2FA] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleTelegramLogin() {
    setError('');
    setLoading(true);
    try {
      const telegram = window.Telegram?.WebApp;
      const telegramId = String(telegram?.initDataUnsafe?.user?.id || '').trim();
      const initData = String(telegram?.initData || '').trim();
      if (!telegramId || !initData) {
        throw new Error('این صفحه را از داخل تلگرام باز کنید / Open this page inside Telegram');
      }
      const res = await fetch('/api/auth/telegram-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramId, initData }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Telegram sign-in failed');
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const payload = { email, password };
      if (require2FA && twoFactorCode.trim()) {
        payload.twoFactorCode = twoFactorCode.trim();
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        if (json.error?.code === 'TWO_FACTOR_REQUIRED') {
          setRequire2FA(true);
          setError('Enter the 6-digit 2FA verification code from your authenticator app.');
        } else {
          setError(json.error?.message || 'Sign-in failed');
        }
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex justify-end"><LanguageSwitcher /></div>
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-medium uppercase tracking-wider text-slate-400">
          {t('email')}
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-surface-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </div>

      <div>
        <label className="block text-xs font-medium uppercase tracking-wider text-slate-400">
          {t('password')}
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-surface-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </div>

      {require2FA && (
        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-indigo-300">
            2FA Authenticator Code
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-lg border border-indigo-500/50 bg-surface-950 py-2.5 pl-9 pr-3.5 text-sm tracking-widest text-slate-100 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          </label>
        </div>
      )}

      <button
        type="button"
        onClick={handleTelegramLogin}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm font-medium text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
      >
        ورود با تلگرام / Login with Telegram
      </button>

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
      >
        <ShieldCheck className="h-4 w-4" />
        {loading ? 'Signing in...' : 'Sign In to Admin Console'}
      </button>
    </form>
  );
}
