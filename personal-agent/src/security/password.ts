/** Parol qaydaları: uzun olsun, ən çox işlənən parollardan olmasın, e-poçta bənzəməsin. */
export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 128;

const COMMON = new Set([
  '1234567890', '0123456789', '1234512345', '12345678910', '123456789012', '1q2w3e4r5t', '1qaz2wsx3e', 'qwertyuiop', 'qwerty1234', 'qwerty12345',
  'qwertyuiop123', 'asdfghjkl1', 'asdfghjklqwerty', 'password12', 'password123', 'password1234', 'passw0rd123', 'parol12345', 'parol123456', 'parolparol',
  'azerbaycan', 'azerbaijan1', 'azerbaijan123', 'azerbaycan123', 'baku123456', 'bakubaku12', 'salam12345', 'salamsalam', 'sevgi12345', 'iloveyou12',
  'iloveyou123', 'letmein123', 'welcome123', 'admin12345', 'administrator', 'beynim1234', 'beynim12345', 'beynimbeynim', '0000000000', '1111111111',
  '1212121212', '1234554321', '9876543210', 'abcdefghij', 'abcd123456', 'abc1234567', 'football123', 'monkey1234', 'dragon1234', 'sunshine12',
]);

export type PasswordProblem = 'PASSWORD_SHORT' | 'PASSWORD_LONG' | 'PASSWORD_COMMON' | 'PASSWORD_PERSONAL';

export function checkPassword(pw: string, email = '', name = ''): PasswordProblem | null {
  const p = pw.normalize('NFKC');
  if ([...p].length < MIN_PASSWORD) return 'PASSWORD_SHORT';
  if (p.length > MAX_PASSWORD) return 'PASSWORD_LONG';
  const low = p.toLowerCase();
  if (COMMON.has(low) || new Set(low).size <= 2) return 'PASSWORD_COMMON';
  const local = email.toLowerCase().split('@')[0] ?? '';
  const nm = name.trim().toLowerCase();
  if ((local.length >= 4 && low.includes(local)) || (nm.length >= 4 && low.includes(nm))) return 'PASSWORD_PERSONAL';
  return null;
}
