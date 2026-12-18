import '../../core/api/api_client.dart';
import '../../core/util/format.dart';
import '../../core/util/tr.dart';

typedef Json = Map<String, dynamic>;

/// Language and "today" (Baku) given to every row/tile builder, so specs stay pure and testable.
class Ctx {
  const Ctx(this.lang, this.today);
  final String lang;
  final String today;
  String t(Tr x) => x.byCode(lang);
  String day(String d) => fmtDay(d, lang);
  String dt(String iso) => fmtDateTime(iso, lang);
  String month() => today.substring(0, 7);
}

enum FieldKind { text, money, integer, date, datetime, select, ref }

class FieldDef {
  const FieldDef(this.key, this.label, this.kind, {this.required = false, this.allowZero = false, this.options = const [], this.refs, this.refLabel = 'name', this.blank = false, this.hint});
  final String key;
  final Tr label;
  final FieldKind kind;
  final bool required;
  final bool allowZero;

  /// Fixed choices for `select` and `ref` fields: (value, label).
  final List<(String, Tr)> options;

  /// For `ref` fields that point at server records: the key in [ListData.refs] and which property is shown.
  final String? refs;
  final String refLabel;

  /// Adds an empty choice.
  final bool blank;
  final Tr? hint;
}

class ListData {
  const ListData(this.items, [this.refs = const {}]);
  final List<Json> items;
  final Map<String, List<Json>> refs;
}

enum Tone { none, done, wait, late }

class RowView {
  const RowView({this.item, required this.title, this.meta = '', this.amount, this.pill, this.tone = Tone.none, this.head = false});
  final Json? item;
  final String title;
  final String meta;
  final String? amount;
  final String? pill;
  final Tone tone;
  final bool head;
}

class TileView {
  const TileView(this.label, this.value, {this.alert = false});
  final Tr label;
  final String value;
  final bool alert;
}

class ChipDef {
  const ChipDef(this.id, this.label);
  final String id;
  final Tr label;
}

class SwipeDef {
  const SwipeDef(this.label, this.show, this.run);
  final Tr label;
  final bool Function(Json item) show;
  final Future<void> Function(ApiClient api, Json item) run;
}

class ActionDef {
  const ActionDef(this.label, this.run);
  final Tr label;
  final Future<void> Function(ApiClient api, Ctx ctx) run;
}

class FormSpec {
  const FormSpec(this.path, this.newTitle, this.editTitle, this.fields, {this.initial});
  final String path;
  final Tr newTitle;
  final Tr editTitle;
  final List<FieldDef> fields;

  /// Values pre-filled for a new record (for example today's date).
  final Map<String, String> Function(Ctx ctx)? initial;
}

class ListSpec {
  const ListSpec({
    required this.id,
    required this.title,
    required this.path,
    this.addLabel,
    this.refPaths = const {},
    this.chips = const [],
    required this.tiles,
    required this.rows,
    this.form,
    this.swipeRight,
    this.swipeLeft,
    this.topActions = const [],
  });
  final String id;
  final Tr title;
  final Tr? addLabel;
  final String path;

  /// Extra lists loaded together with the main one (for pickers): key → server path.
  final Map<String, String> refPaths;
  final List<ChipDef> chips;
  final List<TileView> Function(ListData d, Ctx c) tiles;
  final List<RowView> Function(ListData d, String chip, Ctx c) rows;
  final FormSpec? form;
  final SwipeDef? swipeRight;
  final SwipeDef? swipeLeft;
  final List<ActionDef> topActions;

  String get defaultChip => chips.isEmpty ? '' : chips.first.id;
}

class FormError implements Exception {
  const FormError(this.field, this.kind);
  final FieldDef field;

  /// `required` or `invalid`.
  final String kind;
}

/// Turns what the user typed into the JSON the server expects. Mirrors the web app:
/// empty optional fields are skipped when creating and sent as null when editing.
Json convertValues(List<FieldDef> fields, Map<String, String> raw, {required bool update}) {
  final out = <String, dynamic>{};
  for (final f in fields) {
    final v = (raw[f.key] ?? '').trim();
    dynamic val;
    if (v.isEmpty) {
      if (f.required) throw FormError(f, 'required');
    } else {
      switch (f.kind) {
        case FieldKind.money:
          if (f.allowZero && RegExp(r'^0([.,]0{1,2})?$').hasMatch(v)) {
            out[f.key] = 0;
            continue;
          }
          val = parseQ(v);
          if (val == null || val == 0) throw FormError(f, 'invalid');
        case FieldKind.integer:
        case FieldKind.ref:
          val = int.tryParse(v);
          if (val == null) throw FormError(f, 'invalid');
        case FieldKind.datetime:
          try {
            val = bakuLocalToIso(v);
          } on FormatException {
            throw FormError(f, 'invalid');
          }
        case FieldKind.text:
        case FieldKind.date:
        case FieldKind.select:
          val = v;
      }
    }
    if (val == null && !update) continue;
    out[f.key] = val;
  }
  return out;
}

/// The reverse: a server record → the text shown in the form fields.
Map<String, String> itemToInputs(List<FieldDef> fields, Json item) {
  final out = <String, String>{};
  for (final f in fields) {
    final v = item[f.key];
    if (v == null) continue;
    out[f.key] = switch (f.kind) {
      FieldKind.datetime => isoToBakuLocal(v as String),
      FieldKind.money => _qToInput(v as int),
      _ => v.toString(),
    };
  }
  return out;
}

String _qToInput(int q) => q % 100 == 0 ? '${q ~/ 100}' : '${q ~/ 100}.${(q % 100).toString().padLeft(2, '0')}';
