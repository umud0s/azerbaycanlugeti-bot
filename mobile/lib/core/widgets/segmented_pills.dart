import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';
import '../theme/app_theme.dart';

/// Two or more pill tabs sharing the row equally.
class SegmentedPills extends StatelessWidget {
  const SegmentedPills({super.key, required this.labels, required this.selected, required this.onChanged});

  final List<String> labels;
  final int selected;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        for (var i = 0; i < labels.length; i++) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onChanged(i),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                height: 42,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: i == selected ? const Color(0x407FB8C0) : const Color(0x12FFFFFF),
                  borderRadius: BorderRadius.circular(21),
                ),
                child: Text(
                  labels[i],
                  style: AppText.body.copyWith(fontSize: 16, color: i == selected ? AppColors.accentLight : AppColors.ink),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}
