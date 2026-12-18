import { play } from './sound.js';

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

let onAuthRequired: () => void = () => {};
export function setAuthHandler(fn: () => void): void {
  onAuthRequired = fn;
}

export async function api<T = unknown>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  // Dəyişiklik edən hər əməliyyatın nəticəsi səslə bildirilir: uğur, silmə, giriş, xəta.
  const mutating = method !== 'GET';
  if (res.status === 401 && path !== '/login') {
    onAuthRequired();
    throw new ApiError(401, 'UNAUTHORIZED');
  }
  if (res.status === 204) {
    if (mutating) play(path === '/login' ? 'hoot' : path === '/logout' ? 'back' : method === 'DELETE' ? 'delete' : 'success');
    return undefined as T;
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (mutating) play('error');
    throw new ApiError(res.status, data.error ?? 'ERROR');
  }
  if (mutating) play(method === 'DELETE' ? 'delete' : 'success');
  return data as T;
}

const MESSAGES: Record<string, string> = {
  ACCOUNT_HAS_TRANSACTIONS: 'Bu hesabda əməliyyat var, silmək olmur.',
  OVERPAYMENT: 'Ödəniş qalıq borcdan çoxdur.',
  ALREADY_PAID: 'Bu ödəniş artıq edilib.',
  SAME_ACCOUNT: 'Eyni hesaba köçürmək olmur.',
  VALIDATION: 'Sahələri yoxlayın.',
  INVALID_REFERENCE: 'Seçilmiş hesab və ya kateqoriya tapılmadı.',
  IN_USE: 'Bu qeyd başqa yerdə istifadə olunur.',
  TOO_MANY_ATTEMPTS: 'Çox cəhd oldu. 15 dəqiqə sonra yenidən yoxlayın.',
  BAD_PASSWORD: 'E-poçt və ya parol səhvdir.',
  BAD_EMAIL: 'E-poçt ünvanı düzgün deyil.',
  BAD_NAME: 'Adınızı yazın (ən çox 40 simvol).',
  EMAIL_TAKEN: 'Bu e-poçtla hesab artıq var. Daxil olmağa çalışın.',
  PASSWORD_SHORT: 'Parol ən azı 10 simvol olmalıdır.',
  PASSWORD_LONG: 'Parol çox uzundur.',
  PASSWORD_COMMON: 'Bu parol çox yayılıb. Daha fərqli bir parol seçin: üç-dörd sözdən ibarət cümlə yaxşıdır.',
  PASSWORD_PERSONAL: 'Parolda adınız və ya e-poçtunuz olmasın.',
  REGISTRATION_CLOSED: 'Hazırda yeni qeydiyyat bağlıdır.',
  REGISTRATION_FULL: 'Hazırda yeni hesab qəbul olunmur. Bir az sonra yenidən yoxlayın.',
  BAD_ORIGIN: 'Sorğu başqa saytdan göndərilib.',
  PRINCIPAL_OR_RECURRING: 'Ümumi məbləğ yoxdursa, ödəniş aylıq və ya illik olmalıdır.',
  INSTALLMENT_REQUIRED: 'Aylıq və illik borc üçün hər ödənişin məbləğini yazın.',
  INSTALLMENT_TOO_BIG: 'Hər ödənişin məbləği ümumi borcdan çox ola bilməz.',
  END_BEFORE_DUE: 'Son ödəniş tarixi növbəti ödənişdən əvvəl ola bilməz.',
  BAD_TOKEN: 'Token düzgün deyil. BotFather-in verdiyi tokeni tam kopyalayın.',
  NOT_LINKED: 'Telegram hələ bağlanmayıb.',
  NO_AI_KEY: 'Bu funksiya üçün əvvəlcə Ayarlar bölməsində Anthropic açarını yazın.',
  BAD_AI_KEY: 'Anthropic açarı düzgün deyil.',
  SCAN_FAILED: 'Qəbz oxunmadı. Şəkil aydın deyilsə, daha yaxından və işıqlı çəkin.',
  NOT_SUBSCRIBED: 'Bu cihaz bildirişə abunə deyil.',
  BAD_CODE: 'Kod səhvdir və ya vaxtı keçib. Doğrulama tətbiqindəki cari kodu yazın.',
  ALREADY_ENABLED: 'İki mərhələli giriş artıq açıqdır.',
  TIME_TAKEN: 'Bu vaxtda başqa randevu var. Başqa saat seçin.',
  REPEAT_NEEDS_DATE: 'Təkrarlanan tapşırıq üçün tarix və saat yazın.',
  BAD_TIMES: 'Saatları 08:00, 20:00 kimi yazın.',
  VALUE_RANGE: 'Dəyər real aralıqda deyil. Yoxlayın.',
  BAD_OMDB_KEY: 'OMDb açarı düzgün deyil.',
  NO_OMDB_KEY: 'Əvvəlcə Ayarlarda OMDb açarını yazın.',
  MOVIE_NOT_FOUND: 'Film IMDb-də tapılmadı. Adı ingiliscə yazmağı yoxlayın.',
  LOOKUP_FAILED: 'Film məlumatı gətirilmədi. Bir az sonra yenidən yoxlayın.',
  PASSWORD_TAKEN: 'Bu parol artıq işlədilir. Başqa parol seçin.',
  LIMIT: 'İstifadəçi sayı limitə çatıb.',
  FORBIDDEN: 'Bu əməliyyat yalnız əsas hesab üçündür.',
  NO_TRAVEL_KEY: 'Köməkçi üçün Ayarlar → Səyahət köməkçisi bölməsində pulsuz Google açarını yazın.',
  BAD_GEMINI_KEY: 'Açar düzgün görünmür. Google AI Studio-dan götürdüyünüz açarı (AQ. və ya AIza ilə başlayır) boşluqsuz və tam yazın.',
  TOO_MANY: 'Eyni anda üç araşdırma gedir. Biri bitəndən sonra yenisini göndərin.',
  ALREADY_ACCEPTED: 'Bu təklifdən plan artıq yaradılıb.',
  NOT_READY: 'Araşdırma hələ bitməyib.',
  SEND_FAILED: 'Telegram mesajı göndərə bilmədi. Bir az sonra yenidən yoxlayın.',
};
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? 'Xəta baş verdi. Yenidən yoxlayın.';
  if (e instanceof Error) return e.message;
  return 'Xəta baş verdi.';
}
