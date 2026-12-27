import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class SecondaryButton extends StatelessWidget {
  final String text;
  final FaIconData icon;
  final VoidCallback onTap;

  const SecondaryButton({super.key, required this.text, required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      hoverColor: AppColors.lightRed,
      child: Container(
        padding: const EdgeInsets.fromLTRB(15, 11, 15, 11),
        decoration: BoxDecoration(
          color: AppColors.white,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: AppColors.black, width: 0.5),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            FaIcon(icon),
            const SizedBox(width: 10),
            Text(text, style: AppTextStyles.semibold),
          ],
        ),
      ),
    );
  }
}
