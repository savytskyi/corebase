import 'package:corebase/screens/authorization/login_screen.dart';
import 'package:corebase/screens/authorization/login_verification_screen.dart';
import 'package:corebase/screens/authorization/signup_profile_screen.dart';
import 'package:corebase/screens/chat/chat_list.dart';
import 'package:corebase/screens/chat/chat_screen.dart';
import 'package:corebase/screens/container_screen.dart';
import 'package:corebase/screens/home/booking_calendar_screen.dart';
import 'package:corebase/screens/home/booking_confirmation_screen.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/booking_successful_screen.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/screens/home/employee_list_screen.dart';
import 'package:corebase/screens/home/home_screen.dart';
import 'package:corebase/screens/home/portfolio_list_screen.dart';
import 'package:corebase/screens/home/rate_screen.dart';
import 'package:corebase/screens/home/reviews_list_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/services_list_screen.dart';
import 'package:corebase/screens/home/view_booking_screen.dart';
import 'package:corebase/screens/notifications/notifications_details.dart';
import 'package:corebase/screens/notifications/notifications_list.dart';
import 'package:corebase/screens/settings/add_card_screen.dart';
import 'package:corebase/screens/settings/faq_screen.dart';
import 'package:corebase/screens/settings/legal_document_screen.dart';
import 'package:corebase/screens/settings/your_cards_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';

/// Screens outside of the tabs.
final Map<String, WidgetBuilder> rootRoutes = {
  LoginScreen.routeName: (_) => _withProgress(const LoginScreen()),
  LoginVerificationScreen.routeName: (_) => _withProgress(const LoginVerificationScreen()),
  SignupProfileScreen.routeName: (_) => _withProgress(const SignupProfileScreen()),
  ContainerScreen.routeName: (_) => const ContainerScreen(),
  LegalDocumentScreen.termsRoute: (_) => const LegalDocumentScreen.terms(),
  LegalDocumentScreen.privacyRoute: (_) => const LegalDocumentScreen.privacy(),
};

/// The tabs share the overlay of ContainerScreen; other screens bring their own.
Widget _withProgress(Widget screen) => Material(child: ProgressHUD(child: screen));

final Map<String, WidgetBuilder> _tabRoutes = {
  LoginVerificationScreen.routeName: (_) => const LoginVerificationScreen(),
  SignupProfileScreen.routeName: (_) => const SignupProfileScreen(),
  HomeScreen.routeName: (_) => const HomeScreen(),
  BookingScreen.routeName: (_) => const BookingScreen(),
  BookingCalendarScreen.routeName: (_) => const BookingCalendarScreen(),
  BookingConfirmationScreen.routeName: (_) => const BookingConfirmationScreen(),
  BookingSuccessfulScreen.routeName: (_) => const BookingSuccessfulScreen(),
  ViewBookingScreen.routeName: (_) => const ViewBookingScreen(),
  RateScreen.routeName: (_) => const RateScreen(),
  EmployeeDetailsScreen.routeName: (_) => const EmployeeDetailsScreen(),
  EmployeeListScreen.routeName: (_) => const EmployeeListScreen(),
  ServiceDetailsScreen.routeName: (_) => const ServiceDetailsScreen(),
  ServicesListScreen.routeName: (_) => const ServicesListScreen(),
  PortfolioListScreen.routeName: (_) => const PortfolioListScreen(),
  ReviewsListScreen.routeName: (_) => const ReviewsListScreen(),
  YourCardsScreen.routeName: (_) => const YourCardsScreen(),
  AddCardScreen.routeName: (_) => const AddCardScreen(),
  FAQScreen.routeName: (_) => const FAQScreen(),
  LegalDocumentScreen.aboutRoute: (_) => const LegalDocumentScreen.about(),
  LegalDocumentScreen.termsRoute: (_) => const LegalDocumentScreen.terms(),
  LegalDocumentScreen.privacyRoute: (_) => const LegalDocumentScreen.privacy(),
  ChatListScreen.routeName: (_) => const ChatListScreen(),
  ChatScreen.routeName: (_) => const ChatScreen(),
  NotificationsListScreen.routeName: (_) => const NotificationsListScreen(),
  NotificationsDetailsScreen.routeName: (_) => const NotificationsDetailsScreen(),
};

/// One tab with its own history, starting at [home].
class TabNavigator extends StatelessWidget {
  final GlobalKey<NavigatorState> navigatorKey;
  final Widget home;

  const TabNavigator({super.key, required this.navigatorKey, required this.home});

  @override
  Widget build(BuildContext context) => Navigator(
        key: navigatorKey,
        onGenerateRoute: (settings) => MaterialPageRoute(
          settings: settings,
          builder: _tabRoutes[settings.name] ?? (_) => home,
        ),
      );
}
