import 'package:corebase/models/image.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/screens/authorization/login_verification_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/email_address.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/input_decorations.dart';
import 'package:corebase/widgets/phone_number_field.dart';
import 'package:corebase/widgets/picture_header.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class SignupProfileScreenArguments {
  final User user;

  /// Completing a new account, as opposed to editing the profile.
  final bool createMode;

  SignupProfileScreenArguments(this.user, this.createMode);
}

class SignupProfileScreen extends StatefulWidget {
  const SignupProfileScreen({super.key});
  static const routeName = '/signup-profile';

  @override
  State<SignupProfileScreen> createState() => _SignupProfileScreenState();
}

class _SignupProfileScreenState extends State<SignupProfileScreen> with ScreenActions {
  static const _headerHeight = 350.0;

  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  late final bool _createMode = routeArguments<SignupProfileScreenArguments>().createMode;
  late User _user = routeArguments<SignupProfileScreenArguments>().user;
  String? _enteredPhone;

  // A new account signed up with one of the two and is asked for the other.
  // Fixed by the first build, so that no field vanishes while saving.
  late final bool _askPhone = !(_createMode && _isMissing(_user.email) && _hasPhone);
  late final bool _askEmail = !(_createMode && !_isMissing(_user.email) && !_hasPhone);

  static bool _isMissing(String? value) => value == null || value.isEmpty;

  bool get _hasPhone => !_isMissing(_user.phoneNumber);

  @override
  void onReady() {
    Analytics.track('Signup Profile Screen: build');
    _fillIn();
    if (!_createMode) _loadUser();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    super.dispose();
  }

  void _fillIn() {
    _nameController.text = _user.fullName ?? '';
    _emailController.text = _user.email ?? '';
  }

  Future<void> _loadUser() async {
    final user = await run(() => User.getById(_user.id),
        progress: 'Loading data', failure: 'Failed to download user details');
    if (user == null) return;
    setState(() => _user = user);
    _fillIn();
  }

  Future<void> _changePicture() async {
    Analytics.track('Signup Profile Screen: updateImage');
    if (!Features.fileUploads) {
      showMessage('Pictures can not be uploaded to this server.');
      return;
    }
    final url = await run(() async {
      final file = await ImageObject.pickFromGallery();
      // An empty address stands for a cancelled choice.
      return file == null ? '' : await ImageObject.upload(file);
    }, progress: 'Uploading Image', failure: 'Failed to upload the image');
    if (url == null || url.isEmpty) return;
    if (!mounted) return;
    final draft = User().fromJson(_user.toJson())..imageUrl = url;
    if (await _saveUser(draft) && mounted) showMessage('Saved!');
  }

  Future<void> _submit() async {
    hideKeyboard();
    final phoneNumber = _askPhone ? _enteredPhone : _user.phoneNumber;
    final email = _askEmail ? _emailController.text.trim() : _user.email ?? '';
    final fullName = _nameController.text.trim();
    if (_isMissing(phoneNumber)) {
      showMessage('Please make sure phone number is valid');
      return;
    }
    if (!isValidEmail(email)) {
      showMessage('Please make sure email is valid');
      return;
    }
    if (fullName.isEmpty) {
      showMessage('Please make sure full name is valid');
      return;
    }
    final draft = User().fromJson(_user.toJson())
      ..phoneNumber = phoneNumber
      ..email = email
      ..fullName = fullName;
    if (!await _saveUser(draft) || !mounted) return;
    if (_createMode) {
      Navigator.pushNamedAndRemoveUntil(context, ContainerScreen.routeName, (_) => false);
    } else {
      showMessage('Saved!');
    }
  }

  Future<bool> _saveUser(User draft) async {
    Analytics.track('Signup Profile Screen: updateUser');
    final updated = await run(() => draft.update(Environment().businessId()),
        progress: 'Updating', failure: 'Failed to update user data');
    if (updated == null || !mounted) return false;
    setState(() => _user = updated);
    return true;
  }

  Future<void> _openVerification(VerificationMode mode) async {
    await Navigator.pushNamed(context, LoginVerificationScreen.routeName,
        arguments: LoginVerificationScreenArguments(mode: mode));
    if (mounted && !_createMode) _loadUser();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.white,
      body: Stack(
        children: [
          CustomScrollView(
            slivers: [
              PictureHeader(
                height: _headerHeight,
                child: InkWell(
                  onTap: _changePicture,
                  child: Stack(
                    children: [
                      ContainerWithImage(imageUrl: _user.imageUrl),
                      const Align(
                        alignment: Alignment(0, 0.32),
                        child: FaIcon(FontAwesomeIcons.solidCamera, color: AppColors.white, size: 75),
                      ),
                    ],
                  ),
                ),
              ),
              SliverToBoxAdapter(child: _form()),
            ],
          ),
          const BackHeader(),
        ],
      ),
    );
  }

  Widget _form() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 30, 20, 40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 5),
            child: Text('Welcome', style: AppTextStyles.header),
          ),
          const SizedBox(height: 30),
          Text('Name:', style: AppTextStyles.semibold),
          TextField(
            style: AppTextStyles.registration,
            controller: _nameController,
            textCapitalization: TextCapitalization.words,
            decoration: _decoration('John Smith'),
          ),
          if (_askPhone) ...[
            const SizedBox(height: 20),
            _label('Phone:', VerificationMode.phone,
                verified: !_hasPhone || _user.isPhoneVerified),
            PhoneNumberField(
              initialNumber: _user.phoneNumber,
              decoration: _decoration('Phone Number'),
              onChanged: (number) => _enteredPhone = number,
            ),
          ],
          if (_askEmail) ...[
            const SizedBox(height: 32),
            _label('Email:', VerificationMode.email,
                verified: _isMissing(_user.email) || _user.isEmailVerified),
            TextField(
              style: AppTextStyles.registration,
              controller: _emailController,
              keyboardType: TextInputType.emailAddress,
              decoration: _decoration('email@example.com'),
            ),
          ],
          const SizedBox(height: 32),
          ActionButton(text: _createMode ? 'Next' : 'Update', onTap: _submit),
        ],
      ),
    );
  }

  InputDecoration _decoration(String hint) => underlinedInput(hint,
      hintStyle: AppTextStyles.registration,
      contentPadding: const EdgeInsets.symmetric(vertical: 8));

  Widget _label(String text, VerificationMode mode, {required bool verified}) {
    return Row(
      children: [
        Text(text, style: AppTextStyles.semibold),
        if (!verified) ...[
          const SizedBox(width: 3),
          Text('not verified', style: AppTextStyles.subtitle),
          const Spacer(),
          if (mode == VerificationMode.phone ? Features.sms : Features.email)
            InkWell(
              onTap: () => _openVerification(mode),
              child: Text('Verify',
                  style: AppTextStyles.bold.copyWith(color: Environment().brandColor())),
            ),
        ],
      ],
    );
  }
}
