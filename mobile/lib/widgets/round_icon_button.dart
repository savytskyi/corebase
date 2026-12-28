import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/environment.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class RoundIconButton extends StatelessWidget {
  final String label;
  final FaIconData icon;
  final VoidCallback onTap;

  const RoundIconButton({super.key, required this.label, required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      child: InkWell(
        onTap: onTap,
        child: Container(
          width: 38,
          height: 38,
          alignment: Alignment.center,
          decoration: BoxDecoration(shape: BoxShape.circle, color: Environment().brandColor()),
          child: FaIcon(icon, size: 18, color: AppColors.white),
        ),
      ),
    );
  }
}
