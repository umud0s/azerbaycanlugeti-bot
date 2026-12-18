import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/errors.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/format.dart';
import '../../../core/util/tr.dart';
import '../../../core/widgets/glass_card.dart';
import '../../../core/widgets/pill_button.dart';
import '../data/mode_defs.dart';
import '../data/mode_providers.dart';

/// Home ("Today") of a profession mode: today's numbers, what needs attention and shortcuts to the mode's sections.
class ModeHomeScreen extends ConsumerWidget {
  const ModeHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = modeDef(ref.watch(modeProvider));
    final lang = Localizations.localeOf(context).languageCode;
    final summary = ref.watch(modeSummaryProvider);
    return RefreshIndicator(
      color: AppColors.accent,
      backgroundColor: const Color(0xFF16264A),
      onRefresh: () async {
        ref.invalidate(modeSummaryProvider);
        await ref.read(modeSummaryProvider.future);
      },
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 12, AppSpacing.screenGutter, AppSpacing.navClearance),
        children: [
          Row(children: [
            Expanded(child: Text('${mode.title.byCode(lang)} ${lang == 'en' ? 'mode' : 'rejimi'}', style: AppText.meta)),
            IconButton(onPressed: () => context.go('/settings'), icon: const Icon(Icons.settings_outlined, color: AppColors.mute)),
          ]),
          Text(mode.lead.byCode(lang), style: AppText.heading),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton(
              style: OutlinedButton.styleFrom(shape: const StadiumBorder(), side: const BorderSide(color: Color(0x38FFFFFF))),
              onPressed: () => _switch(context, ref, 'normal'),
              child: Text(const Tr('Adi rejimə qayıt', 'Back to standard mode').byCode(lang), style: AppText.action.copyWith(color: AppColors.ink)),
            ),
            OutlinedButton(
              style: OutlinedButton.styleFrom(shape: const StadiumBorder(), side: const BorderSide(color: Color(0x38FFFFFF))),
              onPressed: () => context.go('/modes'),
              child: Text(const Tr('Rejimlər', 'Modes').byCode(lang), style: AppText.action.copyWith(color: AppColors.ink)),
            ),
          ]),
          const SizedBox(height: 16),
          summary.when(
            loading: () => const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator(color: AppColors.accent))),
            error: (e, _) => Padding(padding: const EdgeInsets.all(20), child: Text(errorMessage(e, lang), style: AppText.body)),
            data: (s) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 10, runSpacing: 14, children: [
                for (final t in s.tiles)
                  SizedBox(
                    width: (MediaQuery.sizeOf(context).width - AppSpacing.screenGutter * 2 - 10) / 2,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text((mode.tiles[t.id] ?? Tr(t.id, t.id)).byCode(lang), style: AppText.label),
                      Text(t.q != null ? fmtQ(t.q!) : '${t.n ?? 0}', style: AppText.bigNumber.copyWith(fontSize: 28, color: t.alert ? AppColors.alert : AppColors.ink)),
                    ]),
                  ),
              ]),
              if (s.items.isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(const Tr('Diqqət', 'Needs attention').byCode(lang), style: AppText.meta),
                const SizedBox(height: 6),
                for (final i in s.items)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: GlassCard(
                      onTap: () {
                        final go = mode.itemGo[i.kind];
                        if (go != null) context.go('/m/$go');
                      },
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(i.title, style: AppText.body),
                            Text([if (i.at.length > 10) fmtDateTime(i.at, lang) else fmtDay(i.at, lang), if (i.sub.isNotEmpty) i.sub].join(' · '), style: AppText.meta.copyWith(fontSize: 13)),
                          ]),
                        ),
                        if (i.late) Text(const Tr('Gecikib', 'Late').byCode(lang), style: AppText.meta.copyWith(color: AppColors.alert)),
                      ]),
                    ),
                  ),
              ],
            ]),
          ),
          const SizedBox(height: 18),
          Text(const Tr('Bölmələr', 'Sections').byCode(lang), style: AppText.meta),
          const SizedBox(height: 6),
          for (final t in mode.tabs)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: GlassCard(
                radius: AppSpacing.radiusCard, padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 18),
                onTap: () => context.go('/m/${t.spec}'),
                child: Row(children: [Icon(t.icon, color: AppColors.accent), const SizedBox(width: 14), Expanded(child: Text(t.label.byCode(lang), style: AppText.body.copyWith(fontSize: 19))), const Icon(Icons.chevron_right_rounded, color: AppColors.mute)]),
              ),
            ),
        ],
      ),
    );
  }
}

Future<void> _switch(BuildContext context, WidgetRef ref, String id) async {
  final lang = Localizations.localeOf(context).languageCode;
  final messenger = ScaffoldMessenger.of(context);
  final router = GoRouter.of(context);
  try {
    await ref.read(modeProvider.notifier).select(id);
    ref.invalidate(modeSummaryProvider);
    final def = modeDef(id);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(id == 'normal'
            ? const Tr('Adi rejimə qayıtdınız. Rejimdəki məlumatlar saxlanıldı.', 'Back in standard mode. Your mode data is kept.').byCode(lang)
            : lang == 'en'
                ? '${def.title.en} mode is on. Your standard data is kept.'
                : '${def.title.az} rejimi açıldı. Adi rejimdəki məlumatlar saxlanılır.'),
      ));
    router.go('/today');
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(errorMessage(e, lang))));
  }
}

/// Picks a profession mode. Every mode keeps its own data; switching never deletes anything.
class ModesScreen extends ConsumerWidget {
  const ModesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final current = ref.watch(modeProvider);
    final lang = Localizations.localeOf(context).languageCode;
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 8, AppSpacing.screenGutter, AppSpacing.navClearance),
      children: [
        Align(alignment: Alignment.centerLeft, child: IconButton(onPressed: () => context.go('/today'), icon: const Icon(Icons.arrow_back_rounded, color: AppColors.ink))),
        Text(const Tr('Rejimlər', 'Modes').byCode(lang), style: AppText.title.copyWith(fontSize: 32)),
        const SizedBox(height: 4),
        Text(const Tr('Rejim seçəndə yalnız peşənizə aid bölmələr qalır. Digər rejimin məlumatları silinmir, qayıdanda olduğu kimi gözləyir.', 'A mode shows only the sections for your profession. Other modes\' data is never deleted; it waits for you as it was.').byCode(lang), style: AppText.meta.copyWith(fontSize: 15)),
        const SizedBox(height: 14),
        for (final m in modeDefs)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: GlassCard(
              radius: AppSpacing.radiusCard, padding: const EdgeInsets.all(20),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(m.title.byCode(lang), style: AppText.heading.copyWith(fontSize: 22)),
                const SizedBox(height: 4),
                Text('${m.who.byCode(lang)}. ${m.lead.byCode(lang)}', style: AppText.meta.copyWith(fontSize: 15)),
                const SizedBox(height: 12),
                if (m.id == current)
                  Text(const Tr('Aktiv', 'Active').byCode(lang), style: AppText.action)
                else
                  SizedBox(
                    width: 220,
                    child: m.id == 'normal'
                        ? OutlinedButton(onPressed: () => _switch(context, ref, m.id), child: Text(const Tr('Adi rejimə qayıt', 'Back to standard mode').byCode(lang), style: AppText.action))
                        : PillButton(label: const Tr('Bu rejimə keç', 'Switch to this mode').byCode(lang), onPressed: () => _switch(context, ref, m.id)),
                  ),
              ]),
            ),
          ),
      ],
    );
  }
}
