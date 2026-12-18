import 'package:material_ui/material_ui.dart';

import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'nav_item.dart';

/// The four standard tabs.
List<NavItem> standardNav(BuildContext context) {
  final l10n = context.l10n;
  return [
    NavItem(path: '/today', label: l10n.navToday, icon: NavItem.svg('assets/icons/nav_today.svg')),
    NavItem(path: '/work', label: l10n.navWork, icon: NavItem.svg('assets/icons/nav_work.svg')),
    NavItem(path: '/finance', label: l10n.navFinance, icon: NavItem.svg('assets/icons/nav_finance.svg')),
    NavItem(path: '/personal', label: l10n.navPersonal, icon: NavItem.svg('assets/icons/nav_personal.svg')),
  ];
}

/// Floating bottom navigation: two tabs, a raised "+" button, two tabs. Always visible and fixed.
class AppNavBar extends StatelessWidget {
  const AppNavBar({super.key, required this.current, required this.items, required this.onSelect, required this.onQuickAdd});

  final String current;
  final List<NavItem> items;
  final ValueChanged<String> onSelect;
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
                  _tab(items[0]),
                  _tab(items[1]),
                  const SizedBox(width: 76),
                  _tab(items[2]),
                  _tab(items[3]),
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

  Widget _tab(NavItem item) {
    final on = item.path == current;
    return Expanded(
      child: Semantics(
        button: true,
        selected: on,
        label: item.label,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => onSelect(item.path),
          child: Center(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 160),
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: on ? const Color(0x337FB8C0) : Colors.transparent,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Center(child: item.icon(on ? AppColors.accent : AppColors.mute)),
            ),
          ),
        ),
      ),
    );
  }
}
