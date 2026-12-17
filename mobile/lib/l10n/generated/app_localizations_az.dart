// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Azerbaijani (`az`).
class AppLocalizationsAz extends AppLocalizations {
  AppLocalizationsAz([String locale = 'az']) : super(locale);

  @override
  String get appName => 'Beynim';

  @override
  String get signInTitle => 'Davam etmək üçün daxil olun.';

  @override
  String get signUpTitle =>
      'Hesab açın: məlumatınız yalnız sizə məxsus ayrı yerdə saxlanılır.';

  @override
  String get tabSignIn => 'Daxil ol';

  @override
  String get tabSignUp => 'Qeydiyyat';

  @override
  String get fieldName => 'Adınız';

  @override
  String get fieldEmail => 'E-poçt';

  @override
  String get fieldPassword => 'Parol';

  @override
  String get forgotPassword => 'Parolu unutmusunuz?';

  @override
  String get continueWithGoogle => 'Google ilə davam et';

  @override
  String get orDivider => 'və ya';

  @override
  String get navToday => 'Bu gün';

  @override
  String get navWork => 'İş';

  @override
  String get navFinance => 'Maliyyə';

  @override
  String get navPersonal => 'Şəxsi';

  @override
  String get quickAdd => 'Sürətli əlavə';

  @override
  String dateToday(String date) {
    return '$date';
  }

  @override
  String greetingMorning(String name) {
    return 'Sabahınız xeyir, $name';
  }

  @override
  String greetingDay(String name) {
    return 'Günortanız xeyir, $name';
  }

  @override
  String greetingEvening(String name) {
    return 'Axşamınız xeyir, $name';
  }

  @override
  String get balanceLabel => 'Qalıq';

  @override
  String canSpendToday(String amount) {
    return 'bu gün $amount xərcləmək olar';
  }

  @override
  String get sectionToday => 'Bu gün';

  @override
  String get actionDone => 'Tamam';

  @override
  String get actionTaken => 'Qəbul';

  @override
  String get actionMessaged => 'Yazdım';

  @override
  String get sectionPersonalTitle => 'Şəxsi';

  @override
  String get sectionPersonalSubtitle => 'Gündəlik həyatınız bir yerdə';

  @override
  String get itemHealth => 'Sağlamlıq';

  @override
  String get itemMedications => 'Dərmanlar';

  @override
  String get itemHabits => 'Vərdişlər';

  @override
  String get itemShopping => 'Alış-veriş siyahısı';

  @override
  String get itemOccasions => 'Önəmli günlər';

  @override
  String get itemDocuments => 'Sənədlər';

  @override
  String habitStreak(int days) {
    return '$days gün ardıcıl';
  }

  @override
  String get sampleTaskTitle => 'Təklifi göndər';

  @override
  String get sampleTaskMeta => '14:00 · İş';

  @override
  String get sampleMedTitle => 'Vitamin D';

  @override
  String get sampleMedMeta => '09:00 · Dərman';

  @override
  String get sampleContactTitle => 'Rəşidlə əlaqə: 5 gündür sakitlik';

  @override
  String get sampleContactMeta => 'Mesaj mətni hazırdır';

  @override
  String get languageAz => 'AZ';

  @override
  String get languageEn => 'EN';
}
