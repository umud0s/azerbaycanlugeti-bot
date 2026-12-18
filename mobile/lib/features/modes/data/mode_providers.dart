import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/session.dart';
import '../../engine/spec.dart';
import 'mode_specs.dart';

/// The active profession mode ('normal' when none). Only the screens shown change; nothing is deleted on a switch.
class ModeController extends Notifier<String> {
  @override
  String build() {
    final session = ref.watch(sessionProvider);
    if (session.status == SessionStatus.signedIn) Future.microtask(load);
    return 'normal';
  }

  Future<void> load() async {
    try {
      final r = await ref.read(apiProvider).get('/api/mode') as Map<String, dynamic>;
      state = r['mode'] as String;
    } catch (_) {/* stay in the current mode; the next screen load shows the error */}
  }

  Future<void> select(String id) async {
    final r = await ref.read(apiProvider).put('/api/mode', {'mode': id}) as Map<String, dynamic>;
    state = r['mode'] as String;
  }
}

final modeProvider = NotifierProvider<ModeController, String>(ModeController.new);

/// A list screen's data: the main list plus the lists its pickers need.
final listDataProvider = FutureProvider.autoDispose.family<ListData, String>((ref, specId) async {
  final spec = modeSpecs[specId]!;
  final api = ref.watch(apiProvider);
  final main = api.get(spec.path);
  final refs = {for (final e in spec.refPaths.entries) e.key: api.get(e.value)};
  List<Json> asList(dynamic x) => [for (final i in (x as List)) i as Json];
  return ListData(asList(await main), {for (final e in refs.entries) e.key: asList(await e.value)});
});

class ModeSummary {
  const ModeSummary(this.tiles, this.items);
  final List<({String id, int? q, int? n, bool alert})> tiles;
  final List<({String kind, String title, String sub, String at, bool late})> items;
}

final modeSummaryProvider = FutureProvider.autoDispose<ModeSummary>((ref) async {
  final r = await ref.watch(apiProvider).get('/api/mode/summary') as Map<String, dynamic>;
  return ModeSummary(
    [for (final t in r['tiles'] as List) (id: t['id'] as String, q: (t['q'] as num?)?.toInt(), n: (t['n'] as num?)?.toInt(), alert: t['alert'] == true)],
    [for (final i in r['items'] as List) (kind: i['kind'] as String, title: i['title'] as String, sub: (i['sub'] ?? '') as String, at: i['at'] as String, late: i['late'] == true)],
  );
});
