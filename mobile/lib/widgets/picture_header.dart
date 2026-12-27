import 'package:corebase/utils/app_colors.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:dots_indicator/dots_indicator.dart';
import 'package:flutter/material.dart';

/// Pictures across the top of a screen, collapsing as it is scrolled.
class PictureHeader extends StatelessWidget {
  final double height;
  final Widget child;

  const PictureHeader({super.key, required this.height, required this.child});

  @override
  Widget build(BuildContext context) =>
      SliverPersistentHeader(delegate: _PictureHeaderDelegate(child, height));
}

class _PictureHeaderDelegate extends SliverPersistentHeaderDelegate {
  final Widget child;
  final double height;

  _PictureHeaderDelegate(this.child, this.height);

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) =>
      SizedBox.expand(child: child);

  @override
  double get maxExtent => height;

  @override
  double get minExtent => 84;

  @override
  bool shouldRebuild(_PictureHeaderDelegate oldDelegate) =>
      oldDelegate.child != child || oldDelegate.height != height;
}

/// Swipeable pictures with a dot for each.
class PictureGallery extends StatefulWidget {
  final List<String?> imageUrls;

  const PictureGallery({super.key, required this.imageUrls});

  @override
  State<PictureGallery> createState() => _PictureGalleryState();
}

class _PictureGalleryState extends State<PictureGallery> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final urls = widget.imageUrls;
    if (urls.isEmpty) return const ContainerWithImage();
    return Stack(
      alignment: Alignment.bottomCenter,
      children: [
        if (urls.length == 1)
          ContainerWithImage(imageUrl: urls.single)
        else
          PageView.builder(
            itemCount: urls.length,
            onPageChanged: (index) => setState(() => _index = index),
            itemBuilder: (_, index) => ContainerWithImage(imageUrl: urls[index]),
          ),
        _indicator(urls.length, _index.clamp(0, urls.length - 1).toDouble()),
      ],
    );
  }

  Widget _indicator(int count, double position) => Padding(
        padding: const EdgeInsets.only(bottom: 30),
        child: DotsIndicator(
          dotsCount: count,
          position: position,
          decorator: DotsDecorator(
            shape: const Border(),
            size: const Size.square(9.0),
            activeSize: const Size.square(12.0),
            activeShape: const Border(),
            spacing: const EdgeInsets.all(3.0),
            color: AppColors.white.withValues(alpha: 0.5),
            activeColor: AppColors.white,
          ),
        ),
      );
}
