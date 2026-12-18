import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/errors.dart';
import '../../../core/auth/session.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/format.dart';
import '../../../core/util/tr.dart';
import '../../../core/widgets/glass_card.dart';
import '../../modes/data/mode_providers.dart';
import '../../modes/data/mode_specs.dart';
import '../spec.dart';
import 'form_sheet.dart';

/// One list screen, built entirely from a [ListSpec]: summary tiles, filter chips, rows with swipe actions and an add/edit form.
class ListScreen extends ConsumerStatefulWidget {
  const ListScreen({super.key, required this.specId, this.openAdd = false});
  final String specId;
  final bool openAdd;

  @override
  ConsumerState<ListScreen> createState() => _ListScreenState();
}

class _ListScreenState extends ConsumerState<ListScreen> {
  late String _chip;
  bool _addHandled = false;

  ListSpec get spec => modeSpecs[widget.specId]!;

  @override
  void initState() {
    super.initState();
    _chip = spec.defaultChip;
  }

  Ctx _ctx() => Ctx(Localizations.localeOf(context).languageCode, bakuToday());

  void _toast(String m) => ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(m)));

  Future<void> _run(Future<void> Function() job) async {
    try {
      await job();
      ref.invalidate(listDataProvider(widget.specId));
      ref.invalidate(modeSummaryProvider);
    } catch (e) {
      if (mounted) _toast(errorMessage(e, _ctx().lang));
    }
  }

  Future<void> _openForm(ListData d, {Json? item}) async {
    final saved = await showRecordForm(context, api: ref.read(apiProvider), spec: spec, data: d, ctx: _ctx(), item: item);
    if (saved) {
      ref.invalidate(listDataProvider(widget.specId));
      ref.invalidate(modeSummaryProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _ctx();
    final async = ref.watch(listDataProvider(widget.specId));
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.accent)),
      error: (e, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(errorMessage(e, c.lang), textAlign: TextAlign.center, style: AppText.body),
            const SizedBox(height: 12),
            TextButton(onPressed: () => ref.invalidate(listDataProvider(widget.specId)), child: Text(c.t(const Tr('Yenidən yoxla', 'Try again')), style: AppText.action)),
          ]),
        ),
      ),
      data: (d) {
        if (widget.openAdd && !_addHandled && spec.form != null) {
          _addHandled = true;
          WidgetsBinding.instance.addPostFrameCallback((_) => _openForm(d));
        }
        final rows = spec.rows(d, _chip, c);
        final tiles = spec.tiles(d, c);
        return RefreshIndicator(
          color: AppColors.accent,
          backgroundColor: const Color(0xFF16264A),
          onRefresh: () async {
            ref.invalidate(listDataProvider(widget.specId));
            await ref.read(listDataProvider(widget.specId).future);
          },
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(AppSpacing.screenGutter, 12, AppSpacing.screenGutter, AppSpacing.navClearance + 56),
            children: [
              Row(children: [
                Expanded(child: Text(c.t(spec.title), style: AppText.title.copyWith(fontSize: 30))),
                if (spec.form != null)
                  IconButton.filled(
                    tooltip: c.t(spec.addLabel ?? const Tr('Əlavə et', 'Add')),
                    style: IconButton.styleFrom(backgroundColor: AppColors.accent, foregroundColor: AppColors.accentInk),
                    onPressed: () => _openForm(d),
                    icon: const Icon(Icons.add_rounded),
                  ),
              ]),
              const SizedBox(height: 12),
              if (tiles.isNotEmpty) _Tiles(tiles: tiles, ctx: c),
              if (spec.chips.isNotEmpty) ...[
                const SizedBox(height: 14),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(children: [
                    for (final ch in spec.chips)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(c.t(ch.label)), selected: ch.id == _chip, onSelected: (_) => setState(() => _chip = ch.id),
                          selectedColor: const Color(0x407FB8C0), backgroundColor: const Color(0x12FFFFFF), side: BorderSide.none, labelStyle: AppText.body.copyWith(fontSize: 15, color: ch.id == _chip ? AppColors.accentLight : AppColors.ink),
                        ),
                      ),
                  ]),
                ),
              ],
              if (spec.topActions.isNotEmpty) ...[
                const SizedBox(height: 10),
                Wrap(spacing: 8, children: [
                  for (final a in spec.topActions)
                    OutlinedButton(onPressed: () => _run(() async { await a.run(ref.read(apiProvider), c); _toast(c.t(const Tr('Hazırdır', 'Done'))); }), child: Text(c.t(a.label), style: AppText.action)),
                ]),
              ],
              const SizedBox(height: 12),
              if (rows.isEmpty)
                Padding(padding: const EdgeInsets.symmetric(vertical: 40), child: Text(c.t(const Tr('Burada hələ heç nə yoxdur. İlk qeydi əlavə edin.', 'Nothing here yet. Add the first record.')), textAlign: TextAlign.center, style: AppText.meta.copyWith(fontSize: 16)))
              else
                for (final r in rows) _RowTile(row: r, spec: spec, ctx: c, onTap: r.item == null || spec.form == null ? null : () => _openForm(d, item: r.item), run: _run),
            ],
          ),
        );
      },
    );
  }
}

class _Tiles extends StatelessWidget {
  const _Tiles({required this.tiles, required this.ctx});
  final List<TileView> tiles;
  final Ctx ctx;

  @override
  Widget build(BuildContext context) {
    return Wrap(spacing: 10, runSpacing: 10, children: [
      for (final t in tiles)
        SizedBox(
          width: (MediaQuery.sizeOf(context).width - AppSpacing.screenGutter * 2 - 20) / 3,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ctx.t(t.label), style: AppText.label, maxLines: 2, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 2),
            Text(t.value, style: AppText.body.copyWith(fontSize: 19, fontWeight: FontWeight.w700, color: t.alert ? AppColors.alert : AppColors.ink)),
          ]),
        ),
    ]);
  }
}

class _RowTile extends StatelessWidget {
  const _RowTile({required this.row, required this.spec, required this.ctx, required this.onTap, required this.run});
  final RowView row;
  final ListSpec spec;
  final Ctx ctx;
  final VoidCallback? onTap;
  final Future<void> Function(Future<void> Function()) run;

  Color _tone() => switch (row.tone) { Tone.done => AppColors.accent, Tone.wait => AppColors.warm, Tone.late => AppColors.alert, Tone.none => AppColors.mute };

  @override
  Widget build(BuildContext context) {
    if (row.head) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(4, 16, 4, 4),
        child: Row(children: [Expanded(child: Text(row.title, style: AppText.meta.copyWith(fontWeight: FontWeight.w700, color: AppColors.accentLight))), Text(row.meta, style: AppText.meta)]),
      );
    }
    final card = GlassCard(
      onTap: onTap,
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(row.title, style: AppText.body),
            if (row.meta.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 1), child: Text(row.meta, style: AppText.meta.copyWith(fontSize: 13))),
          ]),
        ),
        if (row.amount != null) Padding(padding: const EdgeInsets.only(left: 8), child: Text(row.amount!, style: AppText.body.copyWith(fontWeight: FontWeight.w700))),
        if (row.pill != null)
          Container(
            margin: const EdgeInsets.only(left: 8), padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: _tone().withValues(alpha: 0.16), borderRadius: BorderRadius.circular(12)),
            child: Text(row.pill!, style: AppText.meta.copyWith(fontSize: 12.5, color: _tone())),
          ),
      ]),
    );
    final item = row.item;
    final right = item != null && spec.swipeRight != null && spec.swipeRight!.show(item) ? spec.swipeRight : null;
    final left = item != null && spec.swipeLeft != null && spec.swipeLeft!.show(item) ? spec.swipeLeft : null;
    final tile = Padding(padding: const EdgeInsets.only(bottom: 10), child: card);
    if (right == null && left == null) return tile;
    final api = ProviderScope.containerOf(context).read(apiProvider);
    Widget bg(SwipeDef? d, Alignment a) => Container(
          alignment: a, padding: const EdgeInsets.symmetric(horizontal: 20), margin: const EdgeInsets.only(bottom: 10),
          decoration: BoxDecoration(color: AppColors.accent.withValues(alpha: 0.22), borderRadius: BorderRadius.circular(AppSpacing.radiusRow)),
          child: Text(d == null ? '' : ctx.t(d.label), style: AppText.action),
        );
    return Dismissible(
      key: ValueKey('${spec.id}-${item!['id']}-${row.title}'),
      direction: right != null && left != null ? DismissDirection.horizontal : right != null ? DismissDirection.startToEnd : DismissDirection.endToStart,
      background: bg(right, Alignment.centerLeft),
      secondaryBackground: bg(left, Alignment.centerRight),
      confirmDismiss: (dir) async {
        final d = dir == DismissDirection.startToEnd ? right : left;
        if (d != null) await run(() => d.run(api, item));
        return false;
      },
      child: tile,
    );
  }
}
