import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

/// Translucent blurred surface with a thin edge.
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: 15),
    this.radius = AppSpacing.radiusRow,
    this.onTap,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final shape = BorderRadius.circular(radius);
    return ClipRRect(
      borderRadius: shape,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
        child: Material(
          color: AppColors.glassFill,
          shape: RoundedRectangleBorder(borderRadius: shape, side: const BorderSide(color: AppColors.glassEdge)),
          child: InkWell(onTap: onTap, borderRadius: shape, child: Padding(padding: padding, child: child)),
        ),
      ),
    );
  }
}
