import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/ui/login_screen.dart';
import '../../features/auth/ui/splash_screen.dart';
import '../../features/engine/ui/list_screen.dart';
import '../../features/modes/data/mode_defs.dart';
import '../../features/modes/data/mode_providers.dart';
import '../../features/modes/data/mode_specs.dart';
import '../../features/modes/ui/mode_screens.dart';
import '../../features/sections/ui/coming_soon_screen.dart';
import '../../features/sections/ui/personal_screen.dart';
import '../../features/settings/ui/settings_screen.dart';
import '../../features/today/ui/today_screen.dart';
import '../auth/session.dart';
import '../l10n/l10n.dart';
import 'app_shell.dart';

/// Where a user may be, given who is signed in and which mode is on. Pure, so it is easy to test.
String? routeGuard({required SessionStatus status, required String mode, required String path}) {
  if (status == SessionStatus.loading) return path == '/splash' ? null : '/splash';
  if (status == SessionStatus.signedOut) return path == '/login' ? null : '/login';
  if (path == '/login' || path == '/splash' || path == '/') return '/today';
  if (mode != 'normal') {
    final ok = path == '/today' || path == '/settings' || path == '/modes' || modeDef(mode).tabs.any((t) => path == '/m/${t.spec}');
    return ok ? null : '/today';
  }
  if (path.startsWith('/m/')) return '/today';
  return null;
}

GoRouter buildRouter(WidgetRef ref) {
  final refresh = ValueNotifier<int>(0);
  ref.listen(sessionProvider, (_, _) => refresh.value++);
  ref.listen(modeProvider, (_, _) => refresh.value++);

  CustomTransitionPage<void> page(GoRouterState state, Widget body) => CustomTransitionPage<void>(
        key: ValueKey(state.uri.path),
        child: AppShell(path: state.uri.path, child: body),
        transitionsBuilder: (_, _, _, child) => child,
      );

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refresh,
    redirect: (context, state) => routeGuard(status: ref.read(sessionProvider).status, mode: ref.read(modeProvider), path: state.uri.path),
    routes: [
      GoRoute(path: '/splash', builder: (_, _) => const SplashScreen()),
      GoRoute(path: '/login', builder: (_, _) => const LoginScreen()),
      GoRoute(
        path: '/today',
        pageBuilder: (_, s) => page(s, Consumer(builder: (_, r, _) => r.watch(modeProvider) == 'normal' ? const TodayScreen() : const ModeHomeScreen())),
      ),
      GoRoute(path: '/work', pageBuilder: (_, s) => page(s, Builder(builder: (c) => SectionPlaceholderScreen(title: c.l10n.navWork)))),
      GoRoute(path: '/finance', pageBuilder: (_, s) => page(s, Builder(builder: (c) => SectionPlaceholderScreen(title: c.l10n.navFinance)))),
      GoRoute(path: '/personal', pageBuilder: (_, s) => page(s, const PersonalScreen())),
      GoRoute(path: '/settings', pageBuilder: (_, s) => page(s, const SettingsScreen())),
      GoRoute(path: '/modes', pageBuilder: (_, s) => page(s, const ModesScreen())),
      GoRoute(
        path: '/m/:spec',
        redirect: (_, s) => modeSpecs.containsKey(s.pathParameters['spec']) ? null : '/today',
        pageBuilder: (_, s) => page(s, ListScreen(specId: s.pathParameters['spec']!, openAdd: s.uri.queryParameters['add'] == '1')),
      ),
    ],
  );
}
