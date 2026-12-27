import 'package:flutter/widgets.dart';

class AppConstants {
  static EdgeInsets backButtonPadding(BuildContext context) {
    final safeArea = MediaQuery.paddingOf(context);
    return EdgeInsets.fromLTRB(safeArea.left + 25, safeArea.top, safeArea.right + 25, 0);
  }

  static EdgeInsets containerWithBackButtonPadding(BuildContext context) {
    final padding = backButtonPadding(context);
    return padding.copyWith(top: padding.top + 40);
  }
}
