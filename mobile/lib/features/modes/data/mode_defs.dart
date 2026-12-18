import 'package:material_ui/material_ui.dart';

import '../../../core/util/tr.dart';

class ModeTab {
  const ModeTab(this.spec, this.label, this.icon);
  final String spec;
  final Tr label;
  final IconData icon;
}

class QuickAdd {
  const QuickAdd(this.spec, this.label, this.hint);
  final String spec;
  final Tr label;
  final Tr hint;
}

/// A profession mode: which screens it shows, what "+" offers, and how summary tiles are named.
class ModeDef {
  const ModeDef({required this.id, required this.title, required this.who, required this.lead, this.tabs = const [], this.quick = const [], this.tiles = const {}, this.itemGo = const {}});
  final String id;
  final Tr title;
  final Tr who;
  final Tr lead;
  final List<ModeTab> tabs;
  final List<QuickAdd> quick;
  final Map<String, Tr> tiles;
  final Map<String, String> itemGo;
}

const modeDefs = <ModeDef>[
  ModeDef(id: 'normal', title: Tr('Adi rejim', 'Standard mode'), who: Tr('Şəxsi və iş həyatı bir yerdə', 'Personal and work life in one place'), lead: Tr('Tapşırıqlar, maliyyə və şəxsi bölmələr.', 'Tasks, finance and personal sections.')),
  ModeDef(
    id: 'taxi', title: Tr('Taksi', 'Taxi'), who: Tr('Sürücülər üçün', 'For drivers'), lead: Tr('Gündəlik qazanc, xərc və maşının növbəti xidməti.', 'Daily earnings, costs and the next car service.'),
    tabs: [ModeTab('qazanc', Tr('Qazanc', 'Earnings'), Icons.payments_outlined), ModeTab('taxixerc', Tr('Xərclər', 'Costs'), Icons.local_gas_station_outlined), ModeTab('mashin', Tr('Maşın', 'Car'), Icons.directions_car_outlined)],
    quick: [QuickAdd('qazanc', Tr('Qazanc', 'Earnings'), Tr('Bu gün nə qədər qazandınız', 'What you earned today')), QuickAdd('taxixerc', Tr('Xərc', 'Cost'), Tr('Yanacaq, yuma, təmir', 'Fuel, wash, repair')), QuickAdd('mashin', Tr('Maşın xidməti', 'Car service'), Tr('Texniki baxış, yağ, sığorta', 'Inspection, oil, insurance'))],
    tiles: {'income_today': Tr('Bu gün gəlir', 'Income today'), 'costs_today': Tr('Bu gün xərc', 'Costs today'), 'net_today': Tr('Bu gün xalis', 'Net today'), 'trips_today': Tr('Gəzinti', 'Trips'), 'net_month': Tr('Ayın xalisi', 'Net this month')},
    itemGo: {'service': 'mashin'},
  ),
  ModeDef(
    id: 'accountant', title: Tr('Mühasib', 'Accountant'), who: Tr('Müştəriləri olan mühasiblər üçün', 'For accountants with clients'), lead: Tr('Müştərilər, bəyannamə müddətləri və xidmət haqları.', 'Clients, filing deadlines and service fees.'),
    tabs: [ModeTab('musteriler', Tr('Müştərilər', 'Clients'), Icons.groups_outlined), ModeTab('muddetler', Tr('Müddətlər', 'Deadlines'), Icons.event_available_outlined), ModeTab('haqlar', Tr('Haqlar', 'Fees'), Icons.account_balance_wallet_outlined)],
    quick: [QuickAdd('muddetler', Tr('Müddət', 'Deadline'), Tr('Bəyannamə və hesabatın son günü', 'Filing or report due date')), QuickAdd('haqlar', Tr('Haqq', 'Fee'), Tr('Müştərinin xidmət haqqı', 'A client fee')), QuickAdd('musteriler', Tr('Müştəri', 'Client'), Tr('Yeni müştəri əlavə et', 'Add a new client'))],
    tiles: {'overdue': Tr('Gecikmiş', 'Overdue'), 'this_week': Tr('7 gün ərzində', 'Next 7 days'), 'unpaid_fees': Tr('Ödənilməyib', 'Unpaid'), 'clients': Tr('Aktiv müştəri', 'Active clients')},
    itemGo: {'deadline': 'muddetler'},
  ),
  ModeDef(
    id: 'doctor', title: Tr('Həkim', 'Doctor'), who: Tr('Pasiyent qəbul edənlər üçün', 'For those who see patients'), lead: Tr('Qəbullar, pasiyentlər və gəlir.', 'Visits, patients and income.'),
    tabs: [ModeTab('qebullar', Tr('Qəbullar', 'Visits'), Icons.medical_services_outlined), ModeTab('pasiyentler', Tr('Pasiyentlər', 'Patients'), Icons.personal_injury_outlined), ModeTab('qebulgelir', Tr('Gəlir', 'Income'), Icons.bar_chart_rounded)],
    quick: [QuickAdd('qebullar', Tr('Qəbul', 'Visit'), Tr('Yeni görüş yaz', 'Book a new visit')), QuickAdd('pasiyentler', Tr('Pasiyent', 'Patient'), Tr('Yeni pasiyent əlavə et', 'Add a new patient'))],
    tiles: {'visits_today': Tr('Bu gün qəbul', 'Visits today'), 'income_month': Tr('Bu ay gəlir', 'Income this month'), 'unpaid': Tr('Ödənilməyib', 'Unpaid'), 'follow_ups': Tr('Təkrar baxış', 'Follow-ups')},
    itemGo: {'visit': 'qebullar'},
  ),
  ModeDef(
    id: 'barber', title: Tr('Bərbər', 'Barber'), who: Tr('Randevu ilə işləyən bərbər və gözəllik ustaları üçün', 'For barbers and stylists who work by appointment'), lead: Tr('Randevular, müştərilər və qiymət siyahısı.', 'Appointments, clients and the price list.'),
    tabs: [ModeTab('randevular', Tr('Randevular', 'Appointments'), Icons.event_outlined), ModeTab('bmusteriler', Tr('Müştərilər', 'Clients'), Icons.groups_outlined), ModeTab('xidmetler', Tr('Xidmətlər', 'Services'), Icons.content_cut_rounded)],
    quick: [QuickAdd('randevular', Tr('Randevu', 'Appointment'), Tr('Vaxt, müştəri, xidmət', 'Time, client, service')), QuickAdd('bmusteriler', Tr('Müştəri', 'Client'), Tr('Yeni müştəri əlavə et', 'Add a new client')), QuickAdd('xidmetler', Tr('Xidmət', 'Service'), Tr('Qiymət siyahısına əlavə et', 'Add to the price list'))],
    tiles: {'appts_today': Tr('Bu gün randevu', 'Appointments today'), 'income_today': Tr('Bu gün qazanc', 'Earned today'), 'appts_tomorrow': Tr('Sabah randevu', 'Tomorrow'), 'income_month': Tr('Bu ay qazanc', 'Earned this month')},
    itemGo: {'appointment': 'randevular'},
  ),
  ModeDef(
    id: 'smm', title: Tr('SMM', 'SMM'), who: Tr('Bir neçə şirkətin sosial şəbəkəsini aparanlar üçün', 'For those who run social media for several companies'), lead: Tr('Hər şirkət üçün ayrıca kontent planı və işlər.', 'A separate content plan and tasks for every company.'),
    tabs: [ModeTab('sirketler', Tr('Şirkətlər', 'Companies'), Icons.business_outlined), ModeTab('kontent', Tr('Kontent planı', 'Content plan'), Icons.calendar_view_month_outlined), ModeTab('smmisler', Tr('İşlər', 'Tasks'), Icons.checklist_rounded)],
    quick: [QuickAdd('kontent', Tr('Paylaşım', 'Post'), Tr('Kontent planına əlavə et', 'Add to the content plan')), QuickAdd('smmisler', Tr('İş', 'Task'), Tr('Hesabat, reklam, müsabiqə', 'Report, ads, giveaway')), QuickAdd('sirketler', Tr('Şirkət', 'Company'), Tr('Yeni müştəri şirkət', 'A new client company'))],
    tiles: {'brands': Tr('Aktiv şirkət', 'Active companies'), 'posts_week': Tr('7 gün ərzində paylaşım', 'Posts in 7 days'), 'overdue': Tr('Gecikmiş', 'Overdue'), 'ideas': Tr('İdeya', 'Ideas')},
    itemGo: {'post': 'kontent', 'task': 'smmisler'},
  ),
  ModeDef(
    id: 'photographer', title: Tr('Foto / video', 'Photo / video'), who: Tr('Fotoqraf və videoqraflar üçün', 'For photographers and videographers'), lead: Tr('Çəkilişlər, montaj mərhələsi, təhvil və ödənişlər.', 'Shoots, editing stage, delivery and payments.'),
    tabs: [ModeTab('cekilisler', Tr('Çəkilişlər', 'Shoots'), Icons.photo_camera_outlined), ModeTab('fmusteriler', Tr('Müştərilər', 'Clients'), Icons.groups_outlined), ModeTab('fgelir', Tr('Gəlir', 'Income'), Icons.bar_chart_rounded)],
    quick: [QuickAdd('cekilisler', Tr('Çəkiliş', 'Shoot'), Tr('Yeni sifariş və vaxt', 'A new job and its time')), QuickAdd('fmusteriler', Tr('Müştəri', 'Client'), Tr('Yeni müştəri əlavə et', 'Add a new client'))],
    tiles: {'shoots_week': Tr('7 gün ərzində çəkiliş', 'Shoots in 7 days'), 'editing': Tr('Montajda', 'In editing'), 'owed': Tr('Qalan haqq', 'Balance due'), 'income_month': Tr('Bu ay gəlir', 'Income this month')},
    itemGo: {'shoot': 'cekilisler', 'deliver': 'cekilisler'},
  ),
];

ModeDef modeDef(String id) => modeDefs.firstWhere((m) => m.id == id, orElse: () => modeDefs.first);
