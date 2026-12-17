import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../l10n/locale_controller.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';

/// Small AZ / EN toggle.
class LanguageSwitch extends ConsumerWidget {
  const LanguageSwitch({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final current = ref.watch(localeProvider).languageCode;
    final l10n = context.l10n;
    Widget chip(String code, String label) {
      final on = current == code;
      return GestureDetector(
        onTap: () => ref.read(localeProvider.notifier).select(Locale(code)),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(
            color: on ? const Color(0x407FB8C0) : Colors.transparent,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Text(label, style: AppText.meta.copyWith(color: on ? AppColors.accentLight : AppColors.mute, fontWeight: FontWeight.w600)),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: const Color(0x12FFFFFF), borderRadius: BorderRadius.circular(18)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [chip('az', l10n.languageAz), chip('en', l10n.languageEn)]),
    );
  }
}
