import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/session.dart';
import '../../../core/l10n/l10n.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/tr.dart';
import '../../../core/widgets/glass_card.dart';

/// "Today" home screen. Design preview with sample data; real data arrives in a later step.
class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final name = ref.watch(sessionProvider).user?.name ?? '';
    final now = DateTime.now();
    final locale = Localizations.localeOf(context).toString();
    final date = DateFormat.MMMMEEEEd(locale).format(now);
    final hello = now.hour < 12
        ? l10n.greetingMorning(name)
        : now.hour < 18
            ? l10n.greetingDay(name)
            : l10n.greetingEvening(name);
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 12, AppSpacing.screenGutter, AppSpacing.navClearance),
      children: [
        Row(children: [
          Expanded(child: Text(date, style: AppText.meta)),
          IconButton(onPressed: () => context.go('/settings'), icon: const Icon(Icons.settings_outlined, color: AppColors.mute)),
        ]),
        const SizedBox(height: 4),
        Text(hello, style: AppText.heading),
        const SizedBox(height: 16),
        GlassCard(
          radius: 28,
          padding: const EdgeInsets.fromLTRB(22, 20, 22, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(l10n.balanceLabel, style: AppText.meta),
              const SizedBox(height: 2),
              const Text('1 250 ₼', style: AppText.bigNumber),
              const SizedBox(height: 4),
              Text(l10n.canSpendToday('68 ₼'), style: AppText.meta.copyWith(color: AppColors.accent, fontSize: 16)),
            ],
          ),
        ),
        const SizedBox(height: 22),
        Padding(padding: const EdgeInsets.only(left: 4), child: Text(l10n.sectionToday, style: AppText.meta)),
        const SizedBox(height: 6),
        _ActionRow(color: AppColors.accent, title: l10n.sampleTaskTitle, meta: l10n.sampleTaskMeta, action: l10n.actionDone),
        _ActionRow(color: AppColors.warm, title: l10n.sampleMedTitle, meta: l10n.sampleMedMeta, action: l10n.actionTaken),
        _ActionRow(color: AppColors.alert, title: l10n.sampleContactTitle, meta: l10n.sampleContactMeta, action: l10n.actionMessaged),
        const SizedBox(height: 18),
        Center(
          child: TextButton(
            onPressed: () => context.go('/modes'),
            child: Text(const Tr('Peşə rejimləri: taksi, mühasib, həkim', 'Profession modes: taxi, accountant, doctor').of(context), style: AppText.meta.copyWith(decoration: TextDecoration.underline)),
          ),
        ),
      ],
    );
  }
}

class _ActionRow extends StatelessWidget {
  const _ActionRow({required this.color, required this.title, required this.meta, required this.action});

  final Color color;
  final String title;
  final String meta;
  final String action;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: GlassCard(
        child: Row(
          children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: AppText.body),
                  const SizedBox(height: 1),
                  Text(meta, style: AppText.meta.copyWith(fontSize: 13)),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Text(action, style: AppText.action),
          ],
        ),
      ),
    );
  }
}
