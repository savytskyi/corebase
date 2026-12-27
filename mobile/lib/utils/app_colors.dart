import 'package:flutter/material.dart';

class AppColors {
  /// Used until the colour of the business is known.
  static const Color defaultBrand = Color.fromRGBO(232, 30, 98, 1);

  static ThemeData get theme => ThemeData(
        scaffoldBackgroundColor: white,
        colorScheme: ColorScheme.fromSeed(seedColor: defaultBrand).copyWith(
          primary: defaultBrand,
          surface: white,
          surfaceTint: transparent,
        ),
        dividerColor: separatorGrey,
        fontFamily: 'Montserrat',
      );

  static const Color ink = Color(0xff363636);
  static const Color textSubtitle = Colors.grey;
  static const Color calendarBackground = Color.fromRGBO(60, 60, 60, 1);
  static const Color separatorGrey = Color.fromRGBO(230, 230, 230, 1);
  static const Color backgroundLight = Color.fromRGBO(248, 248, 248, 1);
  static const Color lightRed = Color.fromRGBO(220, 150, 150, 1);
  static const Color red = Colors.red;
  static const Color white = Colors.white;
  static const Color darkWhite = Colors.white70;
  static const Color almostWhite = Color.fromRGBO(210, 210, 210, 1);
  static const Color black = Colors.black;
  static const Color lightBlack = Colors.black87;
  static const Color darkGray = Colors.black12;
  static const Color blueGray = Colors.blueGrey;
  static const Color transparent = Colors.transparent;
}
