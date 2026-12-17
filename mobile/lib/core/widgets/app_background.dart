import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

/// Mountain photo under a dark gradient. Every screen sits on this.
class AppBackground extends StatelessWidget {
  const AppBackground({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        const ColoredBox(color: AppColors.background),
        Image.asset('assets/images/bg.jpg', fit: BoxFit.cover, alignment: Alignment.bottomCenter),
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0x8C081026), Color(0xD1081026)],
            ),
          ),
        ),
        child,
      ],
    );
  }
}
