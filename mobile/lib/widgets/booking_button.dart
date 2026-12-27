import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

/// The white button that starts a booking.
class BookingButton extends StatelessWidget {
  final String text;
  final VoidCallback onTap;

  const BookingButton({super.key, required this.text, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.fromLTRB(15, 15, 15, 17),
        decoration: BoxDecoration(
          color: AppColors.white,
          borderRadius: BorderRadius.circular(14),
          boxShadow: [
            BoxShadow(
              color: AppColors.black.withValues(alpha: 0.1),
              spreadRadius: 0,
              blurRadius: 20,
              offset: const Offset(0, 8),
            ),
          ],
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            FaIcon(FontAwesomeIcons.solidCalendarDays, color: Environment().brandColor(), size: 18),
            Flexible(
              child: Text(text,
                  textAlign: TextAlign.center,
                  style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
            ),
            const Padding(
              padding: EdgeInsets.only(top: 3),
              child: FaIcon(FontAwesomeIcons.chevronRight, color: AppColors.textSubtitle, size: 13),
            ),
          ],
        ),
      ),
    );
  }
}
