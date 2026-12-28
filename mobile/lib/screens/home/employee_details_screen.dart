import 'package:corebase/models/image.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/booking_screen.dart';
import 'package:corebase/screens/home/portfolio_list_screen.dart';
import 'package:corebase/screens/home/reviews_list_screen.dart';
import 'package:corebase/screens/home/service_details_screen.dart';
import 'package:corebase/screens/home/services_list_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_constants.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/email.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/booking_button.dart';
import 'package:corebase/widgets/cell_review.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/picture_header.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:corebase/widgets/round_icon_button.dart';
import 'package:corebase/widgets/section_header.dart';
import 'package:corebase/widgets/snapping_row.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class EmployeeDetailsScreenArguments {
  final User employee;
  final Venue venue;

  EmployeeDetailsScreenArguments(this.employee, this.venue);
}

class EmployeeDetailsScreen extends StatefulWidget {
  const EmployeeDetailsScreen({super.key});
  static const routeName = '/employee-details';

  @override
  State<EmployeeDetailsScreen> createState() => _EmployeeDetailsScreenState();
}

class _EmployeeDetailsScreenState extends State<EmployeeDetailsScreen>
    with ScreenActions, LoadsData {
  /// Shown until an employee has reviews.
  static const _defaultRating = 4.0;

  late final Venue _venue = routeArguments<EmployeeDetailsScreenArguments>().venue;
  late User _employee = routeArguments<EmployeeDetailsScreenArguments>().employee;
  List<Review> _reviews = [];

  double get _averageRating => _reviews.isEmpty
      ? _defaultRating
      : _reviews.fold(0, (sum, review) => sum + review.rating) / _reviews.length;

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Employee Details Screen: loadUser');
    final id = _employee.id;
    return load(
      () => (User.getById(id), Review.getAll(id, Environment().businessId())).wait,
      (data) {
        _employee = data.$1 ?? _employee;
        _reviews = data.$2;
      },
    );
  }

  void _openServices() {
    Analytics.track('Employee Details Screen: openServicesList');
    Navigator.pushNamed(context, ServicesListScreen.routeName,
        arguments: ServicesListScreenArguments(_venue));
  }

  void _openService(Service service) {
    Analytics.track('Employee Details Screen: openServiceDetails');
    Navigator.pushNamed(context, ServiceDetailsScreen.routeName,
        arguments: ServiceDetailsScreenArguments(service, _venue));
  }

  void _openImages() {
    Analytics.track('Employee Details Screen: openAllImages');
    Navigator.pushNamed(context, PortfolioListScreen.routeName,
        arguments: PortfolioListScreenArguments(_employee));
  }

  void _openReviews() {
    Analytics.track('Employee Details Screen: openAllReviews');
    Navigator.pushNamed(context, ReviewsListScreen.routeName,
        arguments: ReviewsListScreenArguments(_employee));
  }

  void _book() {
    Analytics.track('Employee Details Screen: openBookingScreen');
    BookingScreen.open(context, _venue, employee: _employee);
  }

  Future<void> _sendEmail(String address) async {
    Analytics.track('Employee Details Screen: sendEmail');
    final problem = await composeEmail(
        recipient: address, subject: '', body: 'Hi, ${_employee.fullName ?? ''}');
    if (problem != null) showMessage(problem);
  }

  @override
  Widget build(BuildContext context) {
    final images = _employee.images();
    return wrapWithBanner(
      Scaffold(
        backgroundColor: AppColors.white,
        body: Stack(
          children: [
            CustomScrollView(
              slivers: [
                PictureHeader(
                  height: 400,
                  child: images.isEmpty
                      ? ContainerWithImage(imageUrl: _employee.imageUrl)
                      : PictureGallery(
                          imageUrls: [_employee.imageUrl, for (final i in images) i.imageUrl]),
                ),
                SliverToBoxAdapter(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _summary(),
                      _serviceRow(),
                      _about(),
                      _portfolio(images),
                      ..._reviewList(),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(25, 15, 25, 25),
                        child: BookingButton(
                            text: 'Book ${_employee.fullName ?? 'the specialist'} now!',
                            onTap: _book),
                      ),
                    ],
                  ),
                ),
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

  Widget _summary() {
    final email = _employee.email;
    return Padding(
      padding: const EdgeInsets.fromLTRB(25, 35, 25, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(_employee.fullName ?? '', style: AppTextStyles.header)),
              if (email != null && email.isNotEmpty)
                RoundIconButton(
                    label: 'Email employee',
                    icon: FontAwesomeIcons.solidEnvelope, onTap: () => _sendEmail(email)),
            ],
          ),
          const SizedBox(height: 3),
          Text(_employee.employeeShortDescription ?? '', style: AppTextStyles.subtitle),
          const SizedBox(height: 20),
          RatingStars(rating: _averageRating, size: 38),
        ],
      ),
    );
  }

  Widget _header(String title, {VoidCallback? onSeeAll}) => SectionHeader(
        title,
        style: AppTextStyles.semibold,
        padding: const EdgeInsets.fromLTRB(25, 26, 25, 15),
        action: onSeeAll == null ? null : 'See all',
        onAction: onSeeAll,
      );

  Widget _serviceRow() {
    final services = _employee.services();
    return Column(
      children: [
        _header('Services', onSeeAll: _openServices),
        if (services.isEmpty)
          ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 130),
            child: ListStatus(status: loadStatus, emptyText: 'No services yet...', onRetry: _load),
          )
        else
          SnappingRow(
            itemCount: services.length,
            itemBuilder: (i, _) {
              final service = services[i];
              return AvatarCard(
                imageUrl: service.imageUrl,
                initials: service.initials(),
                name: service.displayName ?? '',
                onTap: () => _openService(service),
              );
            },
          ),
      ],
    );
  }

  Widget _about() {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 25),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('About Me', style: AppTextStyles.semibold),
          const SizedBox(height: 6),
          Text(_employee.employeeLongDescription ?? 'N/A'),
        ],
      ),
    );
  }

  Widget _portfolio(List<ImageObject> images) {
    return Column(
      children: [
        _header('Portfolio', onSeeAll: images.isEmpty ? null : _openImages),
        if (images.isEmpty)
          ListStatus(
              status: loadStatus,
              emptyImage: 'assets/images/no_portfolio.png',
              emptyText: 'No portfolio yet...')
        else
          SnappingRow(
            viewportFraction: 0.35,
            itemCount: images.length,
            itemBuilder: (i, _) => Padding(
              padding: const EdgeInsets.symmetric(horizontal: 5),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(5),
                child: ContainerWithImage(imageUrl: images[i].imageUrl),
              ),
            ),
          ),
      ],
    );
  }

  List<Widget> _reviewList() => [
        _header('Reviews', onSeeAll: _reviews.isEmpty ? null : _openReviews),
        if (_reviews.isEmpty)
          ListStatus(
              status: loadStatus,
              emptyImage: 'assets/images/no_reviews.png',
              emptyText: 'No reviews yet...')
        else
          for (final review in _reviews) CellReview(review: review),
      ];
}
