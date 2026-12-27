import 'package:flutter/material.dart';

/// Keys that let one tab, or code without a context, reach other navigators.
class NavigationService {
  static final navigatorKey = GlobalKey<NavigatorState>();
  static final navigatorKeyHome = GlobalKey<NavigatorState>();
  static final navigatorKeyBookings = GlobalKey<NavigatorState>();
  static final navigatorKeySettings = GlobalKey<NavigatorState>();

  static const int bookingsTab = 1;

  /// The visible tab of the main screen.
  static final selectedTab = ValueNotifier<int>(0);
}
