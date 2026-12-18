import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/app_background.dart';

class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        body: AppBackground(
          child: Center(child: ClipRRect(borderRadius: BorderRadius.circular(28), child: Image.asset('assets/images/logo.png', width: 104, height: 104))),
        ),
      );
}
