import 'package:corebase/utils/color.dart';
import 'package:corebase/utils/environment.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class RatingStars extends StatelessWidget {
  final num rating;
  final double size;

  /// Makes the stars tappable.
  final ValueChanged<int>? onChange;

  const RatingStars({super.key, required this.rating, this.size = 10, this.onChange});

  /// The largest star that is drawn, however large its tap area.
  static const double _maxStar = 28;

  @override
  Widget build(BuildContext context) {
    final color = HexColor.tryParse(Environment().business()?.mobileAppColor1);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [for (int i = 1; i <= 5; i++) _star(i, color)],
    );
  }

  Widget _star(int index, Color? color) {
    final filled = index <= rating;
    return InkWell(
      onTap: onChange == null ? null : () => onChange!(index),
      child: Container(
        margin: const EdgeInsets.fromLTRB(0, 3, 6, 3),
        height: size,
        width: size,
        child: color == null
            ? Image.asset('assets/images/star_${filled ? 'filled' : 'empty'}.png')
            : FaIcon(filled ? FontAwesomeIcons.solidStar : FontAwesomeIcons.star,
                size: size < _maxStar ? size : _maxStar, color: color),
      ),
    );
  }
}
