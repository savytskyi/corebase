import 'dart:async';

import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/screens/authorization/security_check_screen.dart';
import 'package:corebase/screens/authorization/signup_profile_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/email_address.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/business_logo.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/input_decorations.dart';
import 'package:corebase/widgets/phone_number_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

enum VerificationMode {
  /// Logging in: a code has just been sent.
  login,

  /// A signed-in user confirms their phone number or email address.
  phone,
  email,
}

class LoginVerificationScreenArguments {
  final VerificationMode mode;

  /// Where the code was sent when logging in: one of the two is set.
  final String? phoneNumber;
  final String? email;

  /// Continues to a booking at this venue afterwards.
  final Venue? venue;
  final Service? service;
  final User? employee;

  LoginVerificationScreenArguments({
    this.mode = VerificationMode.login,
    this.phoneNumber,
    this.email,
    this.venue,
    this.service,
    this.employee,
  });
}

class LoginVerificationScreen extends StatefulWidget {
  const LoginVerificationScreen({super.key});
  static const routeName = '/login-verification';

  @override
  State<LoginVerificationScreen> createState() => _LoginVerificationScreenState();
}

class _LoginVerificationScreenState extends State<LoginVerificationScreen> with ScreenActions {
  static const _secondsBetweenCodes = 59;

  final _emailController = TextEditingController();
  final _codeController = TextEditingController();
  late final LoginVerificationScreenArguments _arguments = routeArguments();
  Timer? _timer;
  int _secondsToWait = 0;

  /// Where the last code went; null until one has been sent.
  late String? _phoneNumber = _arguments.phoneNumber;
  late String? _email = _arguments.email;

  String? _enteredPhone;
  String? _savedPhone;

  bool get _isLogin => _arguments.mode == VerificationMode.login;
  bool get _codeSent => _phoneNumber != null || _email != null;

  @override
  void onReady() {
    Analytics.track('Login Verification Screen: build');
    if (_isLogin) {
      _startTimer();
    } else {
      _prefill();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _emailController.dispose();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _prefill() async {
    final userId = await Session.userId();
    if (userId == null || !mounted) return;
    final user =
        await run(() => User.getById(userId), failure: 'Failed to download user details');
    if (user == null) return;
    setState(() => _savedPhone = user.phoneNumber);
    if (_emailController.text.isEmpty) _emailController.text = user.email ?? '';
  }

  void _startTimer() {
    _timer?.cancel();
    setState(() => _secondsToWait = _secondsBetweenCodes);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() => _secondsToWait--);
      if (_secondsToWait == 0) timer.cancel();
    });
  }

  void _sendFirstCode() {
    if (_arguments.mode == VerificationMode.phone) {
      final phoneNumber = _enteredPhone;
      if (phoneNumber == null) {
        showMessage('Provided phone seems to be invalid. Please double check.');
      } else {
        _sendCode(phoneNumber: phoneNumber);
      }
    } else {
      final email = _emailController.text.trim();
      if (!isValidEmail(email)) {
        showMessage('Provided email seems to be invalid. Please double check.');
      } else {
        _sendCode(email: email);
      }
    }
  }

  Future<void> _sendCode({String? phoneNumber, String? email}) async {
    if (_secondsToWait != 0) {
      showMessage('We can send another code in $_secondsToWait seconds');
      return;
    }
    Analytics.track(phoneNumber != null
        ? 'Login Verification Screen: loginPhoneNumber'
        : 'Login Verification Screen: loginEmail');
    hideKeyboard();
    Future<bool?> send(Future<void> Function() request) async => !mounted
        ? null
        : run(() => request().then((_) => true),
            progress: 'Sending Verification', failure: 'Failed to send a verification code');
    final sent = await (phoneNumber == null
        ? send(() => AuthService.sendEmailCode(email!))
        : SecurityCheckScreen.before(context,
            (token) => send(() => AuthService.sendPhoneCode(phoneNumber, securityToken: token))));
    if (sent != true) return;
    showMessage(_codeSent ? 'New code has been sent' : 'Code has been sent');
    _startTimer();
    setState(() {
      _phoneNumber = phoneNumber;
      _email = email;
    });
  }

  Future<void> _verify() async {
    final code = _codeController.text.trim();
    if (code.isEmpty) {
      showMessage('Please enter the verification code');
      return;
    }
    final phoneNumber = _phoneNumber;
    Analytics.track(phoneNumber != null
        ? 'Login Verification Screen: verifyPhoneNumber'
        : 'Login Verification Screen: verifyEmail');
    hideKeyboard();
    final user = await run(
      () => phoneNumber != null
          ? AuthService.confirmPhone(phoneNumber, code)
          : AuthService.confirmEmail(_email!, code),
      progress: 'Checking the code',
      failure: 'Verification failed. Please double check the confirmation code.',
    );
    if (user != null) _continue(user);
  }

  void _continue(User user) {
    final venue = _arguments.venue;
    if (venue != null) {
      Navigator.popUntil(context, (route) => route.isFirst);
      BookingScreen.open(context, venue,
          service: _arguments.service, employee: _arguments.employee);
    } else if (!_isLogin) {
      Navigator.pop(context);
    } else if (user.fullName == null || (_email != null && user.phoneNumber == null)) {
      // A new account, to be completed first.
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
          child: Column(
            children: [
              const BackHeader(),
              SizedBox(height: _isLogin ? 50 : 10),
              BusinessLogo(business: Environment().business()),
              SizedBox(height: _isLogin ? 40 : 10),
              if (_codeSent) ..._codeForm() else ..._contactForm(),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _contactForm() {
    final phoneMode = _arguments.mode == VerificationMode.phone;
    return [
      Text(
        _arguments.venue != null
            ? 'Please provide your phone number\nbefore making a booking:'
            : phoneMode
                ? 'Please enter your phone number below:'
                : 'Please enter your email address below',
        style: AppTextStyles.regular,
        textAlign: TextAlign.center,
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 30, 20, 30),
        child: phoneMode
            ? PhoneNumberField(
                initialNumber: _savedPhone,
                decoration: underlinedInput('Phone Number'),
                onChanged: (number) => _enteredPhone = number,
              )
            : TextField(
                controller: _emailController,
                keyboardType: TextInputType.emailAddress,
                decoration: underlinedInput('Email: email@example.com'),
              ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 15),
        child: ActionButton(text: 'Continue', onTap: _sendFirstCode),
      ),
    ];
  }

  List<Widget> _codeForm() {
    const padding = EdgeInsets.fromLTRB(20, 20, 20, 15);
    return [
      Text(
        _phoneNumber != null
            ? 'Please enter the\nSMS verification code below:'
            : 'Please enter the verification\ncode from email below',
        textAlign: TextAlign.center,
        style: AppTextStyles.regular,
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
        child: TextField(
          inputFormatters: [LengthLimitingTextInputFormatter(6)],
          style: AppTextStyles.verification,
          textAlign: TextAlign.center,
          controller: _codeController,
          keyboardType: _email != null ? TextInputType.text : TextInputType.number,
          decoration: underlinedInput(' XXXXXX', hintStyle: AppTextStyles.verification),
        ),
      ),
      Padding(
        padding: padding,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            InkWell(
              onTap: () => _sendCode(phoneNumber: _phoneNumber, email: _email),
              child: Text('Resend Code',
                  style: AppTextStyles.semibold.copyWith(
                      color: _secondsToWait == 0
                          ? Environment().brandColor()
                          : AppColors.darkGray)),
            ),
            if (_secondsToWait != 0)
              Text('00:${'$_secondsToWait'.padLeft(2, '0')}',
                  style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
          ],
        ),
      ),
      Padding(
        padding: padding,
        child: ActionButton(text: _isLogin ? 'Login' : 'Verify', onTap: _verify),
      ),
    ];
  }
}
