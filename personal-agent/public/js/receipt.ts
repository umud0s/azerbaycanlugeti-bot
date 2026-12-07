import { api } from './api.js';
import { toast } from './ui.js';
import { qToInput, bakuNowLocal } from './time.js';

const MAX_SIDE = 1280;

/** Faylı seçdirir. Klik hadisəsi daxilində sinxron çağırılmalıdır, yoxsa telefon brauzeri pəncərəni açmır. */
function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    let settled = false;
    const finish = (f: File | null) => { if (settled) return; settled = true; input.remove(); resolve(f); };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

/** Şəkli ~1280px-ə kiçildib JPEG base64 edir: sürətli yüklənir, API-nin ölçü limitinə sığır. */
async function downscale(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82).split(',')[1];
}

type Scan = { amount_q: number; merchant: string | null; date: string | null; category_id: number | null };

/** Qəbz şəklini oxuyur və xərc formasının ilkin dəyərlərini qaytarır. Ləğv olunsa null. */
export async function scanReceiptToForm(d: { accounts: { id: number }[] }): Promise<Record<string, string> | null> {
  const file = await pickFile();
  if (!file) return null;
  toast('Qəbz oxunur…');
  const image = await downscale(file);
  const r = await api<Scan>('POST', '/receipts/scan', { image, media_type: 'image/jpeg' });
  const at = r.date ? `${r.date}T12:00` : bakuNowLocal();
  return {
    note: r.merchant ?? 'Qəbz',
    amount_q: qToInput(r.amount_q),
    category_id: String(r.category_id ?? ''),
    account_id: String(d.accounts[0]?.id ?? ''),
    at,
  };
}
