import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';

abstract final class AppTheme {
  static const _font = 'LeagueSpartan';

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(
      seedColor: AppColors.accent,
      brightness: Brightness.dark,
    ).copyWith(
      primary: AppColors.accent,
      onPrimary: AppColors.accentInk,
      surface: AppColors.background,
      onSurface: AppColors.ink,
      error: AppColors.alert,
    );
    final base = ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      fontFamily: _font,
      scaffoldBackgroundColor: AppColors.background,
      splashFactory: NoSplash.splashFactory,
      highlightColor: Colors.transparent,
    );
    return base.copyWith(
      textTheme: base.textTheme.apply(bodyColor: AppColors.ink, displayColor: AppColors.ink),
      snackBarTheme: const SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: Color(0xF0142243),
        contentTextStyle: TextStyle(color: AppColors.ink, fontFamily: _font, fontSize: 15),
      ),
    );
  }
}

/// Named text styles used across screens.
abstract final class AppText {
  static const _font = 'LeagueSpartan';
  static const title = TextStyle(fontFamily: _font, fontSize: 28, fontWeight: FontWeight.w700, color: AppColors.ink);
  static const heading = TextStyle(fontFamily: _font, fontSize: 24, fontWeight: FontWeight.w700, color: AppColors.ink);
  static const body = TextStyle(fontFamily: _font, fontSize: 17, fontWeight: FontWeight.w500, color: AppColors.ink);
  static const meta = TextStyle(fontFamily: _font, fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.mute);
  static const label = TextStyle(fontFamily: _font, fontSize: 12.5, fontWeight: FontWeight.w500, color: AppColors.mute);
  static const action = TextStyle(fontFamily: _font, fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.accent);
  static const bigNumber = TextStyle(fontFamily: _font, fontSize: 40, fontWeight: FontWeight.w700, color: AppColors.ink, height: 1.1);
  static const button = TextStyle(fontFamily: _font, fontSize: 18, fontWeight: FontWeight.w700, color: AppColors.accentInk);
}
