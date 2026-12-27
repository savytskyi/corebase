import 'package:corebase/models/business.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/widgets/container_with_image.dart';
import 'package:flutter/material.dart';

class BusinessLogo extends StatelessWidget {
  final Business? business;

  const BusinessLogo({super.key, required this.business});

  static const double _size = 110;

  @override
  Widget build(BuildContext context) {
    final imageUrl = business?.imageUrl;
    if (imageUrl == null) {
      return Image.asset('assets/images/no_portfolio.png', height: _size, width: _size);
    }
    return Container(
      height: _size,
      width: _size,
      decoration: BoxDecoration(shape: BoxShape.circle, color: Environment().brandColor()),
      clipBehavior: Clip.antiAlias,
      child: ContainerWithImage(imageUrl: imageUrl),
    );
  }
}
