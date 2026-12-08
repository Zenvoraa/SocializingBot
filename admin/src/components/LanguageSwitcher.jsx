'use client';

import { useLanguage } from '@/components/LanguageProvider';

export function LanguageSwitcher({ className = '' }) {
  const { language, setLanguage, t } = useLanguage();
  return (
    <label className={`flex items-center gap-2 text-xs text-slate-400 ${className}`}>
      <span>{t('language')}</span>
      <select
        aria-label={t('language')}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
        className="rounded-md border border-slate-700 bg-surface-950 px-2 py-1 text-slate-200 focus:border-indigo-500 focus:outline-none"
      >
        <option value="fa">فارسی</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
