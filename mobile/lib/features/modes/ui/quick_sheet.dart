import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/tr.dart';
import '../data/mode_defs.dart';

/// The "+" button in a mode: the few things this profession adds most often.
Future<void> showQuickSheet(BuildContext context, ModeDef mode) {
  return showModalBottomSheet<void>(
    context: context,
    backgroundColor: const Color(0xFF111F3D),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    builder: (sheet) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(const Tr('Nə əlavə edək?', 'What would you like to add?').of(context), style: AppText.heading.copyWith(fontSize: 22)),
            const SizedBox(height: 12),
            for (final q in mode.quick)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Material(
                  color: AppColors.glassFill,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: const BorderSide(color: AppColors.glassEdge)),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: () {
                      Navigator.pop(sheet);
                      context.go('/m/${q.spec}?add=1');
                    },
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(q.label.of(context), style: AppText.body.copyWith(fontWeight: FontWeight.w700)), Text(q.hint.of(context), style: AppText.meta)]),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}
