import 'package:corebase/models/review.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/rating_stars.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:flutter/material.dart';

class CellReview extends StatelessWidget {
  final Review review;

  const CellReview({super.key, required this.review});

  @override
  Widget build(BuildContext context) {
    final customer = review.customer;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(15, 10, 20, 20),
          child: Row(
            children: [
              Avatar(
                  imageUrl: customer?.imageUrl,
                  initials: customer?.initials() ?? '',
                  size: 50,
                  fontSize: 16),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(customer?.fullName ?? '',
                        style: AppTextStyles.subtitle.copyWith(fontSize: 13)),
                    const SizedBox(height: 6),
                    RatingStars(rating: review.rating, size: 16),
                    const SizedBox(height: 12),
                    Text(review.comments ?? '',
                        overflow: TextOverflow.ellipsis,
                        maxLines: 10,
                        style: AppTextStyles.regular.copyWith(fontSize: 13)),
                  ],
                ),
              ),
            ],
          ),
        ),
        const Separator(padding: EdgeInsets.zero),
      ],
    );
  }
}
