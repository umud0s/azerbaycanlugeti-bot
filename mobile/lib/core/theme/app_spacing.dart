/// Spacing and radius scale (logical pixels).
abstract final class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 22;
  static const double xxl = 32;

  static const double radiusField = 20;
  static const double radiusRow = 22;
  static const double radiusCard = 26;
  static const double radiusPill = 30;
  static const double screenGutter = 22;
  static const double navHeight = 70;
  static const double navBottomGap = 18;

  /// Bottom padding so scrolling content never hides behind the floating navigation bar.
  static const double navClearance = navHeight + navBottomGap + 36;
}
