import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

/// A section title with an optional link on the right, such as "See all".
class SectionHeader extends StatelessWidget {
  final String title;
  final TextStyle? style;
  final EdgeInsets padding;
  final String? action;
  final FaIconData actionIcon;
  final VoidCallback? onAction;

  const SectionHeader(
    this.title, {
    super.key,
    this.style,
    this.padding = const EdgeInsets.fromLTRB(25, 25, 25, 10),
    this.action,
    this.actionIcon = FontAwesomeIcons.chevronRight,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(child: Text(title, style: style ?? AppTextStyles.semibold)),
          if (action != null)
            InkWell(
              onTap: onAction,
              child: Row(
                children: [
                  Text(action!, style: AppTextStyles.subtitle),
                  const SizedBox(width: 4),
                  FaIcon(actionIcon, color: AppColors.textSubtitle, size: 12),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
