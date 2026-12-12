import type { Db } from '../db/index.js';
import { addDays, bakuDay } from '../money/dates.js';
import { formatAmount } from '../money/amount.js';

/** Təklifə cavab gözləyirik, amma bu qədər gündür heç kim yazmayıb. */
export const STALE_DAYS = 3;

const diff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

export const lastStep = (p: { sent_at: string | null; followed_at: string | null; created_at: string }): string =>
  [p.followed_at, p.sent_at ?? bakuDay(p.created_at)].filter(Boolean).sort().pop() as string;

/** Son addımdan (göndərmə və ya «yazdım») bu günə qədər neçə gün keçib. */
export function quietDays(p: { sent_at: string | null; followed_at: string | null; created_at: string }, today: string): number {
  const base = lastStep(p);
  return Math.max(0, diff(today, base));
}

/** Müştəriyə göndərməyə hazır, qısa və təbii mesaj. */
export function followUpDraft(name: string | null, title: string, quiet: number): string {
  const hi = name ? `Salam, ${name.split(' ')[0]}!` : 'Salam!';
  return quiet >= 7
    ? `${hi} «${title}» təklifini sizə göndərəndən bir qədər keçib. Hələ də aktualdırsa, vaxtınıza uyğun bir zəng edək. Aktual deyilsə, bunu da bilmək mənim üçün vacibdir.`
    : `${hi} «${title}» təklifimlə bağlı sualınız yarandımı? İstəsəniz, qısa bir zəngdə bütün məqamları aydınlaşdıraq.`;
}

export type SalesWeek = { sent: number; sent_q: number; won: number; won_q: number; lost: number; quiet: { title: string; who: string | null; days: number }[] };

/** Son 7 günün satış mənzərəsi və soyuyan təkliflər. */
export function salesWeek(db: Db, now: Date): SalesWeek {
  const to = bakuDay(now.toISOString());
  const from = addDays(to, -6);
  const rows = db.prepare('SELECT p.title, p.amount_q, p.status, p.sent_at, p.followed_at, p.closed_at, p.created_at, c.name AS who FROM proposals p LEFT JOIN contacts c ON c.id = p.contact_id').all() as {
    title: string; amount_q: number; status: string; sent_at: string | null; followed_at: string | null; closed_at: string | null; created_at: string; who: string | null;
  }[];
  const inWeek = (d: string | null) => !!d && d >= from && d <= to;
  const sent = rows.filter((r) => inWeek(r.sent_at ?? bakuDay(r.created_at)));
  const won = rows.filter((r) => r.status === 'won' && inWeek(r.closed_at));
  const lost = rows.filter((r) => r.status === 'lost' && inWeek(r.closed_at));
  const quiet = rows.filter((r) => r.status === 'sent' || r.status === 'talk')
    .map((r) => ({ title: r.title, who: r.who, days: quietDays(r, to) }))
    .filter((r) => r.days >= STALE_DAYS).sort((a, b) => b.days - a.days);
  return { sent: sent.length, sent_q: sent.reduce((s, r) => s + r.amount_q, 0), won: won.length, won_q: won.reduce((s, r) => s + r.amount_q, 0), lost: lost.length, quiet };
}

export function salesLines(s: SalesWeek): string[] {
  const out: string[] = [];
  if (s.sent) out.push(`• Göndərilən təklif: ${s.sent} (${formatAmount(s.sent_q)})`);
  if (s.won) out.push(`• Qazanılan: ${s.won} (${formatAmount(s.won_q)})`);
  if (s.lost) out.push(`• İtirilən: ${s.lost}`);
  if (s.quiet.length) {
    out.push(`• Cavabsız qalanlar (${s.quiet.length}):`);
    for (const q of s.quiet.slice(0, 3)) out.push(`   – ${q.who ? `${q.who}, ` : ''}${q.title}: ${q.days} gündür sakitlik`);
  }
  return out;
}
