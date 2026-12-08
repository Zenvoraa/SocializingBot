import { LoginForm } from './LoginForm';

const appName = process.env.NEXT_PUBLIC_APP_NAME || 'Nexora';

export const metadata = {
  title: `Sign In — ${appName} Admin`,
};

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-950 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-surface-900 p-8 shadow-2xl">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            {appName} Platform
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-50">Admin Sign In</h1>
          <p className="mt-1 text-sm text-slate-400">
            Role-based access to moderation, payments, wallets, and analytics.
          </p>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}
