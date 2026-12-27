import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:flutter/material.dart';

/// A white field with rounded corners.
InputDecoration roundedInput(String hint, {double radius = 22}) => InputDecoration(
      hintText: hint,
      hintStyle: AppTextStyles.textFieldHint,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(radius),
        borderSide: const BorderSide(color: AppColors.almostWhite, width: 0),
      ),
      filled: true,
      contentPadding: const EdgeInsets.all(16),
      fillColor: AppColors.white,
    );

/// A field that is only underlined, in the brand colour while it is edited.
InputDecoration underlinedInput(
  String hint, {
  TextStyle hintStyle = AppTextStyles.textFieldHint,
  EdgeInsets contentPadding = const EdgeInsets.all(16),
}) =>
    InputDecoration(
      hintText: hint,
      hintStyle: hintStyle,
      enabledBorder:
          const UnderlineInputBorder(borderSide: BorderSide(color: AppColors.textSubtitle)),
      focusedBorder:
          UnderlineInputBorder(borderSide: BorderSide(color: Environment().brandColor())),
      contentPadding: contentPadding,
    );
