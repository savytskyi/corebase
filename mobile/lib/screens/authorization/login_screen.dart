import 'package:corebase/models/business.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/screens/authorization/login_verification_screen.dart';
import 'package:corebase/screens/authorization/security_check_screen.dart';
import 'package:corebase/screens/authorization/signup_profile_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/screens/settings/legal_document_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/email_address.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/social_login.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/business_logo.dart';
import 'package:corebase/widgets/input_decorations.dart';
import 'package:corebase/widgets/phone_number_field.dart';
import 'package:corebase/widgets/secondary_button.dart';
import 'package:custom_sliding_segmented_control/custom_sliding_segmented_control.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  static const routeName = '/login';

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with ScreenActions {
  final _emailController = TextEditingController();
  bool _emailSelected = false;
  bool _providersChecked = false;
  String? _phoneNumber;
  Business? _business = Environment().business();

  /// A code can only be sent the ways the server has.
  bool get _emailMode => Features.email && (_emailSelected || !Features.sms);
  bool get _facebookEnabled => _providersChecked &&
      Features.socialSignIn('facebook', configuredLocally: AppConfig.facebookLoginEnabled);
  bool get _googleEnabled => _providersChecked &&
      Features.socialSignIn('google', configuredLocally: AppConfig.googleLoginEnabled);
  bool get _appleEnabled => _providersChecked &&
      Features.socialSignIn('apple', configuredLocally: AppConfig.appleLoginEnabled);

  @override
  void onReady() {
    Analytics.track('Login Screen: build');
    _loadBusiness();
    _loadFeatures();
  }

  @override
  void dispose() {
    _emailController.dispose();
    super.dispose();
  }

  Future<void> _loadFeatures() async {
    await Features.load();
    if (mounted) setState(() => _providersChecked = true);
  }

  Future<void> _loadBusiness() async {
    final business = await run(() => Business.getById(Environment().businessId()),
        failure: 'Could not load the business details.');
    if (business != null) setState(() => _business = business);
  }

  Future<void> _loginWithPhone() async {
    final phoneNumber = _phoneNumber;
    if (phoneNumber == null) {
      showMessage('Provided phone seems to be invalid. Please double check.');
      return;
    }
    Analytics.track('Login Screen: loginPhoneNumber');
    hideKeyboard();
    await SecurityCheckScreen.before(
        context,
        (token) => _sendCode(
            () => AuthService.sendPhoneCode(phoneNumber, securityToken: token),
            'Sending Verification',
            LoginVerificationScreenArguments(phoneNumber: phoneNumber)));
  }

  Future<void> _loginWithEmail() async {
    final email = _emailController.text.trim();
    if (!isValidEmail(email)) {
      showMessage('Provided email seems to be invalid. Please double check.');
      return;
    }
    Analytics.track('Login Screen: loginEmail');
    await _sendCode(() => AuthService.sendEmailCode(email), 'Sending Verification Email',
        LoginVerificationScreenArguments(email: email));
  }

  Future<void> _sendCode(Future<void> Function() send, String progress,
      LoginVerificationScreenArguments arguments) async {
    if (!mounted) return;
    hideKeyboard();
    final sent = await run(() => send().then((_) => true),
        progress: progress, failure: 'Failed to send a verification code');
    if (sent != true || !mounted) return;
    Navigator.pushNamed(context, LoginVerificationScreen.routeName, arguments: arguments);
  }

  Future<void> _loginWith(String provider, Future<User?> Function() login) async {
    Analytics.track('Login Screen: login$provider');
    hideKeyboard();
    final user = await run(login,
        progress: 'Logging in with $provider', failure: 'Login failed. Please try again.');
    if (user == null || !mounted) return;
    if (user.email == null && user.phoneNumber == null) {
      Navigator.pushNamed(context, SignupProfileScreen.routeName,
          arguments: SignupProfileScreenArguments(user, true));
    } else {
      Navigator.pushNamedAndRemoveUntil(context, ContainerScreen.routeName, (_) => false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          physics: const ClampingScrollPhysics(),
          child: Column(
            children: [
              const SizedBox(height: 140, width: double.infinity),
              BusinessLogo(business: _business),
              const SizedBox(height: 30),
              ..._codeLogin(),
              ..._socialButtons(),
              _legalLinks(),
              const SizedBox(height: 40),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _codeLogin() {
    if (!Features.sms && !Features.email) {
      return [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 15),
          child: Text(
            _facebookEnabled || _googleEnabled || _appleEnabled
                ? 'Sign in with an available provider below.'
                : 'Customer sign-in is unavailable. Contact the business to book.',
            style: AppTextStyles.subtitle,
            textAlign: TextAlign.center,
          ),
        ),
      ];
    }
    return [
      if (Features.sms && Features.email) _modeSwitch(),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
        child: _emailMode
            ? TextField(
                controller: _emailController,
                keyboardType: TextInputType.emailAddress,
                decoration: roundedInput('Your email: mail@example.com'),
              )
            : PhoneNumberField(
                initialNumber: _phoneNumber,
                decoration: roundedInput('Phone Number'),
                onChanged: (number) => _phoneNumber = number,
              ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(0, 5, 0, 15),
        child: Text(
            _emailMode
                ? 'We will send you a code via email'
                : 'We will send you a code via a text message',
            style: AppTextStyles.subtitle),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 15),
        child: ActionButton(
          text: _emailMode ? 'Login with Email' : 'Login with Phone Number',
          onTap: _emailMode ? _loginWithEmail : _loginWithPhone,
        ),
      ),
    ];
  }

  Widget _modeSwitch() {
    return CustomSlidingSegmentedControl<bool>(
      initialValue: false,
      children: const {false: Text('Phone'), true: Text('Email')},
      decoration: BoxDecoration(
        color: AppColors.separatorGrey,
        borderRadius: BorderRadius.circular(8),
      ),
      thumbDecoration: BoxDecoration(
        color: AppColors.white,
        borderRadius: BorderRadius.circular(6),
        boxShadow: [
          BoxShadow(
            color: AppColors.black.withValues(alpha: .3),
            blurRadius: 4.0,
            spreadRadius: 1.0,
            offset: const Offset(0.0, 2.0),
          ),
        ],
      ),
      duration: const Duration(milliseconds: 100),
      curve: Curves.easeInToLinear,
      onValueChanged: (emailMode) {
        hideKeyboard();
        setState(() => _emailSelected = emailMode);
      },
    );
  }

  List<Widget> _socialButtons() {
    final buttons = [
      if (_facebookEnabled)
        SecondaryButton(
          text: 'Login with Facebook',
          icon: FontAwesomeIcons.facebook,
          onTap: () => _loginWith('Facebook', SocialLogin.facebook),
        ),
      if (_googleEnabled)
        SecondaryButton(
          text: 'Login with Google',
          icon: FontAwesomeIcons.google,
          onTap: () => _loginWith('Google', SocialLogin.google),
        ),
      if (_appleEnabled)
        SecondaryButton(
          text: 'Login with Apple',
          icon: FontAwesomeIcons.apple,
          onTap: () => _loginWith('Apple', SocialLogin.apple),
        ),
    ];
    if (buttons.isEmpty) return [];
    const padding = EdgeInsets.fromLTRB(20, 20, 20, 15);
    return [
      if (Features.email || Features.sms)
        Padding(
          padding: padding,
          child: SizedBox(
            width: 200,
            child: Row(
              children: [
                const Expanded(child: Divider(color: AppColors.textSubtitle)),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Text('OR', style: AppTextStyles.subtitle),
                ),
                const Expanded(child: Divider(color: AppColors.textSubtitle)),
              ],
            ),
          ),
        ),
      for (final button in buttons) Padding(padding: padding, child: button),
    ];
  }

  Widget _legalLinks() {
    final textStyle = AppTextStyles.subtitle.copyWith(fontSize: 14);
    Widget link(String text, String route) => InkWell(
          onTap: () {
            hideKeyboard();
            Navigator.pushNamed(context, route);
          },
          child: Text(text,
              style: AppTextStyles.semibold.copyWith(color: Environment().brandColor())),
        );
    return Column(
      children: [
        Text('Business information', style: textStyle),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            link('Terms of Service', LegalDocumentScreen.termsRoute),
            Text(' and ', style: textStyle),
            link('Privacy Policy', LegalDocumentScreen.privacyRoute),
          ],
        ),
      ],
    );
  }
}
