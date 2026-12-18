/// Money is kept as integer qəpik (1 ₼ = 100 qəpik), exactly like the server.
String fmtQ(int q) {
  final neg = q < 0;
  final a = q.abs();
  final whole = (a ~/ 100).toString();
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  final cents = a % 100;
  return '${neg ? '-' : ''}$grouped${cents == 0 ? '' : ',${cents.toString().padLeft(2, '0')}'} ₼';
}

/// Parses "12", "12,5", "12.50" into qəpik. Returns null when it is not a valid amount.
int? parseQ(String input) {
  final s = input.trim().replaceAll(' ', '').replaceAll(',', '.');
  if (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(s)) return null;
  final parts = s.split('.');
  final frac = parts.length == 2 ? parts[1].padRight(2, '0') : '00';
  return int.parse(parts[0]) * 100 + int.parse(frac);
}

/// Baku is UTC+4 all year. All app dates use Baku time, whatever the phone's own zone is.
const _bakuOffset = Duration(hours: 4);

DateTime bakuNow([DateTime? utc]) => (utc ?? DateTime.now()).toUtc().add(_bakuOffset);

String _two(int n) => n.toString().padLeft(2, '0');

/// "2026-12-18" for today in Baku.
String bakuToday([DateTime? utc]) {
  final d = bakuNow(utc);
  return '${d.year}-${_two(d.month)}-${_two(d.day)}';
}

/// Server ISO instant → Baku wall clock, as "yyyy-MM-ddTHH:mm" (what a datetime field shows).
String isoToBakuLocal(String iso) {
  final d = DateTime.parse(iso).toUtc().add(_bakuOffset);
  return '${d.year}-${_two(d.month)}-${_two(d.day)}T${_two(d.hour)}:${_two(d.minute)}';
}

/// "yyyy-MM-ddTHH:mm" in Baku time → UTC ISO string for the server.
String bakuLocalToIso(String local) {
  final p = RegExp(r'^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})').firstMatch(local);
  if (p == null) throw const FormatException('bad datetime');
  final utc = DateTime.utc(int.parse(p[1]!), int.parse(p[2]!), int.parse(p[3]!), int.parse(p[4]!), int.parse(p[5]!)).subtract(_bakuOffset);
  return utc.toIso8601String();
}

/// Baku calendar day of a server ISO instant.
String bakuDayOf(String iso) => isoToBakuLocal(iso).substring(0, 10);

const _months = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const _monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "18 dek" / "18 Dec".
String fmtDay(String day, String lang) {
  final m = int.parse(day.substring(5, 7)) - 1;
  final d = int.parse(day.substring(8, 10));
  return lang == 'en' ? '${_monthsEn[m]} $d' : '$d ${_months[m]}';
}

/// "18 dek 14:30".
String fmtDateTime(String iso, String lang) {
  final local = isoToBakuLocal(iso);
  return '${fmtDay(local.substring(0, 10), lang)} ${local.substring(11)}';
}

String addDays(String day, int n) {
  final d = DateTime.utc(int.parse(day.substring(0, 4)), int.parse(day.substring(5, 7)), int.parse(day.substring(8, 10))).add(Duration(days: n));
  return '${d.year}-${_two(d.month)}-${_two(d.day)}';
}
