import '../util/tr.dart';
import 'api_client.dart';

const _messages = <String, Tr>{
  'NETWORK': Tr('İnternetə qoşulmaq olmadı. Bağlantını yoxlayın.', 'Could not reach the server. Check your connection.'),
  'BAD_PASSWORD': Tr('E-poçt və ya parol səhvdir.', 'Email or password is wrong.'),
  'CODE_REQUIRED': Tr('Doğrulama tətbiqindəki 6 rəqəmli kodu yazın.', 'Enter the 6-digit code from your authenticator app.'),
  'BAD_CODE': Tr('Kod səhvdir və ya vaxtı keçib.', 'The code is wrong or has expired.'),
  'TOO_MANY_ATTEMPTS': Tr('Çox cəhd oldu. 15 dəqiqə sonra yenidən yoxlayın.', 'Too many attempts. Try again in 15 minutes.'),
  'BAD_EMAIL': Tr('E-poçt ünvanı düzgün deyil.', 'The email address is not valid.'),
  'BAD_NAME': Tr('Adınızı yazın (ən çox 40 simvol).', 'Enter your name (up to 40 characters).'),
  'EMAIL_TAKEN': Tr('Bu e-poçtla hesab artıq var. Daxil olmağa çalışın.', 'An account with this email already exists. Try signing in.'),
  'PASSWORD_SHORT': Tr('Parol ən azı 10 simvol olmalıdır.', 'The password must be at least 10 characters.'),
  'PASSWORD_LONG': Tr('Parol çox uzundur.', 'The password is too long.'),
  'PASSWORD_COMMON': Tr('Bu parol çox yayılıb. Daha fərqli bir parol seçin.', 'This password is too common. Choose a different one.'),
  'PASSWORD_PERSONAL': Tr('Parolda adınız və ya e-poçtunuz olmasın.', 'The password must not contain your name or email.'),
  'REGISTRATION_CLOSED': Tr('Hazırda yeni qeydiyyat bağlıdır.', 'Sign-up is closed right now.'),
  'REGISTRATION_FULL': Tr('Hazırda yeni hesab qəbul olunmur.', 'New accounts are not accepted right now.'),
  'MOBILE_DISABLED': Tr('Server mobil girişi hələ açmayıb.', 'The server has not enabled mobile sign-in yet.'),
  'GOOGLE_DISABLED': Tr('Google ilə giriş hələ qoşulmayıb.', 'Google sign-in is not set up yet.'),
  'VALIDATION': Tr('Sahələri yoxlayın.', 'Please check the fields.'),
  'TIME_TAKEN': Tr('Bu vaxtda başqa randevu var. Başqa saat seçin.', 'There is another appointment at this time. Pick another time.'),
  'INVALID_REFERENCE': Tr('Seçilmiş qeyd tapılmadı.', 'The selected record was not found.'),
  'DUPLICATE': Tr('Bu qeyd artıq var.', 'This record already exists.'),
  'NOT_FOUND': Tr('Qeyd tapılmadı.', 'Record not found.'),
  'UNAUTHORIZED': Tr('Sessiya bitib. Yenidən daxil olun.', 'Your session has ended. Please sign in again.'),
};

String errorMessage(Object e, String lang) {
  if (e is ApiException) return (_messages[e.code] ?? const Tr('Xəta baş verdi. Bir az sonra yenidən yoxlayın.', 'Something went wrong. Please try again.')).byCode(lang);
  return const Tr('Xəta baş verdi. Bir az sonra yenidən yoxlayın.', 'Something went wrong. Please try again.').byCode(lang);
}
