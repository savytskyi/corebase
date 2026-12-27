import 'dart:async';

import 'package:corebase/models/notification.dart' as app;
import 'package:corebase/screens/notifications/notifications_details.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class NotificationsListScreen extends StatefulWidget {
  const NotificationsListScreen({super.key});
  static const routeName = '/notifications-list';

  @override
  State<NotificationsListScreen> createState() => _NotificationsListScreenState();
}

class _NotificationsListScreenState extends State<NotificationsListScreen>
    with ScreenActions, LoadsData {
  List<app.Notification> _notifications = [];

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Notifications List Screen: loadNotifications');
    return load(
        () => app.Notification.getAll(Environment().businessId()),
        (notifications) => _notifications = notifications
          ..sort((a, b) =>
              (b.createdAt ?? DateTime(0)).compareTo(a.createdAt ?? DateTime(0))));
  }

  void _open(app.Notification notification) {
    Analytics.track('Notifications List Screen: openNotificationDetails');
    unawaited(notification.markAsRead().then((_) {
      if (mounted) setState(() {});
    }).catchError((Object error, StackTrace stack) => Analytics.logCrash(error, stack)));
    Navigator.pushNamed(context, NotificationsDetailsScreen.routeName,
        arguments: NotificationsDetailsScreenArguments(notification));
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: Column(
          children: [
            const BackHeader(title: 'Notifications'),
            Expanded(
              child: _notifications.isEmpty
                  ? ListStatus(
                      status: loadStatus, emptyText: 'No notifications yet', onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: _notifications.length,
                      itemBuilder: (_, i) => _row(_notifications[i]),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _row(app.Notification notification) => InkWell(
        onTap: () => _open(notification),
        child: ListRow(
          title: notification.pushTitle ?? '',
          subtitle: notification.pushMessage ?? '',
          trailing: Row(
            children: [
              if (!notification.isRead) const UnreadDot(),
              const SizedBox(width: 10),
              const FaIcon(FontAwesomeIcons.chevronRight,
                  size: 14, color: AppColors.textSubtitle),
            ],
          ),
        ),
      );
}
