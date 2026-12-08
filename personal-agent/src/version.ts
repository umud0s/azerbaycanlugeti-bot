import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FILES = ['index.html', 'app.css', 'dist/app.js', 'sw.js', 'owl.svg', 'quote.js', 'bg.jpg'];

/** Veb fayllarının izi: server yeni versiya ilə başlayanda dəyişir, açıq qalmış səhifələr bununla köhnəldiyini bilir. */
export function webVersion(publicDir: string): string {
  const h = crypto.createHash('sha1');
  for (const f of FILES) {
    try { h.update(fs.readFileSync(path.join(publicDir, f))); } catch { h.update(`-${f}`); }
  }
  return h.digest('hex').slice(0, 12);
}
