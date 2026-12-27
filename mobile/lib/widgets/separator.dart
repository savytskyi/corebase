import 'package:corebase/utils/app_colors.dart';
import 'package:flutter/material.dart';

/// A hairline between rows or sections.
class Separator extends StatelessWidget {
  final EdgeInsets padding;
  final Color color;

  const Separator({
    super.key,
    this.padding = const EdgeInsets.fromLTRB(15, 0, 20, 0),
    this.color = AppColors.separatorGrey,
  });

  @override
  Widget build(BuildContext context) =>
      Padding(padding: padding, child: Container(height: 0.5, color: color));
}
