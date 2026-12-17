import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';

/// Placeholder for sections that are built in later steps.
class SectionPlaceholderScreen extends StatelessWidget {
  const SectionPlaceholderScreen({super.key, required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 12, AppSpacing.screenGutter, AppSpacing.navClearance),
      children: [Text(title, style: AppText.title.copyWith(fontSize: 32))],
    );
  }
}
