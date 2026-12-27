import 'package:corebase/models/business.dart';
import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/color.dart';
import 'package:flutter/painting.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// The business this build belongs to, and its branding.
class Environment {
  static final Environment _singleton = Environment._internal();

  factory Environment() => _singleton;

  Environment._internal();

  String packageName = '';

  Future<void> init() async {
    packageName = (await PackageInfo.fromPlatform()).packageName;
  }

  int businessId() => AppConfig.businessId;

  Business? business() => Business.getFromBox(businessId());

  /// The colour the business picked, or the default until it is known.
  Color brandColor() => HexColor.tryParse(business()?.mobileAppColor1) ?? AppColors.defaultBrand;
}
