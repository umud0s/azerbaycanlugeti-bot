import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

/// One bottom navigation slot: a route, a label and an icon painted in the given colour.
class NavItem {
  const NavItem({required this.path, required this.label, required this.icon});
  final String path;
  final String label;
  final Widget Function(Color color) icon;

  static Widget Function(Color) svg(String asset) => (c) => SvgPicture.asset(asset, width: 25, height: 25, colorFilter: ColorFilter.mode(c, BlendMode.srcIn));
  static Widget Function(Color) material(IconData d) => (c) => Icon(d, size: 25, color: c);
}
