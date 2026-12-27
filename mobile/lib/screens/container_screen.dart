import 'package:corebase/models/business.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/routes.dart';
import 'package:corebase/screens/home/venues_list_screen.dart';
import 'package:corebase/screens/settings/bookings_screen.dart';
import 'package:corebase/screens/settings/settings_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/navigation_service.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/current_user_builder.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';

/// The signed-in part of the app: three tabs, each with its own navigator.
class ContainerScreen extends StatefulWidget {
  const ContainerScreen({super.key});
  static const routeName = '/container';

  @override
  State<ContainerScreen> createState() => _ContainerScreenState();
}

class _ContainerScreenState extends State<ContainerScreen> {
  static final _navigatorKeys = [
    NavigationService.navigatorKeyHome,
    NavigationService.navigatorKeyBookings,
    NavigationService.navigatorKeySettings,
  ];

  late final _tabs = [
    TabNavigator(navigatorKey: _navigatorKeys[0], home: const VenuesListScreen()),
    TabNavigator(navigatorKey: _navigatorKeys[1], home: const BookingsScreen()),
    TabNavigator(navigatorKey: _navigatorKeys[2], home: const SettingsScreen()),
  ];

  @override
  void initState() {
    super.initState();
    NavigationService.selectedTab.value = 0;
    final businessId = Environment().businessId();
    _inBackground(Analytics.identify);
    // Refreshes the unread counters shown by CurrentUserBuilder.
    _inBackground(() => User.getMe(businessId));
    _inBackground(() async {
      await Business.getById(businessId, mainDetailsOnly: true);
      // Applies changed branding.
      if (mounted) setState(() {});
    });
  }

  /// None of this is worth interrupting the user for when it fails.
  Future<void> _inBackground(Future<void> Function() task) async {
    try {
      await task();
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
    }
  }

  void _onTap(int index) {
    final selected = NavigationService.selectedTab;
    if (selected.value == index) {
      _navigatorKeys[index].currentState?.popUntil((route) => route.isFirst);
    } else {
      selected.value = index;
    }
  }

  /// The Back button of Android reaches the navigator around the tabs only, which has
  /// nowhere to go back to. It is the visible tab that goes back; its first screen
  /// leaves the app.
  Future<void> _onBack() async {
    if (ScreenActions.isBlocked) return;
    final tab = _navigatorKeys[NavigationService.selectedTab.value].currentState;
    if (tab == null || !await tab.maybePop()) await SystemNavigator.pop();
  }

  BottomNavigationBarItem _item(String icon, {bool badge = false}) => BottomNavigationBarItem(
        label: '',
        icon: Stack(
          children: [
            ImageIcon(AssetImage('assets/images/tab_$icon.png')),
            if (badge)
              const Positioned(
                top: 0,
                right: 0,
                child: Icon(Icons.brightness_1, size: 10, color: Colors.redAccent),
              ),
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBack();
      },
      child: _tabsScreen(),
    );
  }

  Widget _tabsScreen() {
    return ValueListenableBuilder<int>(
      valueListenable: NavigationService.selectedTab,
      builder: (context, index, _) => Scaffold(
        body: ProgressHUD(child: IndexedStack(index: index, children: _tabs)),
        bottomNavigationBar: CurrentUserBuilder(
          builder: (user) => Container(
              decoration: const BoxDecoration(
                border: Border(top: BorderSide(color: AppColors.separatorGrey, width: 0.5)),
              ),
              child: BottomNavigationBar(
                backgroundColor: AppColors.white,
                elevation: 0,
                onTap: _onTap,
                currentIndex: index,
                showSelectedLabels: false,
                showUnselectedLabels: false,
                unselectedItemColor: const Color(0xffcccccc),
                selectedItemColor: Environment().brandColor(),
                items: [
                  _item('home'),
                  _item('profile'),
                  _item('settings',
                      badge: user != null && user.unreadRooms + user.unreadNotifications > 0),
                ],
              )),
        ),
      ),
    );
  }
}
