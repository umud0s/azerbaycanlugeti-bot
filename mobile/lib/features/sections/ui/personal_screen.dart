import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/l10n.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/glass_card.dart';

/// Section screen: a screen title and one rounded button per area.
class PersonalScreen extends StatelessWidget {
  const PersonalScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final items = <(String, String?)>[
      (l10n.itemHealth, null),
      (l10n.itemMedications, null),
      (l10n.itemHabits, l10n.habitStreak(3)),
      (l10n.itemShopping, null),
      (l10n.itemOccasions, null),
      (l10n.itemDocuments, null),
    ];
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 12, AppSpacing.screenGutter, AppSpacing.navClearance),
      children: [
        Text(l10n.sectionPersonalTitle, style: AppText.title.copyWith(fontSize: 32)),
        const SizedBox(height: 4),
        Text(l10n.sectionPersonalSubtitle, style: AppText.meta.copyWith(fontSize: 16)),
        const SizedBox(height: 16),
        for (final (title, hint) in items)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: GlassCard(
              radius: AppSpacing.radiusCard,
              padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 20),
              onTap: () {},
              child: Row(
                children: [
                  Expanded(child: Text(title, style: AppText.body.copyWith(fontSize: 19))),
                  if (hint != null) Text(hint, style: AppText.meta.copyWith(color: AppColors.accent, fontSize: 15))
                  else const Icon(Icons.chevron_right_rounded, color: AppColors.mute),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
