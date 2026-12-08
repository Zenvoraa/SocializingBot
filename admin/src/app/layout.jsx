import '@/styles/globals.css';
import { cookies } from 'next/headers';
import { ToastProvider } from '@/components/ToastProvider';
import { LanguageProvider } from '@/components/LanguageProvider';
import { normalizeLanguage } from '@/lib/i18n';

const appName = process.env.NEXT_PUBLIC_APP_NAME || 'Nexora';

export const metadata = {
  title: `${appName} Admin Dashboard`,
  description: `Operations, Finance, Moderation, and Analytics console for ${appName} Dating Bot`,
};

export default async function RootLayout({ children }) {
  const cookieStore = await cookies();
  const language = normalizeLanguage(cookieStore.get('nexora-language')?.value);
  return (
    <html lang={language} dir={language === 'fa' ? 'rtl' : 'ltr'} className="dark">
      <body className="bg-surface-950 text-slate-100 antialiased">
        <LanguageProvider initialLanguage={language}>
          <ToastProvider>{children}</ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
