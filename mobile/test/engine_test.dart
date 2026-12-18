import 'package:flutter_test/flutter_test.dart';

import 'package:beynim/core/util/format.dart';
import 'package:beynim/features/engine/spec.dart';
import 'package:beynim/features/modes/data/mode_defs.dart';
import 'package:beynim/features/modes/data/mode_specs.dart';
import 'package:beynim/core/router/app_router.dart';
import 'package:beynim/core/auth/session.dart';

void main() {
  test('money: parse and format like the server (qəpik)', () {
    expect(parseQ('12,5'), 1250);
    expect(parseQ('85'), 8500);
    expect(parseQ('0.05'), 5);
    expect(parseQ('abc'), isNull);
    expect(fmtQ(1250), '12,50 ₼');
    expect(fmtQ(1234500), '12 345 ₼');
  });

  test('Baku time: UTC+4 both ways', () {
    expect(isoToBakuLocal('2026-12-14T08:00:00.000Z'), '2026-12-14T12:00');
    expect(bakuLocalToIso('2026-12-14T12:00'), '2026-12-14T08:00:00.000Z');
    expect(bakuLocalToIso('2026-12-14T01:30'), '2026-12-13T21:30:00.000Z');
    expect(bakuToday(DateTime.utc(2026, 12, 13, 21, 0)), '2026-12-14');
  });

  test('form values become the JSON the server expects', () {
    final fields = modeSpecs['randevular']!.form!.fields;
    final body = convertValues(fields, {'at': '2026-12-14T12:00', 'price_q': '20', 'status': 'scheduled', 'paid': '0', 'client_id': '', 'note': ' '}, update: false);
    expect(body, {'at': '2026-12-14T08:00:00.000Z', 'price_q': 2000, 'status': 'scheduled', 'paid': 0});
    final edit = convertValues(fields, {'at': '2026-12-14T12:00', 'client_id': ''}, update: true);
    expect(edit['client_id'], isNull);
    expect(edit.containsKey('client_id'), isTrue);
    expect(() => convertValues(fields, {}, update: false), throwsA(isA<FormError>()));
    final job = modeSpecs['cekilisler']!.form!.fields;
    expect(convertValues(job, {'title': 'Toy', 'paid_q': '0'}, update: false)['paid_q'], 0);
  });

  test('the server record shows up in the edit form', () {
    final fields = modeSpecs['cekilisler']!.form!.fields;
    final inputs = itemToInputs(fields, {'title': 'Toy', 'price_q': 150050, 'shoot_at': '2026-12-15T10:00:00.000Z', 'paid_q': 0, 'client_id': null});
    expect(inputs['price_q'], '1500.50');
    expect(inputs['shoot_at'], '2026-12-15T14:00');
    expect(inputs['paid_q'], '0');
    expect(inputs.containsKey('client_id'), isFalse);
  });

  test('every mode tab and quick action has a spec; ids are unique', () {
    for (final m in modeDefs) {
      for (final t in m.tabs) {
        expect(modeSpecs.containsKey(t.spec), isTrue, reason: '${m.id}/${t.spec}');
      }
      for (final q in m.quick) {
        expect(modeSpecs[q.spec]?.form, isNotNull, reason: '${m.id} quick ${q.spec}');
      }
      for (final go in m.itemGo.values) {
        expect(m.tabs.any((t) => t.spec == go), isTrue, reason: '${m.id} itemGo $go');
      }
    }
    expect(modeDefs.map((m) => m.id).toSet().length, modeDefs.length);
  });

  test('specs build rows from sample server data (both languages)', () {
    const ctx = Ctx('az', '2026-12-14');
    final deadlines = ListData([
      {'id': 1, 'title': 'ƏDV', 'due_on': '2026-12-12', 'status': 'open', 'repeat': 'monthly', 'remind_days': 3, 'client_name': 'Araz MMC', 'days_left': -2, 'note': null},
      {'id': 2, 'title': 'Hesabat', 'due_on': '2026-12-20', 'status': 'done', 'repeat': 'none', 'remind_days': 3, 'client_name': null, 'days_left': 6, 'note': null},
    ]);
    final s = modeSpecs['muddetler']!;
    final open = s.rows(deadlines, 'open', ctx);
    expect(open, hasLength(1));
    expect(open.first.tone, Tone.late);
    expect(open.first.pill, '2 gün keçib');
    expect(s.tiles(deadlines, ctx).first.value, '1');
    const en = Ctx('en', '2026-12-14');
    expect(s.rows(deadlines, 'open', en).first.pill, '2 d overdue');
    final posts = ListData([
      {'id': 1, 'brand_name': 'Kafe A', 'title': 'Menyu', 'publish_on': '2026-12-15', 'format': 'reels', 'platform': 'Instagram', 'status': 'draft'},
      {'id': 2, 'brand_name': 'Salon B', 'title': 'Aksiya', 'publish_on': null, 'format': 'post', 'platform': null, 'status': 'idea'},
    ]);
    final plan = modeSpecs['kontent']!.rows(posts, 'plan', ctx);
    expect(plan.map((r) => r.head), [true, false]);
    expect(plan.first.title, 'Kafe A');
  });

  test('route guard: sign-in and modes decide where you may be', () {
    expect(routeGuard(status: SessionStatus.loading, mode: 'normal', path: '/today'), '/splash');
    expect(routeGuard(status: SessionStatus.signedOut, mode: 'normal', path: '/today'), '/login');
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'normal', path: '/login'), '/today');
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'normal', path: '/work'), isNull);
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'normal', path: '/m/qazanc'), '/today');
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'taxi', path: '/work'), '/today');
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'taxi', path: '/m/qazanc'), isNull);
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'taxi', path: '/m/randevular'), '/today');
    expect(routeGuard(status: SessionStatus.signedIn, mode: 'taxi', path: '/modes'), isNull);
  });
}
