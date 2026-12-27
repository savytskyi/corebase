import 'dart:io';

import 'package:corebase/utils/app_colors.dart';
import 'package:flutter/material.dart';

class AppTextStyles {
  static const String _font = 'Montserrat';

  static const TextStyle registration = TextStyle(letterSpacing: 0.0, fontSize: 16);
  static const TextStyle verification = TextStyle(letterSpacing: 26.0, fontSize: 26);
  static const TextStyle textFieldHint = TextStyle(fontSize: 16);
  static const TextStyle redRegular = TextStyle(color: AppColors.red);
  static const TextStyle searchField =
      TextStyle(fontSize: 26, fontFamily: _font, fontWeight: FontWeight.w800);

  static final TextStyle subtitle = TextStyle(
      color: AppColors.textSubtitle, fontSize: Platform.isIOS ? 14 : 12, fontFamily: _font);
  static final TextStyle regular = _black(ios: 16, weight: FontWeight.w400);
  static final TextStyle semibold = _black(ios: 16, weight: FontWeight.w600);
  static final TextStyle bold = _black(ios: 16, weight: FontWeight.w900);
  static final TextStyle header = _black(ios: 30, weight: FontWeight.w900);
  static final TextStyle cardHeader =
      _black(ios: 30, weight: FontWeight.w700).copyWith(color: AppColors.white);

  /// iOS text is two points larger than on other platforms.
  static TextStyle _black({required double ios, required FontWeight weight}) => TextStyle(
      color: AppColors.ink,
      fontSize: Platform.isIOS ? ios : ios - 2,
      fontWeight: weight,
      fontFamily: _font);

  static const List<Shadow> headerShadow = [
    Shadow(offset: Offset(0, 1), blurRadius: 5, color: Colors.black38),
  ];
  static const List<Shadow> regularShadow = [
    Shadow(offset: Offset(0, 1), blurRadius: 3, color: Colors.black54),
  ];
}
