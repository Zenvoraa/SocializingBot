'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { useToast } from '@/components/ToastProvider';

export function SettingsClient({ currentAdmin, initialSettings, initialAdmins }) {
  const { notify } = useToast();
  const settingMap = {};
  for (const s of initialSettings || []) {
    settingMap[s.key] = s.value;
  }

  const [bank, setBank] = useState(
    settingMap.bank_account_details || {
      bankName: '',
      accountHolder: '',
      accountNumber: '',
      iban: '',
    }
  );
  const [paymentInstructions, setPaymentInstructions] = useState(
    settingMap.payment_instructions || ''
  );
  const [adminChatIds, setAdminChatIds] = useState(
    Array.isArray(settingMap.admin_notification_chat_ids)
      ? settingMap.admin_notification_chat_ids.join(', ')
      : ''
  );
  const [matchingConfig, setMatchingConfig] = useState(
    settingMap.matching_config || {
      freeDailyDiscoveryLimit: 20,
      vipDailyDiscoveryLimit: 100,
      weightSharedInterest: 15,
      weightSameCity: 20,
      weightRecentActivity: 15,
      weightBoosted: 25,
    }
  );

  // 2FA state
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(currentAdmin?.twoFactorEnabled));
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpCode, setTotpCode] = useState('');

  // Admin RBAC team state
  const [admins, setAdmins] = useState(initialAdmins || []);
  const [newTelegramId, setNewTelegramId] = useState('');

  async function saveSetting(key, category, value) {
    try {
      await apiRequest('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ key, category, value }),
      });
      notify(`Saved setting: ${key}`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleStart2FA() {
    try {
      const data = await apiRequest('/auth/2fa/setup', { method: 'POST' });
      setTotpSetup(data);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleEnable2FA(e) {
    e.preventDefault();
    try {
      await apiRequest('/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: totpCode }),
      });
      setTwoFactorEnabled(true);
      setTotpSetup(null);
      setTotpCode('');
      notify('Two-factor authentication enabled');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDisable2FA(e) {
    e.preventDefault();
    try {
      await apiRequest('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ code: totpCode }),
      });
      setTwoFactorEnabled(false);
      setTotpCode('');
      notify('Two-factor authentication disabled');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleCreateAdmin(e) {
    e.preventDefault();
    try {
      await apiRequest('/admin/admins', {
        method: 'POST',
        body: JSON.stringify({ telegramId: newTelegramId }),
      });
      notify('Admin Added Successfully');
      setNewTelegramId('');
      const list = await apiRequest('/admin/admins');
      setAdmins(list);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleRemoveAdmin(admin) {
    if (!window.confirm('Confirm Removal? The administrator access will be revoked immediately.')) return;
    try {
      await apiRequest(`/admin/admins/${admin._id || admin.id}`, { method: 'DELETE' });
      notify('Admin Access Revoked');
      const list = await apiRequest('/admin/admins');
      setAdmins(list);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h2 className="text-base font-semibold text-slate-100">Bank Account & Payment Instructions</h2>
          <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
            <label>
              Bank Name
              <input
                type="text"
                value={bank.bankName || ''}
                onChange={(e) => setBank({ ...bank, bankName: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Account Holder
              <input
                type="text"
                value={bank.accountHolder || ''}
                onChange={(e) => setBank({ ...bank, accountHolder: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Account Number
              <input
                type="text"
                value={bank.accountNumber || ''}
                onChange={(e) => setBank({ ...bank, accountNumber: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              IBAN
              <input
                type="text"
                value={bank.iban || ''}
                onChange={(e) => setBank({ ...bank, iban: e.target.value })}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => saveSetting('bank_account_details', 'payment', bank)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Save Bank Details
          </button>

          <div className="border-t border-slate-800 pt-4">
            <label className="block text-xs text-slate-400">
              Payment Instructions Shown in Telegram Bot
              <textarea
                rows={3}
                value={paymentInstructions}
                onChange={(e) => setPaymentInstructions(e.target.value)}
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <button
              type="button"
              onClick={() => saveSetting('payment_instructions', 'payment', paymentInstructions)}
              className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Save Payment Instructions
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Bot Notifications & Matchmaking Config
          </h2>
          <label className="block text-xs text-slate-400">
            Admin Telegram Chat IDs for Payment Alerts (comma-separated)
            <input
              type="text"
              value={adminChatIds}
              onChange={(e) => setAdminChatIds(e.target.value)}
              placeholder="e.g. 123456789, 987654321"
              className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              saveSetting(
                'admin_notification_chat_ids',
                'notifications',
                adminChatIds
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              )
            }
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Save Admin Alert Chats
          </button>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <label>
              Free Daily Discovery Limit
              <input
                type="number"
                value={matchingConfig.freeDailyDiscoveryLimit}
                onChange={(e) =>
                  setMatchingConfig({ ...matchingConfig, freeDailyDiscoveryLimit: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              VIP Daily Discovery Limit
              <input
                type="number"
                value={matchingConfig.vipDailyDiscoveryLimit}
                onChange={(e) =>
                  setMatchingConfig({ ...matchingConfig, vipDailyDiscoveryLimit: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Shared Interest Weight
              <input
                type="number"
                value={matchingConfig.weightSharedInterest}
                onChange={(e) =>
                  setMatchingConfig({ ...matchingConfig, weightSharedInterest: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label>
              Same City Weight
              <input
                type="number"
                value={matchingConfig.weightSameCity}
                onChange={(e) =>
                  setMatchingConfig({ ...matchingConfig, weightSameCity: Number(e.target.value) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => saveSetting('matching_config', 'platform', matchingConfig)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Save Matching Algorithm Config
          </button>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Account Security (Two-Factor Authentication)
          </h2>
          <p className="text-xs text-slate-400">
            2FA Status:{' '}
            <strong className={twoFactorEnabled ? 'text-emerald-300' : 'text-amber-300'}>
              {twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </strong>
          </p>

          {!twoFactorEnabled && !totpSetup && (
            <button
              type="button"
              onClick={handleStart2FA}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Generate 2FA Secret
            </button>
          )}

          {totpSetup && (
            <form onSubmit={handleEnable2FA} className="space-y-3">
              <div className="rounded bg-surface-950 p-3 text-xs text-slate-300">
                <p>Secret Key: <code className="text-indigo-300">{totpSetup.secret}</code></p>
                <p className="mt-1 break-all text-slate-500">{totpSetup.otpAuthUrl}</p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  required
                  placeholder="6-digit code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  className="rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Verify & Enable
                </button>
              </div>
            </form>
          )}

          {twoFactorEnabled && (
            <form onSubmit={handleDisable2FA} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                required
                placeholder="Enter 6-digit code to disable"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className="rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white"
              >
                Disable 2FA
              </button>
            </form>
          )}
        </div>

        {currentAdmin?.role === 'super_admin' && (
          <div className="space-y-4 rounded-xl border border-slate-800 bg-surface-900 p-5">
            <h2 className="text-base font-semibold text-slate-100">مدیریت ادمین‌ها / Admin Management</h2>
            <form onSubmit={handleCreateAdmin} className="grid grid-cols-1 gap-2 text-xs">
              <label className="text-slate-400">
                شناسه عددی تلگرام / Telegram Numeric ID
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{5,20}"
                required
                placeholder="123456789"
                value={newTelegramId}
                onChange={(e) => setNewTelegramId(e.target.value.replace(/[^0-9]/g, ''))}
                className="rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
              />
              <button
                type="submit"
                className="col-span-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
              >
                افزودن ادمین جدید / Add New Admin
              </button>
            </form>

            <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs">
              {admins.map((a) => (
                <div key={a._id || a.id} className="flex items-center justify-between gap-3 text-slate-300">
                  <span>
                    {a.isMainOwner ? '⭐ Main Owner / مالک اصلی' : `Telegram ${a.telegramId || '—'}`}
                    {a.telegramUsername ? ` (@${a.telegramUsername})` : ''}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="rounded bg-surface-800 px-2 py-0.5 uppercase text-indigo-300">
                      {a.isActive ? (a.isMainOwner ? 'Permanent Owner' : 'Active') : 'Inactive'}
                    </span>
                    {!a.isMainOwner && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAdmin(a)}
                        className="rounded bg-rose-600 px-2 py-1 text-xs text-white hover:bg-rose-500"
                      >
                        حذف ادمین / Remove Admin
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
