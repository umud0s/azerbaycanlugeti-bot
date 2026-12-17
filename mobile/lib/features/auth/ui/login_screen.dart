import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/l10n.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_background.dart';
import '../../../core/widgets/glass_text_field.dart';
import '../../../core/widgets/language_switch.dart';
import '../../../core/widgets/pill_button.dart';
import '../../../core/widgets/segmented_pills.dart';

/// Sign in / sign up. Design preview: no network yet.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  int _tab = 0;
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();

  bool get _isSignUp => _tab == 1;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      body: AppBackground(
        child: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenGutter),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Align(alignment: Alignment.centerRight, child: LanguageSwitch()),
                const SizedBox(height: 18),
                Center(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(28),
                    child: Image.asset('assets/images/logo.png', width: 104, height: 104),
                  ),
                ),
                const SizedBox(height: 16),
                Text(l10n.appName, textAlign: TextAlign.center, style: AppText.title),
                const SizedBox(height: 6),
                Text(
                  _isSignUp ? l10n.signUpTitle : l10n.signInTitle,
                  textAlign: TextAlign.center,
                  style: AppText.meta.copyWith(fontSize: 16),
                ),
                const SizedBox(height: 20),
                SegmentedPills(labels: [l10n.tabSignIn, l10n.tabSignUp], selected: _tab, onChanged: (i) => setState(() => _tab = i)),
                const SizedBox(height: 8),
                if (_isSignUp) ...[
                  const SizedBox(height: 4),
                  GlassTextField(label: l10n.fieldName, controller: _name, textInputAction: TextInputAction.next),
                  const SizedBox(height: 4),
                ],
                const SizedBox(height: 4),
                GlassTextField(label: l10n.fieldEmail, controller: _email, keyboardType: TextInputType.emailAddress, textInputAction: TextInputAction.next),
                const SizedBox(height: 12),
                GlassTextField(label: l10n.fieldPassword, controller: _password, obscure: true, textInputAction: TextInputAction.done),
                const SizedBox(height: 18),
                PillButton(label: _isSignUp ? l10n.tabSignUp : l10n.tabSignIn, onPressed: () {}),
                const SizedBox(height: 16),
                Row(children: [
                  const Expanded(child: Divider(color: AppColors.glassEdge)),
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text(l10n.orDivider, style: AppText.meta)),
                  const Expanded(child: Divider(color: AppColors.glassEdge)),
                ]),
                const SizedBox(height: 16),
                GhostButton(label: l10n.continueWithGoogle, onPressed: () {}, leading: const _GoogleMark()),
                const SizedBox(height: 22),
                if (!_isSignUp) Center(child: Text(l10n.forgotPassword, style: AppText.meta.copyWith(fontSize: 15))),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Simple "G" mark (the official multi-colour asset is added when real Google sign-in is wired).
class _GoogleMark extends StatelessWidget {
  const _GoogleMark();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 24,
      height: 24,
      alignment: Alignment.center,
      decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white),
      child: const Text('G', style: TextStyle(color: Color(0xFF4285F4), fontWeight: FontWeight.w800, fontSize: 15, height: 1.1)),
    );
  }
}
