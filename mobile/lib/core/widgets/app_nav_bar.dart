import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';

enum AppTab {
  today('/today', 'assets/icons/nav_today.svg'),
  work('/work', 'assets/icons/nav_work.svg'),
  finance('/finance', 'assets/icons/nav_finance.svg'),
  personal('/personal', 'assets/icons/nav_personal.svg');

  const AppTab(this.path, this.icon);
  final String path;
  final String icon;

  String label(BuildContext context) {
    final l10n = context.l10n;
    return switch (this) {
      AppTab.today => l10n.navToday,
      AppTab.work => l10n.navWork,
      AppTab.finance => l10n.navFinance,
      AppTab.personal => l10n.navPersonal,
    };
  }
}

/// Floating bottom navigation: two tabs, a raised "+" button, two tabs. Always visible and fixed.
class AppNavBar extends StatelessWidget {
  const AppNavBar({super.key, required this.current, required this.onSelect, required this.onQuickAdd});

  final AppTab current;
  final ValueChanged<AppTab> onSelect;
  final VoidCallback onQuickAdd;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(14, 0, 14, AppSpacing.navBottomGap + (bottom > 0 ? bottom - 8 : 0)),
      child: SizedBox(
        height: AppSpacing.navHeight + 28,
        child: Stack(
          alignment: Alignment.bottomCenter,
          clipBehavior: Clip.none,
          children: [
            Container(
              height: AppSpacing.navHeight,
              decoration: BoxDecoration(
                color: AppColors.navSurface,
                borderRadius: BorderRadius.circular(AppSpacing.navHeight / 2),
                border: Border.all(color: AppColors.glassEdge),
              ),
              child: Row(
                children: [
                  _tab(context, AppTab.today),
                  _tab(context, AppTab.work),
                  const SizedBox(width: 76),
                  _tab(context, AppTab.finance),
                  _tab(context, AppTab.personal),
                ],
              ),
            ),
            Positioned(
              bottom: AppSpacing.navHeight - 36,
              child: Semantics(
                button: true,
                label: context.l10n.quickAdd,
                child: GestureDetector(
                  onTap: onQuickAdd,
                  child: Container(
                    width: 64,
                    height: 64,
                    decoration: const BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: AppColors.quickButtonGradient,
                      boxShadow: [
                        BoxShadow(color: Color(0xFF0A1630), spreadRadius: 4),
                        BoxShadow(color: Color(0xD9000000), blurRadius: 18, offset: Offset(0, 12), spreadRadius: -6),
                      ],
                    ),
                    child: const Icon(Icons.add_rounded, size: 34, color: AppColors.accentInk),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _tab(BuildContext context, AppTab tab) {
    final on = tab == current;
    return Expanded(
      child: Semantics(
        button: true,
        selected: on,
        label: tab.label(context),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => onSelect(tab),
          child: Center(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 160),
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: on ? const Color(0x337FB8C0) : Colors.transparent,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Center(
                child: SvgPicture.asset(
                  tab.icon,
                  width: 25,
                  height: 25,
                  colorFilter: ColorFilter.mode(on ? AppColors.accent : AppColors.mute, BlendMode.srcIn),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
