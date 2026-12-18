import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/errors.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/util/format.dart';
import '../../../core/util/tr.dart';
import '../../../core/widgets/pill_button.dart';
import '../spec.dart';

/// Opens the add/edit sheet for a spec's form. Returns true when something was saved or deleted.
Future<bool> showRecordForm(BuildContext context, {required ApiClient api, required ListSpec spec, required ListData data, required Ctx ctx, Json? item}) async {
  final r = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: const Color(0xFF111F3D),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    builder: (_) => _FormSheet(api: api, form: spec.form!, data: data, ctx: ctx, item: item),
  );
  return r ?? false;
}

class _FormSheet extends StatefulWidget {
  const _FormSheet({required this.api, required this.form, required this.data, required this.ctx, this.item});
  final ApiClient api;
  final FormSpec form;
  final ListData data;
  final Ctx ctx;
  final Json? item;

  @override
  State<_FormSheet> createState() => _FormSheetState();
}

class _FormSheetState extends State<_FormSheet> {
  late final Map<String, String> _values;
  final _controllers = <String, TextEditingController>{};
  String? _error;
  bool _busy = false;
  bool _armedDelete = false;

  @override
  void initState() {
    super.initState();
    _values = {
      if (widget.item == null) ...?widget.form.initial?.call(widget.ctx),
      if (widget.item != null) ...itemToInputs(widget.form.fields, widget.item!),
    };
    for (final f in widget.form.fields) {
      if (f.kind == FieldKind.select || f.kind == FieldKind.ref) {
        final opts = _options(f);
        if ((_values[f.key] ?? '').isEmpty && opts.isNotEmpty && !f.blank) _values[f.key] = opts.first.$1;
      }
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  List<(String, String)> _options(FieldDef f) {
    final c = widget.ctx;
    if (f.refs != null) {
      return [if (f.blank) ('', '—'), for (final r in widget.data.refs[f.refs] ?? const <Json>[]) ('${r['id']}', '${r[f.refLabel]}')];
    }
    return [if (f.blank) ('', '—'), for (final o in f.options) (o.$1, c.t(o.$2))];
  }

  String _fieldError(FormError e) {
    final label = widget.ctx.t(e.field.label).replaceAll(RegExp(r',.*$'), '');
    return e.kind == 'required'
        ? (widget.ctx.lang == 'en' ? '“$label” is required.' : '«$label» boş ola bilməz.')
        : (widget.ctx.lang == 'en' ? '“$label” is not valid.' : '«$label» düzgün deyil.');
  }

  Future<void> _save() async {
    setState(() => _error = null);
    final Json body;
    try {
      body = convertValues(widget.form.fields, _values, update: widget.item != null);
    } on FormError catch (e) {
      setState(() => _error = _fieldError(e));
      return;
    }
    setState(() => _busy = true);
    try {
      if (widget.item == null) {
        await widget.api.post(widget.form.path, body);
      } else {
        await widget.api.patch('${widget.form.path}/${widget.item!['id']}', body);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() { _busy = false; _error = errorMessage(e, widget.ctx.lang); });
    }
  }

  Future<void> _delete() async {
    if (!_armedDelete) {
      setState(() => _armedDelete = true);
      return;
    }
    setState(() => _busy = true);
    try {
      await widget.api.delete('${widget.form.path}/${widget.item!['id']}');
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() { _busy = false; _error = errorMessage(e, widget.ctx.lang); });
    }
  }

  Future<void> _pickDate(FieldDef f) async {
    final cur = DateTime.tryParse((_values[f.key] ?? '').split('T').first) ?? bakuNow();
    final d = await showDatePicker(context: context, initialDate: cur, firstDate: DateTime(2000), lastDate: DateTime(2100));
    if (d == null) return;
    final day = '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
    if (f.kind == FieldKind.date) {
      setState(() => _values[f.key] = day);
      return;
    }
    if (!mounted) return;
    final oldTime = (_values[f.key] ?? '').contains('T') ? _values[f.key]!.split('T')[1] : '09:00';
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: int.parse(oldTime.substring(0, 2)), minute: int.parse(oldTime.substring(3, 5))));
    if (t == null) return;
    setState(() => _values[f.key] = '${day}T${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}');
  }

  Widget _field(FieldDef f) {
    final c = widget.ctx;
    final label = c.t(f.label) + (f.required ? ' *' : '');
    switch (f.kind) {
      case FieldKind.select:
      case FieldKind.ref:
        final opts = _options(f);
        final cur = opts.any((o) => o.$1 == (_values[f.key] ?? '')) ? (_values[f.key] ?? '') : (opts.isNotEmpty ? opts.first.$1 : '');
        return _box(
          label,
          DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              value: cur, isExpanded: true, dropdownColor: const Color(0xFF16264A), style: AppText.body,
              items: [for (final o in opts) DropdownMenuItem(value: o.$1, child: Text(o.$2, overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() => _values[f.key] = v ?? ''),
            ),
          ),
        );
      case FieldKind.date:
      case FieldKind.datetime:
        final v = _values[f.key] ?? '';
        final shown = v.isEmpty ? '—' : (f.kind == FieldKind.date ? c.day(v) : '${c.day(v.substring(0, 10))} ${v.contains('T') ? v.split('T')[1] : ''}');
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => _pickDate(f),
          child: _box(label, Row(children: [Expanded(child: Text(shown, style: AppText.body)), if (v.isNotEmpty && !f.required) GestureDetector(onTap: () => setState(() => _values[f.key] = ''), child: const Icon(Icons.close_rounded, size: 20, color: AppColors.mute))])),
        );
      default:
        final ctl = _controllers.putIfAbsent(f.key, () => TextEditingController(text: _values[f.key] ?? ''));
        return _box(
          label,
          TextField(
            controller: ctl, style: AppText.body, cursorColor: AppColors.accent,
            keyboardType: f.kind == FieldKind.money ? const TextInputType.numberWithOptions(decimal: true) : f.kind == FieldKind.integer ? TextInputType.number : TextInputType.text,
            decoration: InputDecoration(isDense: true, border: InputBorder.none, hintText: f.hint == null ? null : c.t(f.hint!), hintStyle: AppText.meta),
            onChanged: (t) => _values[f.key] = t,
          ),
        );
    }
  }

  Widget _box(String label, Widget child) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
          decoration: BoxDecoration(color: AppColors.glassFill, borderRadius: BorderRadius.circular(AppSpacing.radiusField), border: Border.all(color: AppColors.glassEdge)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: AppText.label), const SizedBox(height: 4), child]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final c = widget.ctx;
    final editing = widget.item != null;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(c.t(editing ? widget.form.editTitle : widget.form.newTitle), style: AppText.heading.copyWith(fontSize: 22)),
              const SizedBox(height: 14),
              for (final f in widget.form.fields) _field(f),
              if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_error!, style: AppText.meta.copyWith(color: AppColors.alert, fontSize: 15))),
              PillButton(label: c.t(const Tr('Yadda saxla', 'Save')), onPressed: _busy ? null : _save, busy: _busy),
              if (editing) ...[
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _busy ? null : _delete,
                  child: Text(_armedDelete ? c.t(const Tr('Əminsən? Silmək üçün yenidən toxun', 'Sure? Tap again to delete')) : c.t(const Tr('Sil', 'Delete')), style: AppText.action.copyWith(color: AppColors.alert)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
