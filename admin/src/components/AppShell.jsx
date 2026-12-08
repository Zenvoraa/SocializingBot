import { Sidebar } from '@/components/Sidebar';

export function AppShell({ admin, children }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <Sidebar admin={admin} />
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
