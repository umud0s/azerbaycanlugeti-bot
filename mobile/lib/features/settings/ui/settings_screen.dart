import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/session.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/tr.dart';
import '../../../core/widgets/glass_card.dart';
import '../../../core/widgets/language_switch.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lang = Localizations.localeOf(context).languageCode;
    final user = ref.watch(sessionProvider).user;
    Widget row(String title, {String? hint, VoidCallback? onTap, Color? color}) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: GlassCard(
            onTap: onTap, radius: AppSpacing.radiusCard, padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 18),
            child: Row(children: [Expanded(child: Text(title, style: AppText.body.copyWith(color: color))), if (hint != null) Text(hint, style: AppText.meta)]),
          ),
        );
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 8, AppSpacing.screenGutter, AppSpacing.navClearance),
      children: [
        Align(alignment: Alignment.centerLeft, child: IconButton(onPressed: () => context.go('/today'), icon: const Icon(Icons.arrow_back_rounded, color: AppColors.ink))),
        Text(const Tr('Ayarlar', 'Settings').byCode(lang), style: AppText.title.copyWith(fontSize: 32)),
        if (user != null && user.email != null) Padding(padding: const EdgeInsets.only(top: 4, bottom: 8), child: Text(user.email!, style: AppText.meta)),
        const SizedBox(height: 10),
        row(const Tr('Peşə rejimi', 'Profession mode').byCode(lang), hint: const Tr('Taksi, mühasib, həkim…', 'Taxi, accountant, doctor…').byCode(lang), onTap: () => context.go('/modes')),
        Padding(padding: const EdgeInsets.only(bottom: 10), child: Align(alignment: Alignment.centerLeft, child: Row(children: [Text(const Tr('Dil', 'Language').byCode(lang), style: AppText.meta), const SizedBox(width: 12), const LanguageSwitch()]))),
        row(const Tr('Çıxış', 'Sign out').byCode(lang), color: AppColors.alert, onTap: () => ref.read(sessionProvider.notifier).signOut()),
      ],
    );
  }
}
