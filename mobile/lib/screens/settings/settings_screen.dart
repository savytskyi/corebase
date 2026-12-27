import 'dart:io' show Platform;

import 'package:corebase/app.dart';
import 'package:corebase/requests/auth_service.dart';
import 'package:corebase/screens/chat/chat_list.dart';
import 'package:corebase/screens/notifications/notifications_list.dart';
import 'package:corebase/screens/settings/faq_screen.dart';
import 'package:corebase/screens/settings/legal_document_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/email.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/confirm_dialog.dart';
import 'package:corebase/widgets/current_user_builder.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> with ScreenActions {
  void _open(String routeName, [Object? arguments]) =>
      Navigator.pushNamed(context, routeName, arguments: arguments);

  Future<void> _contactSupport() async {
    Analytics.track('Settings Screen: openSupport');
    final userId = await Session.userId();
    final problem = await composeEmail(
      recipient: AppConfig.supportEmail,
      subject: 'Mobile app support',
      body: 'Hello, \n\n\n\n\nTechnical Data:\nUser ID: ${userId ?? 0}'
          '\nBusiness ID: ${Environment().businessId()}'
          '\nPlatform: ${Platform.isIOS ? 'iOS' : 'Android'}'
          '\nBundle ID: ${Environment().packageName}',
    );
    if (problem != null) showMessage(problem);
  }

  Future<void> _logout() => _signOut(progress: 'Logging out');

  Future<void> _signOut({required String progress, bool notifyServer = true}) async {
    await run(() async {
      await AuthService.signOut(notifyServer: notifyServer);
      return true;
    }, progress: progress, failure: 'Failed to log out');
    openLoginScreen();
  }

  Future<void> _removeAccount() async {
    final confirmed = await confirm(
      context,
      title: 'Remove Account',
      message: 'Your upcoming bookings will be cancelled, and what you paid by card for them is '
          'refunded. Your login information and payment options are removed.'
          '\n\nAre you sure?',
      action: 'Remove Account',
    );
    if (!confirmed || !mounted) return;
    final removed = await run(() async {
      final user = await Session.currentUser();
      if (user == null) return null;
      await user.remove();
      return true;
    },
        progress: 'Removing data',
        failure: 'Something went wrong. Please restart the app and try again');
    if (removed == true) await _signOut(progress: 'Removing data', notifyServer: false);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: SafeArea(
          child: ColoredBox(
            color: AppColors.backgroundLight,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  color: AppColors.white,
                  padding: const EdgeInsets.fromLTRB(25, 10, 25, 35),
                  child: Text('Settings', style: AppTextStyles.header),
                ),
                Expanded(
                  child: CurrentUserBuilder(
                    builder: (user) => ListView(
                      padding: EdgeInsets.zero,
                      children: [
                        _row('Your Cards',
                            () => _open(YourCardsScreen.routeName, YourCardsScreenArguments(false))),
                        _row('Messaging', () => _open(ChatListScreen.routeName),
                            badge: (user?.unreadRooms ?? 0) > 0),
                        _row('Notifications', () => _open(NotificationsListScreen.routeName),
                            badge: (user?.unreadNotifications ?? 0) > 0),
                        const SizedBox(height: 50),
                        _row('About', () => _open(LegalDocumentScreen.aboutRoute)),
                        _row('Terms of Service', () => _open(LegalDocumentScreen.termsRoute)),
                        _row('Privacy Policy', () => _open(LegalDocumentScreen.privacyRoute)),
                        _row('FAQ', () => _open(FAQScreen.routeName)),
                        if (AppConfig.supportEmail.isNotEmpty) _row('Support', _contactSupport),
                        const SizedBox(height: 50),
                        _row('Logout', _logout, arrow: false),
                        _row('Remove Account', _removeAccount, arrow: false, color: AppColors.red),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _row(String title, VoidCallback onTap,
      {bool badge = false, bool arrow = true, Color? color}) {
    return Material(
      color: AppColors.white,
      child: InkWell(
        onTap: onTap,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(25, 15, 25, 15),
              child: Row(
                children: [
                  Text(title, style: AppTextStyles.regular.copyWith(fontSize: 15, color: color)),
                  const Spacer(),
                  if (badge) const UnreadDot(color: Colors.redAccent),
                  const SizedBox(width: 10),
                  if (arrow)
                    const FaIcon(FontAwesomeIcons.chevronRight,
                        size: 14, color: AppColors.textSubtitle),
                ],
              ),
            ),
            const Separator(padding: EdgeInsets.symmetric(horizontal: 15)),
          ],
        ),
      ),
    );
  }
}
