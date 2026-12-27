import 'package:corebase/utils/app_text_styles.dart';
import 'package:flutter/material.dart';

/// How a request behind a screen or list stands.
enum LoadStatus { loading, done, failed }

/// Stands in for content that is loading, failed to load, or is empty.
class ListStatus extends StatelessWidget {
  final LoadStatus status;
  final String emptyText;
  final String? emptyImage;
  final VoidCallback? onRetry;

  const ListStatus({
    super.key,
    required this.status,
    required this.emptyText,
    this.emptyImage,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(30),
        child: switch (status) {
          LoadStatus.loading => const CircularProgressIndicator(),
          LoadStatus.failed => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Could not load this.', style: AppTextStyles.subtitle),
                if (onRetry != null)
                  TextButton(onPressed: onRetry, child: const Text('Try again')),
              ],
            ),
          LoadStatus.done => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (emptyImage != null) Image.asset(emptyImage!, height: 150, width: 150),
                Text(emptyText, style: AppTextStyles.subtitle, textAlign: TextAlign.center),
              ],
            ),
        },
      ),
    );
  }
}
