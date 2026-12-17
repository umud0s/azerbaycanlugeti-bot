import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/ui/login_screen.dart';
import '../../features/sections/ui/coming_soon_screen.dart';
import '../../features/sections/ui/personal_screen.dart';
import '../../features/today/ui/today_screen.dart';
import '../l10n/l10n.dart';
import '../widgets/app_nav_bar.dart';
import 'app_shell.dart';

GoRouter buildRouter() {
  CustomTransitionPage<void> tab(GoRouterState state, AppTab tab, Widget Function(BuildContext) body) {
    return CustomTransitionPage<void>(
      key: state.pageKey,
      child: Builder(builder: (context) => AppShell(current: tab, child: body(context))),
      transitionsBuilder: (_, _, _, child) => child,
    );
  }

  return GoRouter(
    initialLocation: '/login',
    routes: [
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      GoRoute(path: '/today', pageBuilder: (_, s) => tab(s, AppTab.today, (_) => const TodayScreen())),
      GoRoute(path: '/work', pageBuilder: (_, s) => tab(s, AppTab.work, (c) => SectionPlaceholderScreen(title: c.l10n.navWork))),
      GoRoute(path: '/finance', pageBuilder: (_, s) => tab(s, AppTab.finance, (c) => SectionPlaceholderScreen(title: c.l10n.navFinance))),
      GoRoute(path: '/personal', pageBuilder: (_, s) => tab(s, AppTab.personal, (_) => const PersonalScreen())),
    ],
  );
}
