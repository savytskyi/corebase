import 'package:flutter/material.dart';

/// A picture from the web that covers its parent, with a gradient while it
/// loads, when there is none, and when it cannot be loaded.
class ContainerWithImage extends StatelessWidget {
  final String? imageUrl;

  final Widget? placeholderChild;

  const ContainerWithImage({super.key, this.imageUrl, this.placeholderChild});

  Widget get _placeholder => DecoratedBox(
        decoration: const BoxDecoration(
          image: DecorationImage(
            fit: BoxFit.cover,
            image: AssetImage('assets/images/background_gradient.png'),
          ),
        ),
        child: placeholderChild,
      );

  @override
  Widget build(BuildContext context) {
    final url = imageUrl;
    final placeholder = _placeholder;
    return SizedBox.expand(
      child: url == null || url.isEmpty
          ? placeholder
          : Image.network(
              url,
              fit: BoxFit.cover,
              frameBuilder: (_, child, frame, __) => frame == null ? placeholder : child,
              errorBuilder: (_, __, ___) => placeholder,
            ),
    );
  }
}
