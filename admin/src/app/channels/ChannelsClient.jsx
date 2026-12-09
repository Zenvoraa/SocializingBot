'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { useToast } from '@/components/ToastProvider';

export function ChannelsClient({ initialConfig }) {
  const { notify } = useToast();
  const [enabled, setEnabled] = useState(Boolean(initialConfig.enabled));
  const [channels, setChannels] = useState(Array.isArray(initialConfig.channels) ? initialConfig.channels : []);
  const [checking, setChecking] = useState(-1);
  const [saving, setSaving] = useState(false);

  function update(index, key, value) {
    setChannels((items) => items.map((item, i) => i === index ? { ...item, [key]: value } : item));
  }

  async function verify(index) {
    setChecking(index);
    try {
      const result = await apiRequest('/admin/settings/required-channels/verify', {
        method: 'POST',
        body: JSON.stringify({ chatId: channels[index].chatId, joinUrl: channels[index].joinUrl || '' }),
      });
      setChannels((items) => items.map((item, i) => i === index ? { ...item, ...result } : item));
      notify('Bot admin access verified for ' + result.title);
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setChecking(-1);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const result = await apiRequest('/admin/settings/required-channels', {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          channels: channels.map((item) => ({ chatId: item.chatId, joinUrl: item.joinUrl || '' })),
        }),
      });
      setChannels(result.channels || []);
      setEnabled(Boolean(result.enabled));
      notify('Required channel settings saved');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="border-b border-slate-800 pb-5">
        <h1 className="text-2xl font-semibold text-slate-50">📢 Required Telegram Channels</h1>
        <p className="mt-1 text-sm text-slate-400">
          Require users to join up to three Telegram channels before they can use the bot.
        </p>
      </header>

      <section className="space-y-5 rounded-xl border border-slate-800 bg-surface-900 p-5">
        <label className="flex items-center gap-3 text-sm font-medium text-slate-100">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          Enable mandatory channel membership
        </label>

        {channels.map((channel, index) => (
          <div key={index} className="space-y-3 rounded-lg border border-slate-800 bg-surface-950 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Channel {index + 1}</h2>
              <button type="button" onClick={() => setChannels((items) => items.filter((_, i) => i !== index))}
                className="text-xs text-rose-300 hover:text-rose-200">Remove</button>
            </div>
            <label className="block text-xs text-slate-400">
              Channel username or numeric ID
              <input value={channel.chatId || ''} onChange={(event) => update(index, 'chatId', event.target.value)}
                placeholder="@channelname or -1001234567890"
                className="mt-1 w-full rounded border border-slate-700 bg-surface-900 px-3 py-2 text-sm text-slate-100" />
            </label>
            <label className="block text-xs text-slate-400">
              Join link (required for private channels)
              <input value={channel.joinUrl || ''} onChange={(event) => update(index, 'joinUrl', event.target.value)}
                placeholder="https://t.me/channelname or https://t.me/+invite"
                className="mt-1 w-full rounded border border-slate-700 bg-surface-900 px-3 py-2 text-sm text-slate-100" />
            </label>
            {channel.title ? <p className="text-xs text-emerald-300">Verified channel: {channel.title}</p> : null}
            <button type="button" disabled={checking === index} onClick={() => verify(index)}
              className="rounded-lg border border-indigo-500/40 px-3 py-2 text-xs text-indigo-200 disabled:opacity-50">
              {checking === index ? 'Checking…' : 'Verify channel and bot admin access'}
            </button>
          </div>
        ))}

        {channels.length < 3 ? (
          <button type="button" onClick={() => setChannels((items) => [...items, { chatId: '', joinUrl: '' }])}
            className="rounded-lg border border-dashed border-slate-700 px-4 py-2 text-sm text-slate-300 hover:border-indigo-500">
            + Add channel ({channels.length}/3)
          </button>
        ) : null}

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-xs leading-6 text-amber-200">
          <strong>Important:</strong> The bot must be an administrator in every required channel. The panel checks this
          before saving. For private channels, enter the numeric channel ID and a valid invite link. If the bot loses
          administrator access later, membership verification will fail safely and users will see a temporary
          verification error instead of being incorrectly allowed through.
        </div>

        <button type="button" disabled={saving} onClick={save}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save required channels'}
        </button>
      </section>
    </div>
  );
}
