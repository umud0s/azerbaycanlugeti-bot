import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../widgets/app_background.dart';
import '../widgets/app_nav_bar.dart';

/// Wraps the four main tabs. The navigation bar lives here, so it never moves or reloads between tabs.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.child, required this.current});

  final Widget child;
  final AppTab current;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      extendBody: true,
      body: AppBackground(child: SafeArea(bottom: false, child: child)),
      bottomNavigationBar: AppNavBar(
        current: current,
        onSelect: (tab) => context.go(tab.path),
        onQuickAdd: () => ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(context.l10n.quickAdd))),
      ),
    );
  }
}
