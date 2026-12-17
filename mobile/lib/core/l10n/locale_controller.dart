import 'dart:ui' as ui;

import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Languages the app ships with. Azerbaijani is the default.
const supportedAppLocales = [ui.Locale('az'), ui.Locale('en')];

/// Current UI language. Starts from the device language (English if the device is English, otherwise Azerbaijani).
class LocaleController extends Notifier<ui.Locale> {
  @override
  ui.Locale build() {
    final device = ui.PlatformDispatcher.instance.locale.languageCode;
    return device == 'en' ? const ui.Locale('en') : const ui.Locale('az');
  }

  void select(ui.Locale locale) => state = locale;
}

final localeProvider = NotifierProvider<LocaleController, ui.Locale>(LocaleController.new);
