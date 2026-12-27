import 'package:corebase/models/review.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/cell_review.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';

class ReviewsListScreenArguments {
  final User employee;

  ReviewsListScreenArguments(this.employee);
}

class ReviewsListScreen extends StatefulWidget {
  const ReviewsListScreen({super.key});
  static const routeName = '/reviews-list';

  @override
  State<ReviewsListScreen> createState() => _ReviewsListScreenState();
}

class _ReviewsListScreenState extends State<ReviewsListScreen> with ScreenActions, LoadsData {
  List<Review> _reviews = [];

  @override
  void onReady() => _load();

  Future<void> _load() {
    Analytics.track('Reviews List Screen: loadReviews');
    final employee = routeArguments<ReviewsListScreenArguments>().employee;
    return load(() => Review.getAll(employee.id, Environment().businessId()),
        (reviews) => _reviews = reviews);
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const BackHeader(title: 'Reviews'),
            Expanded(
              child: _reviews.isEmpty
                  ? ListStatus(
                      status: loadStatus,
                      emptyImage: 'assets/images/no_reviews.png',
                      emptyText: 'No reviews yet...',
                      onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: _reviews.length,
                      itemBuilder: (_, i) => CellReview(review: _reviews[i]),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
