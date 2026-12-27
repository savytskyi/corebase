import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

/// A round picture with initials when no image is available.
class Avatar extends StatelessWidget {
  final String? imageUrl;
  final String initials;
  final double size;
  final double? fontSize;

  const Avatar({super.key, this.imageUrl, this.initials = '', this.size = 60, this.fontSize});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(shape: BoxShape.circle),
      clipBehavior: Clip.antiAlias,
      child: ContainerWithImage(
        imageUrl: imageUrl,
        placeholderChild: Center(
          child: Text(
            initials,
            style: AppTextStyles.cardHeader.copyWith(
              fontSize: fontSize ?? size * 0.35,
              shadows: const [Shadow(color: Colors.black26, blurRadius: 5)],
            ),
          ),
        ),
      ),
    );
  }
}

/// An avatar with a name below, used in a [SnappingRow].
class AvatarCard extends StatelessWidget {
  final String? imageUrl;
  final String initials;
  final String name;
  final bool selected;
  final double labelSpacing;
  final VoidCallback onTap;

  const AvatarCard({
    super.key,
    this.imageUrl,
    required this.initials,
    required this.name,
    this.selected = false,
    this.labelSpacing = 4,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Column(
        children: [
          SizedBox(
            width: 80,
            height: 80,
            child: Stack(
              children: [
                Avatar(imageUrl: imageUrl, initials: initials, size: 80),
                if (selected)
                  Positioned(
                    top: 0,
                    right: 6,
                    child: Container(
                      padding: const EdgeInsets.all(3),
                      decoration:
                          const BoxDecoration(shape: BoxShape.circle, color: AppColors.white),
                      child: FaIcon(FontAwesomeIcons.check,
                          color: Environment().brandColor(), size: 16),
                    ),
                  ),
              ],
            ),
          ),
          SizedBox(height: labelSpacing),
          Expanded(
            child: Text(name,
                style: AppTextStyles.subtitle,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                maxLines: 2),
          ),
        ],
      ),
    );
  }
}
