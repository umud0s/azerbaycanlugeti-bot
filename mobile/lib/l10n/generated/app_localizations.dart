import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_az.dart';
import 'app_localizations_en.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'generated/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        ...GlobalMaterialLocalizations.delegates,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('az'),
    Locale('en'),
  ];

  /// No description provided for @appName.
  ///
  /// In en, this message translates to:
  /// **'Beynim'**
  String get appName;

  /// No description provided for @signInTitle.
  ///
  /// In en, this message translates to:
  /// **'Sign in to continue.'**
  String get signInTitle;

  /// No description provided for @signUpTitle.
  ///
  /// In en, this message translates to:
  /// **'Create an account. Your data is kept separately and belongs only to you.'**
  String get signUpTitle;

  /// No description provided for @tabSignIn.
  ///
  /// In en, this message translates to:
  /// **'Sign in'**
  String get tabSignIn;

  /// No description provided for @tabSignUp.
  ///
  /// In en, this message translates to:
  /// **'Sign up'**
  String get tabSignUp;

  /// No description provided for @fieldName.
  ///
  /// In en, this message translates to:
  /// **'Your name'**
  String get fieldName;

  /// No description provided for @fieldEmail.
  ///
  /// In en, this message translates to:
  /// **'Email'**
  String get fieldEmail;

  /// No description provided for @fieldPassword.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get fieldPassword;

  /// No description provided for @forgotPassword.
  ///
  /// In en, this message translates to:
  /// **'Forgot your password?'**
  String get forgotPassword;

  /// No description provided for @continueWithGoogle.
  ///
  /// In en, this message translates to:
  /// **'Continue with Google'**
  String get continueWithGoogle;

  /// No description provided for @orDivider.
  ///
  /// In en, this message translates to:
  /// **'or'**
  String get orDivider;

  /// No description provided for @navToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get navToday;

  /// No description provided for @navWork.
  ///
  /// In en, this message translates to:
  /// **'Work'**
  String get navWork;

  /// No description provided for @navFinance.
  ///
  /// In en, this message translates to:
  /// **'Finance'**
  String get navFinance;

  /// No description provided for @navPersonal.
  ///
  /// In en, this message translates to:
  /// **'Personal'**
  String get navPersonal;

  /// No description provided for @quickAdd.
  ///
  /// In en, this message translates to:
  /// **'Quick add'**
  String get quickAdd;

  /// No description provided for @dateToday.
  ///
  /// In en, this message translates to:
  /// **'{date}'**
  String dateToday(String date);

  /// No description provided for @greetingMorning.
  ///
  /// In en, this message translates to:
  /// **'Good morning, {name}'**
  String greetingMorning(String name);

  /// No description provided for @greetingDay.
  ///
  /// In en, this message translates to:
  /// **'Good afternoon, {name}'**
  String greetingDay(String name);

  /// No description provided for @greetingEvening.
  ///
  /// In en, this message translates to:
  /// **'Good evening, {name}'**
  String greetingEvening(String name);

  /// No description provided for @balanceLabel.
  ///
  /// In en, this message translates to:
  /// **'Balance'**
  String get balanceLabel;

  /// No description provided for @canSpendToday.
  ///
  /// In en, this message translates to:
  /// **'you can spend {amount} today'**
  String canSpendToday(String amount);

  /// No description provided for @sectionToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get sectionToday;

  /// No description provided for @actionDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get actionDone;

  /// No description provided for @actionTaken.
  ///
  /// In en, this message translates to:
  /// **'Taken'**
  String get actionTaken;

  /// No description provided for @actionMessaged.
  ///
  /// In en, this message translates to:
  /// **'Messaged'**
  String get actionMessaged;

  /// No description provided for @sectionPersonalTitle.
  ///
  /// In en, this message translates to:
  /// **'Personal'**
  String get sectionPersonalTitle;

  /// No description provided for @sectionPersonalSubtitle.
  ///
  /// In en, this message translates to:
  /// **'Your everyday life in one place'**
  String get sectionPersonalSubtitle;

  /// No description provided for @itemHealth.
  ///
  /// In en, this message translates to:
  /// **'Health'**
  String get itemHealth;

  /// No description provided for @itemMedications.
  ///
  /// In en, this message translates to:
  /// **'Medications'**
  String get itemMedications;

  /// No description provided for @itemHabits.
  ///
  /// In en, this message translates to:
  /// **'Habits'**
  String get itemHabits;

  /// No description provided for @itemShopping.
  ///
  /// In en, this message translates to:
  /// **'Shopping list'**
  String get itemShopping;

  /// No description provided for @itemOccasions.
  ///
  /// In en, this message translates to:
  /// **'Important days'**
  String get itemOccasions;

  /// No description provided for @itemDocuments.
  ///
  /// In en, this message translates to:
  /// **'Documents'**
  String get itemDocuments;

  /// No description provided for @habitStreak.
  ///
  /// In en, this message translates to:
  /// **'{days} days in a row'**
  String habitStreak(int days);

  /// No description provided for @sampleTaskTitle.
  ///
  /// In en, this message translates to:
  /// **'Send the proposal'**
  String get sampleTaskTitle;

  /// No description provided for @sampleTaskMeta.
  ///
  /// In en, this message translates to:
  /// **'14:00 · Work'**
  String get sampleTaskMeta;

  /// No description provided for @sampleMedTitle.
  ///
  /// In en, this message translates to:
  /// **'Vitamin D'**
  String get sampleMedTitle;

  /// No description provided for @sampleMedMeta.
  ///
  /// In en, this message translates to:
  /// **'09:00 · Medication'**
  String get sampleMedMeta;

  /// No description provided for @sampleContactTitle.
  ///
  /// In en, this message translates to:
  /// **'Reach out to Rashid: quiet for 5 days'**
  String get sampleContactTitle;

  /// No description provided for @sampleContactMeta.
  ///
  /// In en, this message translates to:
  /// **'A message draft is ready'**
  String get sampleContactMeta;

  /// No description provided for @languageAz.
  ///
  /// In en, this message translates to:
  /// **'AZ'**
  String get languageAz;

  /// No description provided for @languageEn.
  ///
  /// In en, this message translates to:
  /// **'EN'**
  String get languageEn;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['az', 'en'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'az':
      return AppLocalizationsAz();
    case 'en':
      return AppLocalizationsEn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
