import { backendFetch, getCurrentAdmin } from '@/lib/serverApi';
import { AppShell } from '@/components/AppShell';
import { ChannelsClient } from './ChannelsClient';

export const dynamic = 'force-dynamic';

export default async function ChannelsPage() {
  const [admin, settings] = await Promise.all([
    getCurrentAdmin(),
    backendFetch('/admin/settings').catch(() => []),
  ]);
  const setting = (settings || []).find((item) => item.key === 'required_channel_membership');

  return (
    <AppShell admin={admin}>
      <ChannelsClient initialConfig={setting?.value || { enabled: false, channels: [] }} />
    </AppShell>
  );
}
