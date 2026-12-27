import 'package:corebase/utils/app_config.dart';
import 'package:flutter/material.dart';

/// Adds a corner ribbon to builds with an environment label, such as staging.
Widget wrapWithBanner(Widget child) {
  if (AppConfig.environmentLabel.isEmpty) return child;
  return Banner(
    location: BannerLocation.topStart,
    message: AppConfig.environmentLabel,
    color: Colors.red.withValues(alpha: 0.6),
    textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.0, letterSpacing: 1.0),
    textDirection: TextDirection.ltr,
    child: child,
  );
}
