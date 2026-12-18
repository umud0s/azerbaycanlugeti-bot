import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/modes/data/mode_defs.dart';
import '../../features/modes/data/mode_providers.dart';
import '../../features/modes/ui/quick_sheet.dart';
import '../l10n/l10n.dart';
import '../widgets/app_background.dart';
import '../widgets/app_nav_bar.dart';
import '../widgets/nav_item.dart';

/// Wraps the main tabs. The navigation bar lives here, so it never moves or reloads between tabs.
/// In a profession mode the bar shows that mode's screens instead of the standard four.
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.child, required this.path});

  final Widget child;
  final String path;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = modeDef(ref.watch(modeProvider));
    final lang = Localizations.localeOf(context).languageCode;
    final items = mode.id == 'normal'
        ? standardNav(context)
        : [
            NavItem(path: '/today', label: context.l10n.navToday, icon: NavItem.svg('assets/icons/nav_today.svg')),
            for (final t in mode.tabs) NavItem(path: '/m/${t.spec}', label: t.label.byCode(lang), icon: NavItem.material(t.icon)),
          ];
    return Scaffold(
      extendBody: true,
      body: AppBackground(child: SafeArea(bottom: false, child: child)),
      bottomNavigationBar: AppNavBar(
        current: path,
        items: items,
        onSelect: (p) => context.go(p),
        onQuickAdd: () {
          if (mode.id == 'normal') {
            ScaffoldMessenger.of(context)
              ..hideCurrentSnackBar()
              ..showSnackBar(SnackBar(content: Text(context.l10n.quickAdd)));
          } else {
            showQuickSheet(context, mode);
          }
        },
      ),
    );
  }
}
