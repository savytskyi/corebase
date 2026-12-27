import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class WarningText extends StatelessWidget {
  final String text;

  const WarningText(this.text, {super.key});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const FaIcon(FontAwesomeIcons.circleExclamation, color: AppColors.red, size: 16),
        const SizedBox(width: 6),
        Flexible(
          child: Text(text,
              style: AppTextStyles.subtitle.copyWith(
                  fontSize: 13, color: AppColors.red, fontWeight: FontWeight.w700)),
        ),
      ],
    );
  }
}
