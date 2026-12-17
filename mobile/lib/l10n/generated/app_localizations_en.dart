// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appName => 'Beynim';

  @override
  String get signInTitle => 'Sign in to continue.';

  @override
  String get signUpTitle =>
      'Create an account. Your data is kept separately and belongs only to you.';

  @override
  String get tabSignIn => 'Sign in';

  @override
  String get tabSignUp => 'Sign up';

  @override
  String get fieldName => 'Your name';

  @override
  String get fieldEmail => 'Email';

  @override
  String get fieldPassword => 'Password';

  @override
  String get forgotPassword => 'Forgot your password?';

  @override
  String get continueWithGoogle => 'Continue with Google';

  @override
  String get orDivider => 'or';

  @override
  String get navToday => 'Today';

  @override
  String get navWork => 'Work';

  @override
  String get navFinance => 'Finance';

  @override
  String get navPersonal => 'Personal';

  @override
  String get quickAdd => 'Quick add';

  @override
  String dateToday(String date) {
    return '$date';
  }

  @override
  String greetingMorning(String name) {
    return 'Good morning, $name';
  }

  @override
  String greetingDay(String name) {
    return 'Good afternoon, $name';
  }

  @override
  String greetingEvening(String name) {
    return 'Good evening, $name';
  }

  @override
  String get balanceLabel => 'Balance';

  @override
  String canSpendToday(String amount) {
    return 'you can spend $amount today';
  }

  @override
  String get sectionToday => 'Today';

  @override
  String get actionDone => 'Done';

  @override
  String get actionTaken => 'Taken';

  @override
  String get actionMessaged => 'Messaged';

  @override
  String get sectionPersonalTitle => 'Personal';

  @override
  String get sectionPersonalSubtitle => 'Your everyday life in one place';

  @override
  String get itemHealth => 'Health';

  @override
  String get itemMedications => 'Medications';

  @override
  String get itemHabits => 'Habits';

  @override
  String get itemShopping => 'Shopping list';

  @override
  String get itemOccasions => 'Important days';

  @override
  String get itemDocuments => 'Documents';

  @override
  String habitStreak(int days) {
    return '$days days in a row';
  }

  @override
  String get sampleTaskTitle => 'Send the proposal';

  @override
  String get sampleTaskMeta => '14:00 · Work';

  @override
  String get sampleMedTitle => 'Vitamin D';

  @override
  String get sampleMedMeta => '09:00 · Medication';

  @override
  String get sampleContactTitle => 'Reach out to Rashid: quiet for 5 days';

  @override
  String get sampleContactMeta => 'A message draft is ready';

  @override
  String get languageAz => 'AZ';

  @override
  String get languageEn => 'EN';
}
