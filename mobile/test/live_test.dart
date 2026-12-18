// Runs the real app code (API client, specs, form conversion) against a local server.
// Start it with: cd personal-agent && PORT=4599 npx tsx scripts/dev-mobile-server.ts
// Run with:      flutter test test/live_test.dart --dart-define=LIVE_API=http://127.0.0.1:4599
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:beynim/core/api/api_client.dart';
import 'package:beynim/features/engine/spec.dart';
import 'package:beynim/features/modes/data/mode_specs.dart';

const live = String.fromEnvironment('LIVE_API');

void main() {
  setUpAll(() => HttpOverrides.global = null);

  test('sign up, switch mode, write and read records through the real server', () async {
    final store = MemoryTokenStore();
    final api = ApiClient(store: store, dio: Dio(BaseOptions(baseUrl: live, validateStatus: (_) => true)));
    final email = 'live${DateTime.now().millisecondsSinceEpoch}@example.com';

    final r = await api.open('/api/mobile/register', {'name': 'Leyla', 'email': email, 'password': 'sakit-dəniz-2024', 'device': {'name': 'test', 'platform': 'android'}});
    await store.write(Tokens(access: r['accessToken'] as String, accessExpiresAt: (r['accessExpiresAt'] as num).toInt(), refresh: r['refreshToken'] as String));

    // wrong password is a clear error code
    await expectLater(api.open('/api/mobile/login', {'email': email, 'password': 'yanlis-parol-123', 'device': {}}), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'BAD_PASSWORD')));

    expect((await api.get('/api/mode') as Map)['mode'], 'normal');
    await api.put('/api/mode', {'mode': 'barber'});
    expect((await api.get('/api/mode') as Map)['mode'], 'barber');

    // create a service and an appointment exactly as the form would
    final svcFields = modeSpecs['xidmetler']!.form!.fields;
    await api.post('/api/bar/services', convertValues(svcFields, {'title': 'Saç', 'price_q': '20', 'duration_min': '45'}, update: false));
    final services = await api.get('/api/bar/services') as List;
    final apptFields = modeSpecs['randevular']!.form!.fields;
    final vals = {'service_id': '${(services.first as Map)['id']}', 'at': '2026-12-14T12:00', 'status': 'scheduled', 'paid': '0'};
    await api.post('/api/bar/appointments', convertValues(apptFields, vals, update: false));
    // the same slot again is rejected with a mappable code
    await expectLater(api.post('/api/bar/appointments', convertValues(apptFields, vals, update: false)), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'TIME_TAKEN')));

    // the list screen's data builds rows
    final spec = modeSpecs['randevular']!;
    final items = [for (final i in await api.get(spec.path) as List) i as Json];
    final ctx = const Ctx('az', '2026-12-14');
    final rows = spec.rows(ListData(items), 'today', ctx);
    expect(rows, hasLength(1));
    expect(rows.first.amount, '20 ₼');
    expect(rows.first.title, contains('12:00'));

    // swipe action: done + paid
    await spec.swipeRight!.run(api, items.first);
    final summary = await api.get('/api/mode/summary') as Map;
    expect(summary['mode'], 'barber');

    // back to normal: data stays
    await api.put('/api/mode', {'mode': 'normal'});
    expect(((await api.get('/api/bar/appointments')) as List), hasLength(1));

    // refresh token rotation works and the old access token keeps being replaced
    final before = (await store.read())!;
    await store.write(Tokens(access: before.access, accessExpiresAt: 0, refresh: before.refresh));
    expect((await api.get('/api/mode') as Map)['mode'], 'normal');
    expect((await store.read())!.refresh, isNot(before.refresh));
  }, skip: live.isEmpty ? 'set --dart-define=LIVE_API' : false);
}
