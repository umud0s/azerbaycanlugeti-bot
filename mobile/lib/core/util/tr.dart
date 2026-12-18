import 'package:material_ui/material_ui.dart';

/// A text with both app languages. Used for data-driven screens (modes), where the labels live next to the field definitions.
class Tr {
  const Tr(this.az, this.en);
  final String az;
  final String en;

  String of(BuildContext context) => Localizations.localeOf(context).languageCode == 'en' ? en : az;
  String byCode(String code) => code == 'en' ? en : az;
}
