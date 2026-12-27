import 'package:corebase/models/image.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/employee_details_screen.dart';
import 'package:corebase/screens/home/employee_list_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_constants.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_button.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/picture_header.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/snapping_row.dart';
import 'package:flutter/material.dart';

class ServiceDetailsScreenArguments {
  final Service service;
  final Venue venue;

  /// Opened in the middle of a booking, so without a button to start one.
  final bool bookingMode;

  ServiceDetailsScreenArguments(this.service, this.venue, {this.bookingMode = false});
}

class ServiceDetailsScreen extends StatefulWidget {
  const ServiceDetailsScreen({super.key});
  static const routeName = '/service-details';

  @override
  State<ServiceDetailsScreen> createState() => _ServiceDetailsScreenState();
}

class _ServiceDetailsScreenState extends State<ServiceDetailsScreen>
    with ScreenActions, LoadsData {
  late final ServiceDetailsScreenArguments _arguments = routeArguments();
  late Service _service = _arguments.service;
  List<User> _employees = [];
  List<ImageObject> _images = [];

  @override
  void onReady() {
    _load();
    _loadImages();
  }

  Future<void> _load() {
    Analytics.track('Service Details Screen: loadService');
    return load(() => Service.getById(_arguments.service.id), (service) {
      _service = service;
      _employees = service.employees();
    });
  }

  Future<void> _loadImages() async {
    final images = await run(() => ImageObject.getForService(_arguments.service.id),
        failure: 'Failed to download service images');
    if (images != null) setState(() => _images = images);
  }

  void _openEmployee(User employee) {
    Analytics.track('Service Details Screen: openEmployeeDetails');
    Navigator.pushNamed(context, EmployeeDetailsScreen.routeName,
        arguments: EmployeeDetailsScreenArguments(employee, _arguments.venue));
  }

  void _openEmployees() {
    Analytics.track('Service Details Screen: openEmployeeList');
    Navigator.pushNamed(context, EmployeeListScreen.routeName,
        arguments: EmployeeListScreenArguments(_arguments.venue));
  }

  void _book() {
    Analytics.track('Service Details Screen: openBookingScreen');
    BookingScreen.open(context, _arguments.venue, service: _service);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        backgroundColor: AppColors.white,
        body: Stack(
          children: [
            CustomScrollView(
              slivers: [
                PictureHeader(
                  height: 400,
                  child: PictureGallery(imageUrls: [for (final i in _images) i.imageUrl]),
                ),
                SliverToBoxAdapter(child: _details()),
              ],
            ),
            Padding(
              padding: AppConstants.backButtonPadding(context),
              child: const CustomBackButton(onPicture: true),
            ),
          ],
        ),
      ),
    );
  }

  Widget _details() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(25, 35, 25, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(_service.displayName ?? '', style: AppTextStyles.header),
              const SizedBox(height: 3),
              Text(_service.description ?? '',
                  style: AppTextStyles.subtitle, overflow: TextOverflow.ellipsis, maxLines: 10),
              const SizedBox(height: 6),
              _fact('Price: ', Environment().business()?.priceOf(_service) ?? ''),
              const SizedBox(height: 6),
              _fact('Duration: ', '${_service.durationInMinutes} min'),
            ],
          ),
        ),
        SectionHeader('Specialists',
            style: AppTextStyles.semibold,
            padding: const EdgeInsets.fromLTRB(25, 24, 25, 15),
            action: 'See all',
            onAction: _openEmployees),
        if (_employees.isEmpty)
          ListStatus(
              status: loadStatus, emptyText: 'Nobody offers this service yet', onRetry: _load)
        else
          SnappingRow(
            itemCount: _employees.length,
            itemBuilder: (i, _) {
              final employee = _employees[i];
              return AvatarCard(
                imageUrl: employee.imageUrl,
                initials: employee.initials(),
                name: employee.fullName ?? '',
                labelSpacing: 8,
                onTap: () => _openEmployee(employee),
              );
            },
          ),
        if (!_arguments.bookingMode)
          Padding(
            padding: const EdgeInsets.fromLTRB(25, 35, 25, 45),
            child: BookingButton(
                text: 'Book ${_service.displayName ?? 'the service'} now!', onTap: _book),
          ),
      ],
    );
  }

  Widget _fact(String name, String value) => Row(
        children: [
          Text(name, style: AppTextStyles.bold),
          Text(value, style: AppTextStyles.regular),
        ],
      );
}
