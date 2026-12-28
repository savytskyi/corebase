import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_constants.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class CustomBackButton extends StatelessWidget {
  final Color? color;

  /// Sits on a white disc, to stay visible on top of pictures.
  final bool onPicture;

  /// Leaves the screen unless given.
  final VoidCallback? onTap;

  const CustomBackButton({super.key, this.color, this.onPicture = false, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: MaterialLocalizations.of(context).backButtonTooltip,
      child: InkWell(
        onTap: onTap ?? () => Navigator.pop(context),
        child: Container(
          width: 34,
          height: 34,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(17),
            color: onPicture ? AppColors.white : null,
          ),
          child: FaIcon(FontAwesomeIcons.chevronLeft, size: 18, color: color ?? AppColors.ink),
        ),
      ),
    );
  }
}

/// Lets the Back button of Android do what the one on the screen does. [onBack] has to leave
/// the screen. On iOS the swipe back stays, which returns nothing from the screen.
class LeavesWith extends StatelessWidget {
  final VoidCallback onBack;
  final Widget child;

  const LeavesWith({super.key, required this.onBack, required this.child});

  @override
  Widget build(BuildContext context) => PopScope<Object?>(
        canPop: Theme.of(context).platform == TargetPlatform.iOS,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) onBack();
        },
        child: child,
      );
}

/// A compact navigation row with the title beside the back button.
class BackTitleBar extends StatelessWidget {
  final String title;
  final VoidCallback? onBack;

  const BackTitleBar({super.key, required this.title, this.onBack});

  @override
  Widget build(BuildContext context) => Padding(
        padding: AppConstants.backButtonPadding(context).copyWith(
          // Align the chevron with the content gutter while keeping a 44-point target.
          left: MediaQuery.paddingOf(context).left + 8,
          bottom: 8,
        ),
        child: Row(
          children: [
            SizedBox(width: 44, height: 44, child: CustomBackButton(onTap: onBack)),
            const SizedBox(width: 4),
            Expanded(
              child: Semantics(
                header: true,
                child: Text(title, style: AppTextStyles.bold.copyWith(fontSize: 18)),
              ),
            ),
          ],
        ),
      );
}

/// The top of a screen: a back button, with an optional title below.
class BackHeader extends StatelessWidget {
  final String? title;
  final VoidCallback? onBack;
  final String? subtitle;
  final List<Widget> children;

  const BackHeader({super.key, this.title, this.subtitle, this.onBack, this.children = const []});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: AppConstants.backButtonPadding(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // The row stretches the header to the full width.
          Row(children: [CustomBackButton(onTap: onBack)]),
          if (title != null) ...[
            const SizedBox(height: 10),
            Text(title!, style: AppTextStyles.header),
            if (subtitle != null && subtitle!.isNotEmpty)
              Text(subtitle!, style: AppTextStyles.subtitle),
            SizedBox(height: subtitle == null ? 22 : 10),
          ],
          ...children,
        ],
      ),
    );
  }
}
