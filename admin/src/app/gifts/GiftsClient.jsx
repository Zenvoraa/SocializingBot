'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/clientApi';
import { StatusBadge } from '@/components/StatusBadge';
import { useToast } from '@/components/ToastProvider';

export function GiftsClient({ initialGifts }) {
  const { notify } = useToast();
  const [gifts, setGifts] = useState(initialGifts || []);
  const [form, setForm] = useState({
    id: null,
    name: '',
    slug: '',
    emoji: '🎁',
    imageUrl: '/gifts/custom.png',
    coinPrice: 15,
    description: '',
    isActive: true,
    sortOrder: 0,
  });
  const [uploading, setUploading] = useState(false);

  async function reload() {
    const data = await apiRequest('/admin/gifts');
    setGifts(data);
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notify('Image must be under 2 MB', 'error');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest('/admin/gifts/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
      notify('Gift image uploaded');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (form.id) {
        await apiRequest(`/admin/gifts/${form.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name,
            emoji: form.emoji,
            imageUrl: form.imageUrl,
            coinPrice: Number(form.coinPrice),
            description: form.description,
            isActive: form.isActive,
            sortOrder: Number(form.sortOrder),
          }),
        });
        notify('Gift updated');
      } else {
        await apiRequest('/admin/gifts', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name,
            slug: form.slug,
            emoji: form.emoji,
            imageUrl: form.imageUrl,
            coinPrice: Number(form.coinPrice),
            description: form.description,
            isActive: form.isActive,
            sortOrder: Number(form.sortOrder),
          }),
        });
        notify('Gift created');
      }
      setForm({
        id: null,
        name: '',
        slug: '',
        emoji: '🎁',
        imageUrl: '/gifts/custom.png',
        coinPrice: 15,
        description: '',
        isActive: true,
        sortOrder: 0,
      });
      await reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function toggleGift(gift) {
    try {
      await apiRequest(`/admin/gifts/${gift._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !gift.isActive }),
      });
      notify(gift.isActive ? 'Gift deactivated' : 'Gift activated');
      await reload();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-slate-800 bg-surface-900 p-5"
      >
        <h2 className="text-base font-semibold text-slate-100">
          {form.id ? 'Edit Virtual Gift' : 'Create Virtual Gift'}
        </h2>
        <input
          type="text"
          required
          placeholder="Gift name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
        />
        {!form.id && (
          <input
            type="text"
            required
            placeholder="Slug (e.g. golden-crown)"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
          />
        )}
        <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
          <label>
            Emoji
            <input
              type="text"
              value={form.emoji}
              onChange={(e) => setForm({ ...form, emoji: e.target.value })}
              className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
          <label>
            Coin Price
            <input
              type="number"
              min={1}
              required
              value={form.coinPrice}
              onChange={(e) => setForm({ ...form, coinPrice: e.target.value })}
              className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
            />
          </label>
        </div>

        <label className="block text-xs text-slate-400">
          Image URL
          <input
            type="text"
            required
            value={form.imageUrl}
            onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            className="mt-1 w-full rounded border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
          />
        </label>

        <label className="block text-xs text-slate-400">
          Upload PNG / JPEG / WEBP Image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileUpload}
            disabled={uploading}
            className="mt-1 block w-full text-xs text-slate-300"
          />
        </label>

        <input
          type="text"
          placeholder="Description"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          className="w-full rounded-lg border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-slate-100"
        />

        <button
          type="submit"
          disabled={uploading}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {form.id ? 'Save Gift' : 'Create Gift'}
        </button>
      </form>

      <div className="lg:col-span-2 overflow-x-auto rounded-xl border border-slate-800 bg-surface-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800 bg-surface-950/60 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Gift</th>
              <th className="px-4 py-3">Price</th>
              <th className="px-4 py-3">Image Path</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {gifts.map((g) => (
              <tr key={g._id}>
                <td className="px-4 py-3 font-medium text-slate-100">
                  {g.emoji} {g.name}
                  <div className="text-xs font-normal text-slate-500">{g.slug}</div>
                </td>
                <td className="px-4 py-3 text-amber-300">{g.coinPrice} coins</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">{g.imageUrl}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={g.isActive ? 'active' : 'inactive'} />
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        id: g._id,
                        name: g.name,
                        slug: g.slug,
                        emoji: g.emoji || '',
                        imageUrl: g.imageUrl,
                        coinPrice: g.coinPrice,
                        description: g.description || '',
                        isActive: g.isActive,
                        sortOrder: g.sortOrder || 0,
                      })
                    }
                    className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleGift(g)}
                    className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
                  >
                    {g.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
