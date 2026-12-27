import 'package:corebase/models/booking.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/utils/session.dart';
import 'package:corebase/widgets/action_button.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/input_decorations.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:flutter/material.dart';

class RateScreenArguments {
  final Booking booking;

  RateScreenArguments(this.booking);
}

class RateScreen extends StatefulWidget {
  const RateScreen({super.key});
  static const routeName = '/rate';

  @override
  State<RateScreen> createState() => _RateScreenState();
}

class _RateScreenState extends State<RateScreen> with ScreenActions {
  static const _ratingTexts = ['Bad!', 'Could be better', 'Fine', 'Good!', 'Awesome!'];

  final _commentController = TextEditingController();
  int _rating = 5;

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    Analytics.track('Review Screen: onSend');
    hideKeyboard();
    final booking = routeArguments<RateScreenArguments>().booking;
    final review = await run(() async {
      final userId = await Session.userId();
      final employeeId = booking.employeeId();
      final serviceId = booking.serviceId();
      if (userId == null || employeeId == null || serviceId == null) return null;
      return Review(
        businessId: booking.businessId,
        venueId: booking.venueId,
        serviceId: serviceId,
        bookingId: booking.id,
        employeeId: employeeId,
        customerId: userId,
        rating: _rating,
        comments: _commentController.text,
      ).post();
    },
        progress: 'Sending the review',
        failure: 'Failed to upload the review to the server');
    if (review != null && mounted) Navigator.popUntil(context, (route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: GestureDetector(
          behavior: HitTestBehavior.translucent,
          onTap: hideKeyboard,
          child: SingleChildScrollView(
            child: BackHeader(
              children: [
                const SizedBox(height: 12),
                Center(child: Text('Rate Service and Employee', style: AppTextStyles.header)),
                const SizedBox(height: 60),
                Center(
                  child: Text(_ratingTexts[_rating - 1],
                      style: AppTextStyles.subtitle.copyWith(fontSize: 16)),
                ),
                const SizedBox(height: 8),
                Center(
                  child: RatingStars(
                    rating: _rating,
                    size: 40,
                    onChange: (rating) => setState(() => _rating = rating),
                  ),
                ),
                const SizedBox(height: 32),
                TextField(
                  maxLines: null,
                  minLines: 3,
                  textAlign: TextAlign.center,
                  controller: _commentController,
                  decoration: roundedInput('Leave a comment?'),
                ),
                const SizedBox(height: 64),
                ActionButton(text: 'Send', onTap: _send),
                const SizedBox(height: 22),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
