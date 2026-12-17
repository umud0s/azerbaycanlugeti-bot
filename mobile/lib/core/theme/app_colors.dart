import 'package:material_ui/material_ui.dart';

/// Calm-sea palette shared with the web app.
abstract final class AppColors {
  static const background = Color(0xFF0B1630);
  static const backgroundDeep = Color(0xFF0A1328);
  static const ink = Color(0xFFEEF2FA);
  static const mute = Color(0xFFB6C1D8);
  static const accent = Color(0xFF7FB8C0);
  static const accentInk = Color(0xFF0B2A31);
  static const accentLight = Color(0xFFCFE8EC);
  static const accentDark = Color(0xFF3F7E88);
  static const alert = Color(0xFFEBA89D);
  static const warm = Color(0xFFD8CC9A);
  static const navSurface = Color(0xE00A1630);

  static const glassFill = Color(0x14FFFFFF);
  static const glassEdge = Color(0x1FFFFFFF);

  static const accentGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFA6D3D9), Color(0xFF5D9FA9)],
  );

  static const quickButtonGradient = SweepGradient(
    startAngle: 3.66,
    endAngle: 3.66 + 6.2832,
    colors: [Color(0xFFD8EEF1), accent, accentDark, Color(0xFFA6D3D9), Color(0xFFD8EEF1)],
  );
}
