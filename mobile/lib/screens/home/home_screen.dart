import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/screens/home/employee_list_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/services_list_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_constants.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/push_notifications.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_button.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/round_icon_button.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/snapping_row.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class HomeScreenArguments {
  final Venue venue;

  /// There is no list of venues to go back to.
  final bool isOnlyVenue;

  HomeScreenArguments(this.venue, {this.isOnlyVenue = false});
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  static const routeName = '/home';

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with ScreenActions, LoadsData {
  late final HomeScreenArguments _arguments = routeArguments();
  List<Service> _services = [];
  List<User> _employees = [];

  Venue get _venue => _arguments.venue;

  @override
  void onReady() {
    _load();
    _createStripeCustomer();
    PushNotifications.register();
  }

  Future<void> _load() {
    Analytics.track('Home Screen Screen: loadServices');
    final businessId = Environment().businessId();
    return load(
      () => (
        Service.getAll(businessId, _venue.id),
        User.getStaff('employee', businessId, venueId: _venue.id),
      ).wait,
      (data) {
        _services = data.$1;
        _employees = data.$2;
      },
    );
  }

  /// Lets the server charge this customer's cards later on.
  Future<void> _createStripeCustomer() async {
    Analytics.track('Home Screen Screen: createStripeCustomer');
    await run(() => User.createStripeCustomer(Environment().businessId()).then((_) => true),
        failure: 'Could not set up card payments');
  }

  void _openService(Service service) {
    Analytics.track('Home Screen Screen: openServiceDetails');
    Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
        arguments: ServiceDetailsScreenArguments(service, _venue));
  }

  void _openServices() {
    Analytics.track('Home Screen Screen: openServicesList');
    Navigator.pushNamed(context, ServicesListScreen.routeName,
        arguments: ServicesListScreenArguments(_venue));
  }

  void _openEmployee(User employee) {
    Analytics.track('Home Screen Screen: openEmployeeDetails');
    Navigator.pushNamed(context, EmployeeDetailsScreen.routeName,
        arguments: EmployeeDetailsScreenArguments(employee, _venue));
  }

  void _openEmployees() {
    Analytics.track('Home Screen Screen: openEmployeeList');
    Navigator.pushNamed(context, EmployeeListScreen.routeName,
        arguments: EmployeeListScreenArguments(_venue));
  }

  void _book() {
    Analytics.track('Home Screen Screen: openBookingScreen');
    BookingScreen.open(context, _venue);
  }

  @override
  Widget build(BuildContext context) {
    final hasContent = _services.isNotEmpty || _employees.isNotEmpty;
    return wrapWithBanner(
      Scaffold(
        body: Stack(
          children: [
            SingleChildScrollView(
              child: Column(
                children: [
                  Padding(
                    padding: _arguments.isOnlyVenue
                        ? EdgeInsets.fromLTRB(25, MediaQuery.paddingOf(context).top + 12, 25, 0)
                        : AppConstants.containerWithBackButtonPadding(context),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Services', style: AppTextStyles.header),
                        RoundIconButton(
                            label: 'Search services',
                            icon: FontAwesomeIcons.magnifyingGlass, onTap: _openServices),
                      ],
                    ),
                  ),
                  const SizedBox(height: 4),
                  if (!hasContent)
                    SizedBox(
                      height: 360,
                      child: ListStatus(
                          status: loadStatus,
                          emptyText: 'This venue has no services yet',
                          onRetry: _load),
                    )
                  else ...[
                    SnappingRow(
                      height: 360,
                      viewportFraction: 0.66,
                      clipBehavior: Clip.none,
                      itemCount: _services.length,
                      itemBuilder: (i, current) => _serviceCard(_services[i], current),
                    ),
                    SectionHeader(
                      'Specialists',
                      style: AppTextStyles.header,
                      padding: const EdgeInsets.fromLTRB(25, 12, 25, 16),
                      action: 'See all',
                      onAction: _openEmployees,
                    ),
                    Padding(
                        padding: const EdgeInsets.only(left: 14),
                        child: SnappingRow(
                          viewportFraction: 0.25,
                          height: 136,
                          itemCount: _employees.length,
                          itemBuilder: (i, _) {
                            final employee = _employees[i];
                            return AvatarCard(
                              imageUrl: employee.imageUrl,
                              initials: employee.initials(),
                              name: employee.fullName ?? '',
                              onTap: () => _openEmployee(employee),
                            );
                          },
                        )),
                  ],
                  Padding(
                    padding: const EdgeInsets.fromLTRB(25, 0, 25, 30),
                    child: BookingButton(text: 'Book a service by date', onTap: _book),
                  ),
                ],
              ),
            ),
            if (!_arguments.isOnlyVenue)
              Padding(
                padding: AppConstants.backButtonPadding(context),
                child: const CustomBackButton(onPicture: true),
              ),
          ],
        ),
      ),
    );
  }

  Widget _serviceCard(Service service, bool current) {
    return Transform.scale(
      scale: current ? 0.96 : 0.94,
      child: Card(
        margin: const EdgeInsets.fromLTRB(20, 10, 0, 10),
        elevation: current ? 14 : 8,
        shadowColor: Colors.black38,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: InkWell(
          onTap: () => _openService(service),
          child: Stack(
            children: [
              ContainerWithImage(imageUrl: service.imageUrl),
              const Positioned.fill(
                  child: DecoratedBox(
                      decoration: BoxDecoration(
                gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Colors.black45],
                    stops: [0.42, 1]),
              ))),
              Positioned(
                left: 24,
                right: 20,
                bottom: 25,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(service.displayName ?? '',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style:
                            AppTextStyles.cardHeader.copyWith(shadows: AppTextStyles.headerShadow)),
                    Text(service.shortDesc(60),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                        style: AppTextStyles.regular.copyWith(
                            color: AppColors.white, shadows: AppTextStyles.regularShadow)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
