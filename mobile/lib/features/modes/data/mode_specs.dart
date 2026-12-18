import '../../../core/util/format.dart';
import '../../../core/util/tr.dart';
import '../../engine/spec.dart';

int _sum(Iterable<num?> xs) => xs.fold<int>(0, (a, b) => a + (b ?? 0).toInt());
String _left(Ctx c, int n) => n < 0
    ? (c.lang == 'en' ? '${-n} d overdue' : '${-n} gün keçib')
    : n == 0
        ? (c.lang == 'en' ? 'today' : 'bu gün')
        : n == 1
            ? (c.lang == 'en' ? 'tomorrow' : 'sabah')
            : (c.lang == 'en' ? '$n d' : '$n gün');
List<String> _parts(Iterable<Object?> xs) => [for (final x in xs) if (x != null && x.toString().isNotEmpty) x.toString()];
String _join(Iterable<Object?> xs) => _parts(xs).join(' · ');
List<(String, Tr)> _opts(Map<String, Tr> m) => [for (final e in m.entries) (e.key, e.value)];
Map<String, String> Function(Ctx) _init(String key, String Function(Ctx) v) => (c) => {key: v(c)};
const _paid = [('0', Tr('Ödənilməyib', 'Unpaid')), ('1', Tr('Ödənilib', 'Paid'))];
const _active = [('1', Tr('Aktiv', 'Active')), ('0', Tr('Passiv', 'Inactive'))];

const _costKind = {
  'fuel': Tr('Yanacaq', 'Fuel'), 'wash': Tr('Yuma', 'Car wash'), 'repair': Tr('Təmir', 'Repair'),
  'fine': Tr('Cərimə', 'Fine'), 'commission': Tr('Komissiya', 'Commission'), 'other': Tr('Digər', 'Other'),
};
const _repeat = {'none': Tr('Təkrarlanmır', 'No repeat'), 'monthly': Tr('Hər ay', 'Monthly'), 'quarterly': Tr('Hər rüb', 'Quarterly'), 'yearly': Tr('Hər il', 'Yearly')};
const _visit = {'scheduled': Tr('Gözlənilir', 'Scheduled'), 'done': Tr('Keçirilib', 'Done'), 'cancelled': Tr('Ləğv edilib', 'Cancelled'), 'no_show': Tr('Gəlmədi', 'No-show')};
const _appt = {'scheduled': Tr('Gözlənilir', 'Scheduled'), 'done': Tr('Bitib', 'Done'), 'cancelled': Tr('Ləğv edilib', 'Cancelled'), 'no_show': Tr('Gəlmədi', 'No-show')};
const _format = {'post': Tr('Post', 'Post'), 'reels': Tr('Reels', 'Reels'), 'story': Tr('Story', 'Story'), 'carousel': Tr('Karusel', 'Carousel'), 'video': Tr('Video', 'Video'), 'other': Tr('Digər', 'Other')};
const _postSt = {'idea': Tr('İdeya', 'Idea'), 'draft': Tr('Qaralama', 'Draft'), 'approved': Tr('Təsdiqlənib', 'Approved'), 'published': Tr('Paylaşılıb', 'Published')};
const _postNext = {'idea': 'draft', 'draft': 'approved', 'approved': 'published'};
const _jobKind = {'photo': Tr('Foto', 'Photo'), 'video': Tr('Video', 'Video'), 'both': Tr('Foto və video', 'Photo and video')};
const _jobSt = {'booked': Tr('Planlanıb', 'Booked'), 'shot': Tr('Çəkilib', 'Shot'), 'editing': Tr('Montaj/redaktə', 'Editing'), 'delivered': Tr('Təhvil verilib', 'Delivered'), 'cancelled': Tr('Ləğv edilib', 'Cancelled')};
const _jobNext = {'booked': 'shot', 'shot': 'editing', 'editing': 'delivered'};

Tone _toneOfDays(int n, int remind) => n < 0 ? Tone.late : n <= remind ? Tone.wait : Tone.none;

final _taxiEarnings = ListSpec(
  id: 'qazanc', title: const Tr('Qazanc', 'Earnings'), addLabel: const Tr('Qazanc yaz', 'Add earnings'), path: '/api/taxi/earnings',
  tiles: (d, c) => [
    TileView(const Tr('Bu gün', 'Today'), fmtQ(_sum(d.items.where((e) => e['day'] == c.today).map((e) => e['amount_q'] as int)))),
    TileView(const Tr('Bu ay', 'This month'), fmtQ(_sum(d.items.where((e) => (e['day'] as String).startsWith(c.month())).map((e) => e['amount_q'] as int)))),
    TileView(const Tr('Gəzinti (bu gün)', 'Trips today'), _sum(d.items.where((e) => e['day'] == c.today).map((e) => e['trips'] as int)).toString()),
  ],
  rows: (d, _, c) => [
    for (final e in d.items)
      RowView(item: e, title: (e['platform'] as String?)?.isNotEmpty == true ? e['platform'] as String : c.t(const Tr('Qazanc', 'Earnings')), amount: fmtQ(e['amount_q'] as int),
          meta: _join([c.day(e['day'] as String), (e['trips'] as int) > 0 ? '${e['trips']} ${c.t(const Tr('gəzinti', 'trips'))}' : null, e['km'] != null ? '${e['km']} km' : null, e['note']])),
  ],
  form: FormSpec('/api/taxi/earnings', const Tr('Qazanc yaz', 'Add earnings'), const Tr('Qazancı düzəlt', 'Edit earnings'), const [
    FieldDef('day', Tr('Gün', 'Day'), FieldKind.date, required: true),
    FieldDef('amount_q', Tr('Məbləğ, ₼', 'Amount, ₼'), FieldKind.money, required: true),
    FieldDef('platform', Tr('Platforma', 'Platform'), FieldKind.text, hint: Tr('Bolt, Yandex, nağd', 'Bolt, Yandex, cash')),
    FieldDef('trips', Tr('Gəzinti sayı', 'Trips'), FieldKind.integer),
    FieldDef('km', Tr('Yürüş, km', 'Distance, km'), FieldKind.integer),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: _init('day', (c) => c.today)),
);

final _taxiCosts = ListSpec(
  id: 'taxixerc', title: const Tr('Xərclər', 'Costs'), addLabel: const Tr('Xərc yaz', 'Add cost'), path: '/api/taxi/costs',
  tiles: (d, c) => [
    TileView(const Tr('Bu gün', 'Today'), fmtQ(_sum(d.items.where((e) => e['day'] == c.today).map((e) => e['amount_q'] as int)))),
    TileView(const Tr('Bu ay', 'This month'), fmtQ(_sum(d.items.where((e) => (e['day'] as String).startsWith(c.month())).map((e) => e['amount_q'] as int)))),
  ],
  rows: (d, _, c) => [for (final e in d.items) RowView(item: e, title: c.t(_costKind[e['kind']] ?? _costKind['other']!), meta: _join([c.day(e['day'] as String), e['note']]), amount: fmtQ(e['amount_q'] as int))],
  form: FormSpec('/api/taxi/costs', const Tr('Xərc yaz', 'Add cost'), const Tr('Xərci düzəlt', 'Edit cost'), [
    const FieldDef('day', Tr('Gün', 'Day'), FieldKind.date, required: true),
    FieldDef('kind', const Tr('Növ', 'Type'), FieldKind.select, options: _opts(_costKind)),
    const FieldDef('amount_q', Tr('Məbləğ, ₼', 'Amount, ₼'), FieldKind.money, required: true),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: _init('day', (c) => c.today)),
);

final _taxiService = ListSpec(
  id: 'mashin', title: const Tr('Maşın', 'Car'), addLabel: const Tr('Yeni xidmət vaxtı', 'New service date'), path: '/api/taxi/services',
  tiles: (d, c) {
    final soon = d.items.where((s) => (s['days_left'] as int) <= (s['remind_days'] as int)).length;
    return [TileView(const Tr('Qeyd olunub', 'Saved'), '${d.items.length}'), TileView(const Tr('Yaxınlaşan', 'Coming up'), '$soon', alert: soon > 0)];
  },
  rows: (d, _, c) => [
    for (final s in d.items)
      RowView(item: s, title: s['title'] as String, meta: _join([c.day(s['due_on'] as String), s['note']]), pill: _left(c, s['days_left'] as int), tone: _toneOfDays(s['days_left'] as int, s['remind_days'] as int)),
  ],
  form: const FormSpec('/api/taxi/services', Tr('Yeni xidmət vaxtı', 'New service date'), Tr('Xidməti düzəlt', 'Edit service'), [
    FieldDef('title', Tr('Nə', 'What'), FieldKind.text, required: true, hint: Tr('Yağ dəyişimi, texniki baxış, sığorta', 'Oil change, inspection, insurance')),
    FieldDef('due_on', Tr('Tarix', 'Date'), FieldKind.date, required: true),
    FieldDef('remind_days', Tr('Neçə gün əvvəl xatırladım', 'Remind me days before'), FieldKind.integer),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

final _accClients = ListSpec(
  id: 'musteriler', title: const Tr('Müştərilər', 'Clients'), addLabel: const Tr('Yeni müştəri', 'New client'), path: '/api/acc/clients',
  tiles: (d, c) {
    final act = d.items.where((x) => x['active'] == 1);
    final debt = _sum(d.items.map((x) => x['unpaid_q'] as int));
    return [
      TileView(const Tr('Aktiv', 'Active'), '${act.length}'),
      TileView(const Tr('Aylıq haqq', 'Monthly fees'), fmtQ(_sum(act.map((x) => x['monthly_fee_q'] as int?)))),
      TileView(const Tr('Borc', 'Owed'), fmtQ(debt), alert: debt > 0),
    ];
  },
  rows: (d, _, c) => [
    for (final x in d.items)
      RowView(
        item: x, title: x['name'] as String,
        meta: _join([x['tax_id'] != null ? '${c.t(const Tr('VÖEN', 'Tax ID'))} ${x['tax_id']}' : null, x['phone'], x['monthly_fee_q'] != null ? '${fmtQ(x['monthly_fee_q'] as int)} / ${c.t(const Tr('ay', 'mo'))}' : null, (x['open_deadlines'] as int) > 0 ? '${x['open_deadlines']} ${c.t(const Tr('açıq müddət', 'open deadlines'))}' : null]),
        pill: x['active'] != 1 ? c.t(const Tr('Passiv', 'Inactive')) : (x['unpaid_q'] as int) > 0 ? '${fmtQ(x['unpaid_q'] as int)} ${c.t(const Tr('borc', 'owed'))}' : null,
        tone: x['active'] == 1 && (x['unpaid_q'] as int) > 0 ? Tone.late : Tone.none,
      ),
  ],
  form: const FormSpec('/api/acc/clients', Tr('Yeni müştəri', 'New client'), Tr('Müştərini düzəlt', 'Edit client'), [
    FieldDef('name', Tr('Ad', 'Name'), FieldKind.text, required: true),
    FieldDef('tax_id', Tr('VÖEN', 'Tax ID'), FieldKind.text),
    FieldDef('phone', Tr('Telefon', 'Phone'), FieldKind.text),
    FieldDef('monthly_fee_q', Tr('Aylıq xidmət haqqı, ₼', 'Monthly fee, ₼'), FieldKind.money),
    FieldDef('active', Tr('Vəziyyət', 'Status'), FieldKind.ref, options: _active),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

final _accDeadlines = ListSpec(
  id: 'muddetler', title: const Tr('Müddətlər', 'Deadlines'), addLabel: const Tr('Yeni müddət', 'New deadline'), path: '/api/acc/deadlines', refPaths: const {'clients': '/api/acc/clients'},
  chips: const [ChipDef('open', Tr('Açıq', 'Open')), ChipDef('done', Tr('Bitib', 'Done'))],
  tiles: (d, c) {
    final open = d.items.where((x) => x['status'] == 'open').toList();
    final late = open.where((x) => (x['days_left'] as int) < 0).length;
    return [
      TileView(const Tr('Açıq', 'Open'), '${open.length}'),
      TileView(const Tr('Gecikmiş', 'Overdue'), '$late', alert: late > 0),
      TileView(const Tr('7 gün ərzində', 'Next 7 days'), '${open.where((x) => (x['days_left'] as int) >= 0 && (x['days_left'] as int) <= 7).length}'),
    ];
  },
  rows: (d, chip, c) => [
    for (final x in d.items.where((x) => x['status'] == chip))
      RowView(
        item: x, title: x['title'] as String,
        meta: _join([x['client_name'], c.day(x['due_on'] as String), x['repeat'] != 'none' ? c.t(_repeat[x['repeat']] ?? _repeat['none']!) : null, x['note']]),
        pill: x['status'] == 'done' ? c.t(const Tr('Bitib', 'Done')) : _left(c, x['days_left'] as int),
        tone: x['status'] == 'done' ? Tone.done : _toneOfDays(x['days_left'] as int, x['remind_days'] as int),
      ),
  ],
  swipeRight: SwipeDef(const Tr('Bitdi', 'Done'), (i) => i['status'] == 'open', (api, i) => api.patch('/api/acc/deadlines/${i['id']}', {'status': 'done'})),
  form: FormSpec('/api/acc/deadlines', const Tr('Yeni müddət', 'New deadline'), const Tr('Müddəti düzəlt', 'Edit deadline'), [
    const FieldDef('title', Tr('Nə', 'What'), FieldKind.text, required: true, hint: Tr('ƏDV bəyannaməsi, əmək haqqı hesabatı', 'VAT return, payroll report')),
    const FieldDef('client_id', Tr('Müştəri', 'Client'), FieldKind.ref, refs: 'clients', blank: true),
    const FieldDef('due_on', Tr('Son gün', 'Due date'), FieldKind.date, required: true),
    FieldDef('repeat', const Tr('Təkrar', 'Repeat'), FieldKind.select, options: _opts(_repeat)),
    const FieldDef('remind_days', Tr('Neçə gün əvvəl xatırladım', 'Remind me days before'), FieldKind.integer),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

final _accFees = ListSpec(
  id: 'haqlar', title: const Tr('Haqlar', 'Fees'), addLabel: const Tr('Haqq yaz', 'Add fee'), path: '/api/acc/fees', refPaths: const {'clients': '/api/acc/clients'},
  chips: const [ChipDef('unpaid', Tr('Ödənilməyib', 'Unpaid')), ChipDef('paid', Tr('Ödənilib', 'Paid'))],
  tiles: (d, c) {
    final owed = _sum(d.items.where((f) => f['paid_on'] == null).map((f) => f['amount_q'] as int));
    return [
      TileView(const Tr('Ödənilməyib', 'Unpaid'), fmtQ(owed), alert: owed > 0),
      TileView(const Tr('Bu ay yığılıb', 'Collected this month'), fmtQ(_sum(d.items.where((f) => f['paid_on'] != null && (f['paid_on'] as String).startsWith(c.month())).map((f) => f['amount_q'] as int)))),
    ];
  },
  rows: (d, chip, c) => [
    for (final f in d.items.where((f) => (chip == 'paid') == (f['paid_on'] != null)))
      RowView(item: f, title: (f['client_name'] as String?) ?? c.t(const Tr('Müştəri', 'Client')), amount: fmtQ(f['amount_q'] as int), meta: _join([f['month'], f['paid_on'] != null ? '${c.t(const Tr('ödənib', 'paid'))} ${c.day(f['paid_on'] as String)}' : null, f['note']])),
  ],
  topActions: [ActionDef(const Tr('Bu ay hamıya yaz', 'Create this month for all'), (api, c) => api.post('/api/acc/fees/generate', {'month': c.month()}))],
  swipeRight: SwipeDef(const Tr('Ödənildi', 'Paid'), (i) => i['paid_on'] == null, (api, i) => api.post('/api/acc/fees/${i['id']}/pay')),
  form: FormSpec('/api/acc/fees', const Tr('Haqq yaz', 'Add fee'), const Tr('Haqqı düzəlt', 'Edit fee'), const [
    FieldDef('client_id', Tr('Müştəri', 'Client'), FieldKind.ref, required: true, refs: 'clients'),
    FieldDef('month', Tr('Ay (YYYY-AA)', 'Month (YYYY-MM)'), FieldKind.text, required: true),
    FieldDef('amount_q', Tr('Məbləğ, ₼', 'Amount, ₼'), FieldKind.money, required: true),
    FieldDef('paid_on', Tr('Ödəniş günü (ödənibsə)', 'Paid on (if paid)'), FieldKind.date),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: _init('month', (c) => c.month())),
);

final _docVisits = ListSpec(
  id: 'qebullar', title: const Tr('Qəbullar', 'Visits'), addLabel: const Tr('Yeni qəbul', 'New visit'), path: '/api/doc/visits', refPaths: const {'patients': '/api/doc/patients'},
  chips: const [ChipDef('today', Tr('Bu gün', 'Today')), ChipDef('next', Tr('Gələcək', 'Upcoming')), ChipDef('past', Tr('Keçmiş', 'Past'))],
  tiles: (d, c) {
    final owed = _sum(d.items.where((v) => v['status'] == 'done' && v['paid'] == 0).map((v) => v['fee_q'] as int?));
    return [
      TileView(const Tr('Bu gün', 'Today'), '${d.items.where((v) => v['day'] == c.today && v['status'] != 'cancelled').length}'),
      TileView(const Tr('Gözlənilir', 'Scheduled'), '${d.items.where((v) => v['status'] == 'scheduled').length}'),
      TileView(const Tr('Ödənilməyib', 'Unpaid'), fmtQ(owed), alert: owed > 0),
    ];
  },
  rows: (d, chip, c) {
    final pick = d.items.where((v) => chip == 'today' ? v['day'] == c.today : chip == 'next' ? (v['day'] as String).compareTo(c.today) > 0 : (v['day'] as String).compareTo(c.today) < 0).toList()
      ..sort((a, b) => chip == 'past' ? (b['at'] as String).compareTo(a['at'] as String) : (a['at'] as String).compareTo(b['at'] as String));
    return [
      for (final v in pick)
        RowView(
          item: v, title: (v['patient_name'] as String?) ?? c.t(const Tr('Pasiyent', 'Patient')),
          meta: _join([c.dt(v['at'] as String), v['reason'], v['fee_q'] != null ? '${fmtQ(v['fee_q'] as int)}${v['paid'] == 1 ? ' · ${c.t(const Tr('ödənib', 'paid'))}' : ''}' : null]),
          pill: v['status'] == 'done' ? (v['fee_q'] != null && v['paid'] == 0 ? c.t(const Tr('Ödənilməyib', 'Unpaid')) : c.t(const Tr('Keçirilib', 'Done'))) : v['status'] == 'scheduled' ? null : c.t(_visit[v['status']]!),
          tone: v['status'] == 'done' ? (v['fee_q'] != null && v['paid'] == 0 ? Tone.wait : Tone.done) : v['status'] == 'scheduled' ? Tone.none : Tone.late,
        ),
    ];
  },
  swipeRight: SwipeDef(const Tr('Keçirildi', 'Done'), (i) => i['status'] == 'scheduled', (api, i) => api.patch('/api/doc/visits/${i['id']}', {'status': 'done'})),
  swipeLeft: SwipeDef(const Tr('Ödənildi', 'Paid'), (i) => i['status'] == 'done' && i['paid'] == 0, (api, i) => api.patch('/api/doc/visits/${i['id']}', {'paid': 1})),
  form: FormSpec('/api/doc/visits', const Tr('Yeni qəbul', 'New visit'), const Tr('Qəbulu düzəlt', 'Edit visit'), [
    const FieldDef('patient_id', Tr('Pasiyent', 'Patient'), FieldKind.ref, refs: 'patients', blank: true),
    const FieldDef('at', Tr('Vaxt', 'Time'), FieldKind.datetime, required: true),
    const FieldDef('reason', Tr('Səbəb', 'Reason'), FieldKind.text),
    const FieldDef('fee_q', Tr('Qəbul haqqı, ₼', 'Fee, ₼'), FieldKind.money),
    FieldDef('status', const Tr('Vəziyyət', 'Status'), FieldKind.select, options: _opts(_visit)),
    const FieldDef('paid', Tr('Ödəniş', 'Payment'), FieldKind.ref, options: _paid),
    const FieldDef('follow_up_on', Tr('Təkrar baxış günü', 'Follow-up date'), FieldKind.date),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: _init('at', (c) => '${c.today}T09:00')),
);

final _docPatients = ListSpec(
  id: 'pasiyentler', title: const Tr('Pasiyentlər', 'Patients'), addLabel: const Tr('Yeni pasiyent', 'New patient'), path: '/api/doc/patients',
  tiles: (d, c) => [TileView(const Tr('Pasiyent', 'Patients'), '${d.items.length}')],
  rows: (d, _, c) => [
    for (final p in d.items)
      RowView(item: p, title: p['name'] as String, meta: _join([p['phone'], (p['visits'] as int) > 0 ? '${p['visits']} ${c.t(const Tr('qəbul', 'visits'))}' : null, p['last_visit'] != null ? '${c.t(const Tr('son', 'last'))}: ${c.day(p['last_visit'] as String)}' : null, p['note']])),
  ],
  form: const FormSpec('/api/doc/patients', Tr('Yeni pasiyent', 'New patient'), Tr('Pasiyenti düzəlt', 'Edit patient'), [
    FieldDef('name', Tr('Ad, soyad', 'Full name'), FieldKind.text, required: true),
    FieldDef('phone', Tr('Telefon', 'Phone'), FieldKind.text),
    FieldDef('birth_date', Tr('Doğum tarixi', 'Date of birth'), FieldKind.date),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

ListSpec _incomeSpec(String id, String path, String Function(Json) key, String Function(Json, Ctx) meta) => ListSpec(
      id: id, title: const Tr('Gəlir', 'Income'), path: path,
      tiles: (d, c) => [
        TileView(const Tr('Bu ay', 'This month'), fmtQ(d.items.where((m) => m['month'] == c.month()).map((m) => m['paid_q'] as int).fold(0, (a, b) => a + b))),
        TileView(const Tr('Ödənilməyib', 'Unpaid'), fmtQ(_sum(d.items.map((m) => (m['unpaid_q'] ?? m['owed_q']) as int)))),
      ],
      rows: (d, _, c) => [for (final m in d.items) RowView(title: key(m), meta: meta(m, c), amount: fmtQ(m['paid_q'] as int))],
    );

final _docIncome = _incomeSpec('qebulgelir', '/api/doc/income', (m) => m['month'] as String,
    (m, c) => '${m['visits']} ${c.t(const Tr('qəbul', 'visits'))}${(m['unpaid_q'] as int) > 0 ? ' · ${fmtQ(m['unpaid_q'] as int)} ${c.t(const Tr('ödənilməyib', 'unpaid'))}' : ''}');
final _phIncome = _incomeSpec('fgelir', '/api/ph/income', (m) => m['month'] as String,
    (m, c) => '${m['jobs']} ${c.t(const Tr('çəkiliş', 'shoots'))}${(m['owed_q'] as int) > 0 ? ' · ${fmtQ(m['owed_q'] as int)} ${c.t(const Tr('qalıb', 'left'))}' : ''}');

final _barAppts = ListSpec(
  id: 'randevular', title: const Tr('Randevular', 'Appointments'), addLabel: const Tr('Yeni randevu', 'New appointment'), path: '/api/bar/appointments',
  refPaths: const {'clients': '/api/bar/clients', 'services': '/api/bar/services'},
  chips: const [ChipDef('today', Tr('Bu gün', 'Today')), ChipDef('next', Tr('Gələcək', 'Upcoming')), ChipDef('past', Tr('Keçmiş', 'Past'))],
  tiles: (d, c) => [
    TileView(const Tr('Bu gün', 'Today'), '${d.items.where((a) => a['day'] == c.today && a['status'] != 'cancelled').length}'),
    TileView(const Tr('Gözlənilir', 'Scheduled'), '${d.items.where((a) => a['status'] == 'scheduled').length}'),
    TileView(const Tr('Bu gün qazanc', 'Earned today'), fmtQ(_sum(d.items.where((a) => a['day'] == c.today && a['status'] == 'done').map((a) => a['price_q'] as int?)))),
  ],
  rows: (d, chip, c) {
    final pick = d.items.where((a) => chip == 'today' ? a['day'] == c.today : chip == 'next' ? (a['day'] as String).compareTo(c.today) > 0 : (a['day'] as String).compareTo(c.today) < 0).toList()
      ..sort((a, b) => chip == 'past' ? (b['at'] as String).compareTo(a['at'] as String) : (a['at'] as String).compareTo(b['at'] as String));
    return [
      for (final a in pick)
        RowView(
          item: a, title: '${chip == 'today' ? isoToBakuLocal(a['at'] as String).substring(11) : c.dt(a['at'] as String)} · ${(a['client_name'] as String?) ?? c.t(const Tr('Müştəri', 'Client'))}',
          meta: _join([a['service_title'], '${a['duration_min']} ${c.t(const Tr('dəq', 'min'))}', a['note']]), amount: a['price_q'] != null ? fmtQ(a['price_q'] as int) : null,
          pill: a['status'] == 'scheduled' ? null : c.t(_appt[a['status']]!), tone: a['status'] == 'done' ? Tone.done : a['status'] == 'scheduled' ? Tone.none : Tone.late,
        ),
    ];
  },
  swipeRight: SwipeDef(const Tr('Bitdi, ödənildi', 'Done, paid'), (i) => i['status'] == 'scheduled', (api, i) => api.patch('/api/bar/appointments/${i['id']}', {'status': 'done', 'paid': 1})),
  swipeLeft: SwipeDef(const Tr('Gəlmədi', 'No-show'), (i) => i['status'] == 'scheduled', (api, i) => api.patch('/api/bar/appointments/${i['id']}', {'status': 'no_show'})),
  form: FormSpec('/api/bar/appointments', const Tr('Yeni randevu', 'New appointment'), const Tr('Randevunu düzəlt', 'Edit appointment'), [
    const FieldDef('client_id', Tr('Müştəri', 'Client'), FieldKind.ref, refs: 'clients', blank: true),
    const FieldDef('service_id', Tr('Xidmət (qiymət və müddət avtomatik)', 'Service (price and length fill in)'), FieldKind.ref, refs: 'services', refLabel: 'title', blank: true),
    const FieldDef('at', Tr('Vaxt', 'Time'), FieldKind.datetime, required: true),
    const FieldDef('duration_min', Tr('Müddət, dəq', 'Length, min'), FieldKind.integer),
    const FieldDef('price_q', Tr('Qiymət, ₼', 'Price, ₼'), FieldKind.money),
    FieldDef('status', const Tr('Vəziyyət', 'Status'), FieldKind.select, options: _opts(_appt)),
    const FieldDef('paid', Tr('Ödəniş', 'Payment'), FieldKind.ref, options: _paid),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: _init('at', (c) => '${c.today}T10:00')),
);

final _barClients = ListSpec(
  id: 'bmusteriler', title: const Tr('Müştərilər', 'Clients'), addLabel: const Tr('Yeni müştəri', 'New client'), path: '/api/bar/clients',
  tiles: (d, c) => [TileView(const Tr('Müştəri', 'Clients'), '${d.items.length}')],
  rows: (d, _, c) => [
    for (final x in d.items)
      RowView(item: x, title: x['name'] as String, meta: _join([x['phone'], (x['visits'] as int) > 0 ? '${x['visits']} ${c.t(const Tr('dəfə gəlib', 'visits'))}' : null, x['last_visit'] != null ? '${c.t(const Tr('son', 'last'))}: ${c.day(x['last_visit'] as String)}' : null, x['note']])),
  ],
  form: const FormSpec('/api/bar/clients', Tr('Yeni müştəri', 'New client'), Tr('Müştərini düzəlt', 'Edit client'), [
    FieldDef('name', Tr('Ad', 'Name'), FieldKind.text, required: true),
    FieldDef('phone', Tr('Telefon', 'Phone'), FieldKind.text),
    FieldDef('note', Tr('Qeyd (üslub, həssaslıq)', 'Note (style, sensitivities)'), FieldKind.text),
  ]),
);

final _barServices = ListSpec(
  id: 'xidmetler', title: const Tr('Xidmətlər', 'Services'), addLabel: const Tr('Yeni xidmət', 'New service'), path: '/api/bar/services',
  tiles: (d, c) => [TileView(const Tr('Xidmət', 'Services'), '${d.items.length}')],
  rows: (d, _, c) => [for (final s in d.items) RowView(item: s, title: s['title'] as String, meta: '${s['duration_min']} ${c.t(const Tr('dəq', 'min'))}', amount: fmtQ(s['price_q'] as int))],
  form: const FormSpec('/api/bar/services', Tr('Yeni xidmət', 'New service'), Tr('Xidməti düzəlt', 'Edit service'), [
    FieldDef('title', Tr('Xidmət', 'Service'), FieldKind.text, required: true, hint: Tr('Saç, saqqal, ikisi birlikdə', 'Haircut, beard, both')),
    FieldDef('price_q', Tr('Qiymət, ₼', 'Price, ₼'), FieldKind.money, required: true),
    FieldDef('duration_min', Tr('Müddət, dəq', 'Length, min'), FieldKind.integer),
  ]),
);

final _smmBrands = ListSpec(
  id: 'sirketler', title: const Tr('Şirkətlər', 'Companies'), addLabel: const Tr('Yeni şirkət', 'New company'), path: '/api/smm/brands',
  tiles: (d, c) {
    final act = d.items.where((b) => b['active'] == 1);
    return [TileView(const Tr('Aktiv', 'Active'), '${act.length}'), TileView(const Tr('Aylıq gəlir', 'Monthly income'), fmtQ(_sum(act.map((b) => b['monthly_fee_q'] as int?))))];
  },
  rows: (d, _, c) => [
    for (final b in d.items)
      RowView(
        item: b, title: b['name'] as String,
        meta: _join([b['platforms'], b['monthly_fee_q'] != null ? '${fmtQ(b['monthly_fee_q'] as int)} / ${c.t(const Tr('ay', 'mo'))}' : null, '${b['month_posts']} ${c.t(const Tr('paylaşım bu ay', 'posts this month'))}', (b['open_tasks'] as int) > 0 ? '${b['open_tasks']} ${c.t(const Tr('açıq iş', 'open tasks'))}' : null]),
        pill: b['active'] == 1 ? null : c.t(const Tr('Passiv', 'Inactive')),
      ),
  ],
  form: const FormSpec('/api/smm/brands', Tr('Yeni şirkət', 'New company'), Tr('Şirkəti düzəlt', 'Edit company'), [
    FieldDef('name', Tr('Şirkət', 'Company'), FieldKind.text, required: true),
    FieldDef('platforms', Tr('Platformalar', 'Platforms'), FieldKind.text, hint: Tr('Instagram, TikTok, Facebook', 'Instagram, TikTok, Facebook')),
    FieldDef('monthly_fee_q', Tr('Aylıq haqq, ₼', 'Monthly fee, ₼'), FieldKind.money),
    FieldDef('contact', Tr('Əlaqə şəxsi', 'Contact person'), FieldKind.text),
    FieldDef('active', Tr('Vəziyyət', 'Status'), FieldKind.ref, options: _active),
    FieldDef('note', Tr('Qeyd (üslub, qadağalar)', 'Note (tone, restrictions)'), FieldKind.text),
  ]),
);

final _smmPosts = ListSpec(
  id: 'kontent', title: const Tr('Kontent planı', 'Content plan'), addLabel: const Tr('Yeni paylaşım', 'New post'), path: '/api/smm/posts', refPaths: const {'brands': '/api/smm/brands'},
  chips: const [ChipDef('plan', Tr('Plan', 'Plan')), ChipDef('idea', Tr('İdeyalar', 'Ideas')), ChipDef('done', Tr('Paylaşılıb', 'Published'))],
  tiles: (d, c) {
    final late = d.items.where((p) => p['status'] != 'published' && p['publish_on'] != null && (p['publish_on'] as String).compareTo(c.today) < 0).length;
    return [
      TileView(const Tr('Planlı', 'Planned'), '${d.items.where((p) => p['status'] != 'published' && p['status'] != 'idea').length}'),
      TileView(const Tr('İdeya', 'Ideas'), '${d.items.where((p) => p['status'] == 'idea').length}'),
      TileView(const Tr('Gecikmiş', 'Overdue'), '$late', alert: late > 0),
    ];
  },
  rows: (d, chip, c) {
    final pick = d.items.where((p) => chip == 'done' ? p['status'] == 'published' : chip == 'idea' ? p['status'] == 'idea' : p['status'] != 'published' && p['status'] != 'idea');
    final by = <String, List<Json>>{};
    for (final p in pick) {
      by.putIfAbsent((p['brand_name'] as String?) ?? '—', () => []).add(p);
    }
    final names = by.keys.toList()..sort();
    return [
      for (final n in names) ...[
        RowView(head: true, title: n, meta: '${by[n]!.length}'),
        for (final p in by[n]!)
          RowView(
            item: p, title: p['title'] as String,
            meta: _join([p['publish_on'] != null ? c.day(p['publish_on'] as String) : c.t(const Tr('tarixsiz', 'no date')), c.t(_format[p['format']] ?? _format['other']!), p['platform']]),
            pill: p['status'] == 'published' ? c.t(_postSt['published']!) : (p['publish_on'] != null && (p['publish_on'] as String).compareTo(c.today) < 0) ? c.t(const Tr('Gecikib', 'Late')) : c.t(_postSt[p['status']]!),
            tone: p['status'] == 'published' || p['status'] == 'approved' ? Tone.done : (p['publish_on'] != null && (p['publish_on'] as String).compareTo(c.today) < 0) ? Tone.late : Tone.wait,
          ),
      ],
    ];
  },
  swipeRight: SwipeDef(const Tr('Növbəti mərhələ', 'Next stage'), (i) => _postNext.containsKey(i['status']), (api, i) => api.patch('/api/smm/posts/${i['id']}', {'status': _postNext[i['status']]})),
  form: FormSpec('/api/smm/posts', const Tr('Yeni paylaşım', 'New post'), const Tr('Paylaşımı düzəlt', 'Edit post'), [
    const FieldDef('brand_id', Tr('Şirkət', 'Company'), FieldKind.ref, required: true, refs: 'brands'),
    const FieldDef('title', Tr('Mövzu', 'Topic'), FieldKind.text, required: true),
    const FieldDef('publish_on', Tr('Paylaşım günü', 'Publish on'), FieldKind.date),
    FieldDef('format', const Tr('Format', 'Format'), FieldKind.select, options: _opts(_format)),
    const FieldDef('platform', Tr('Platforma', 'Platform'), FieldKind.text, hint: Tr('Instagram', 'Instagram')),
    FieldDef('status', const Tr('Mərhələ', 'Stage'), FieldKind.select, options: _opts(_postSt)),
    const FieldDef('caption', Tr('Mətn (caption)', 'Caption'), FieldKind.text),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

final _smmTasks = ListSpec(
  id: 'smmisler', title: const Tr('İşlər', 'Tasks'), addLabel: const Tr('Yeni iş', 'New task'), path: '/api/smm/tasks', refPaths: const {'brands': '/api/smm/brands'},
  chips: const [ChipDef('open', Tr('Açıq', 'Open')), ChipDef('done', Tr('Bitib', 'Done'))],
  tiles: (d, c) {
    final late = d.items.where((t) => t['status'] == 'open' && t['days_left'] != null && (t['days_left'] as int) < 0).length;
    return [TileView(const Tr('Açıq', 'Open'), '${d.items.where((t) => t['status'] == 'open').length}'), TileView(const Tr('Gecikmiş', 'Overdue'), '$late', alert: late > 0)];
  },
  rows: (d, chip, c) => [
    for (final t in d.items.where((t) => t['status'] == chip))
      RowView(
        item: t, title: t['title'] as String, meta: _join([t['brand_name'], t['due_on'] != null ? c.day(t['due_on'] as String) : null, t['note']]),
        pill: t['status'] == 'done' ? c.t(const Tr('Bitib', 'Done')) : t['days_left'] != null ? _left(c, t['days_left'] as int) : null,
        tone: t['status'] == 'done' ? Tone.done : t['days_left'] == null ? Tone.none : _toneOfDays(t['days_left'] as int, 1),
      ),
  ],
  swipeRight: SwipeDef(const Tr('Bitdi', 'Done'), (i) => i['status'] == 'open', (api, i) => api.patch('/api/smm/tasks/${i['id']}', {'status': 'done'})),
  form: const FormSpec('/api/smm/tasks', Tr('Yeni iş', 'New task'), Tr('İşi düzəlt', 'Edit task'), [
    FieldDef('title', Tr('İş', 'Task'), FieldKind.text, required: true, hint: Tr('Hesabat göndər, reklam qur, müsabiqə keçir', 'Send report, set up ads, run a giveaway')),
    FieldDef('brand_id', Tr('Şirkət', 'Company'), FieldKind.ref, refs: 'brands', blank: true),
    FieldDef('due_on', Tr('Son gün', 'Due date'), FieldKind.date),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

final _phJobs = ListSpec(
  id: 'cekilisler', title: const Tr('Çəkilişlər', 'Shoots'), addLabel: const Tr('Yeni çəkiliş', 'New shoot'), path: '/api/ph/jobs', refPaths: const {'clients': '/api/ph/clients'},
  chips: const [ChipDef('booked', Tr('Gələcək', 'Upcoming')), ChipDef('work', Tr('Montaj', 'Editing')), ChipDef('delivered', Tr('Təhvil verilib', 'Delivered'))],
  tiles: (d, c) {
    final owed = _sum(d.items.where((j) => j['status'] != 'cancelled').map((j) => j['owed_q'] as int));
    return [
      TileView(const Tr('Gözlənilir', 'Upcoming'), '${d.items.where((j) => j['status'] == 'booked').length}'),
      TileView(const Tr('İş prosesində', 'In progress'), '${d.items.where((j) => j['status'] == 'shot' || j['status'] == 'editing').length}'),
      TileView(const Tr('Qalan haqq', 'Balance due'), fmtQ(owed), alert: owed > 0),
    ];
  },
  rows: (d, chip, c) {
    final pick = d.items.where((j) => chip == 'work' ? j['status'] == 'shot' || j['status'] == 'editing' : j['status'] == chip).toList();
    if (chip == 'booked') pick.sort((a, b) => ((a['shoot_at'] as String?) ?? '9').compareTo((b['shoot_at'] as String?) ?? '9'));
    return [
      for (final j in pick)
        RowView(
          item: j, title: j['title'] as String,
          meta: _join([j['client_name'], j['shoot_at'] != null ? c.dt(j['shoot_at'] as String) : null, j['place'], c.t(_jobKind[j['kind']] ?? _jobKind['photo']!), j['deliver_by'] != null ? '${c.t(const Tr('təhvil', 'deliver'))}: ${c.day(j['deliver_by'] as String)}' : null]),
          amount: j['price_q'] != null ? fmtQ(j['price_q'] as int) : null,
          pill: (j['owed_q'] as int) > 0 && j['status'] == 'delivered' ? '${fmtQ(j['owed_q'] as int)} ${c.t(const Tr('qalıb', 'left'))}' : j['days_to_deliver'] != null && (j['status'] == 'shot' || j['status'] == 'editing') ? '${c.t(const Tr('təhvil', 'deliver'))}: ${_left(c, j['days_to_deliver'] as int)}' : null,
          tone: (j['owed_q'] as int) > 0 && j['status'] == 'delivered' ? Tone.late : j['days_to_deliver'] != null ? _toneOfDays(j['days_to_deliver'] as int, 3) : Tone.none,
        ),
    ];
  },
  swipeRight: SwipeDef(const Tr('Növbəti mərhələ', 'Next stage'), (i) => _jobNext.containsKey(i['status']), (api, i) => api.patch('/api/ph/jobs/${i['id']}', {'status': _jobNext[i['status']]})),
  form: FormSpec('/api/ph/jobs', const Tr('Yeni çəkiliş', 'New shoot'), const Tr('Çəkilişi düzəlt', 'Edit shoot'), [
    const FieldDef('title', Tr('Çəkiliş', 'Shoot'), FieldKind.text, required: true, hint: Tr('Toy, reklam çəkilişi, portret', 'Wedding, ad shoot, portrait')),
    const FieldDef('client_id', Tr('Müştəri', 'Client'), FieldKind.ref, refs: 'clients', blank: true),
    FieldDef('kind', const Tr('Növ', 'Type'), FieldKind.select, options: _opts(_jobKind)),
    const FieldDef('shoot_at', Tr('Çəkiliş vaxtı', 'Shoot time'), FieldKind.datetime),
    const FieldDef('place', Tr('Yer', 'Place'), FieldKind.text),
    const FieldDef('price_q', Tr('Qiymət, ₼', 'Price, ₼'), FieldKind.money),
    const FieldDef('paid_q', Tr('Ödənilib (avans daxil), ₼', 'Paid (incl. deposit), ₼'), FieldKind.money, allowZero: true),
    const FieldDef('deliver_by', Tr('Təhvil tarixi', 'Deliver by'), FieldKind.date),
    FieldDef('status', const Tr('Mərhələ', 'Stage'), FieldKind.select, options: _opts(_jobSt)),
    const FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ], initial: (_) => {'status': 'booked'}),
);

final _phClients = ListSpec(
  id: 'fmusteriler', title: const Tr('Müştərilər', 'Clients'), addLabel: const Tr('Yeni müştəri', 'New client'), path: '/api/ph/clients',
  tiles: (d, c) {
    final owed = _sum(d.items.map((x) => x['owed_q'] as int));
    return [TileView(const Tr('Müştəri', 'Clients'), '${d.items.length}'), TileView(const Tr('Qalan haqq', 'Balance due'), fmtQ(owed), alert: owed > 0)];
  },
  rows: (d, _, c) => [
    for (final x in d.items)
      RowView(
        item: x, title: x['name'] as String, meta: _join([x['phone'], (x['jobs'] as int) > 0 ? '${x['jobs']} ${c.t(const Tr('çəkiliş', 'shoots'))}' : null, x['note']]),
        pill: (x['owed_q'] as int) > 0 ? '${fmtQ(x['owed_q'] as int)} ${c.t(const Tr('qalıb', 'left'))}' : null, tone: Tone.wait,
      ),
  ],
  form: const FormSpec('/api/ph/clients', Tr('Yeni müştəri', 'New client'), Tr('Müştərini düzəlt', 'Edit client'), [
    FieldDef('name', Tr('Ad', 'Name'), FieldKind.text, required: true),
    FieldDef('phone', Tr('Telefon', 'Phone'), FieldKind.text),
    FieldDef('note', Tr('Qeyd', 'Note'), FieldKind.text),
  ]),
);

/// Every list screen of every mode, by id.
final Map<String, ListSpec> modeSpecs = {
  for (final s in [
    _taxiEarnings, _taxiCosts, _taxiService, _accClients, _accDeadlines, _accFees, _docVisits, _docPatients, _docIncome,
    _barAppts, _barClients, _barServices, _smmBrands, _smmPosts, _smmTasks, _phJobs, _phClients, _phIncome,
  ])
    s.id: s,
};
