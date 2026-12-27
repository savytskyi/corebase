import 'package:corebase/models/notification.dart' as app;
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:flutter/material.dart';

class NotificationsDetailsScreenArguments {
  final app.Notification notification;

  NotificationsDetailsScreenArguments(this.notification);
}

class NotificationsDetailsScreen extends StatefulWidget {
  const NotificationsDetailsScreen({super.key});
  static const routeName = '/notification-details';

  @override
  State<NotificationsDetailsScreen> createState() => _NotificationsDetailsScreenState();
}

class _NotificationsDetailsScreenState extends State<NotificationsDetailsScreen>
    with ScreenActions {
  late app.Notification _notification =
      routeArguments<NotificationsDetailsScreenArguments>().notification;

  @override
  Future<void> onReady() async {
    Analytics.track('Notification Details Screen: loadNotification');
    final notification = await run(() => app.Notification.getById(_notification.id),
        failure: 'Failed to download the notification');
    if (notification != null) setState(() => _notification = notification);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: SingleChildScrollView(
          child: BackHeader(
            title: _notification.emailSubject ?? '',
            children: [
              Text(_notification.emailBody ?? '', style: AppTextStyles.regular),
              const SizedBox(height: 22),
            ],
          ),
        ),
      ),
    );
  }
}
