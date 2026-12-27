import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:flutter/material.dart';

/// A list row: an avatar, a title over a subtitle, and optional extras.
class ListRow extends StatelessWidget {
  final String title;
  final String subtitle;
  final String? leadIn;
  final String? note;
  final String initials;
  final String? imageUrl;
  final double verticalPadding;
  final EdgeInsets separatorPadding;
  final Widget? trailing;

  const ListRow({
    super.key,
    required this.title,
    required this.subtitle,
    this.leadIn,
    this.note,
    this.initials = '',
    this.imageUrl,
    this.verticalPadding = 15,
    this.separatorPadding = const EdgeInsets.fromLTRB(15, 0, 20, 0),
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: EdgeInsets.fromLTRB(15, verticalPadding, 20, verticalPadding),
          child: Row(
            children: [
              Avatar(imageUrl: imageUrl, initials: initials),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title,
                        overflow: TextOverflow.ellipsis,
                        maxLines: 2,
                        style: AppTextStyles.semibold.copyWith(fontSize: 15)),
                    const SizedBox(height: 4),
                    if (leadIn != null) ...[
                      Text(leadIn!, style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
                      const SizedBox(height: 4),
                    ],
                    Text(subtitle,
                        overflow: TextOverflow.ellipsis,
                        maxLines: 2,
                        style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
                    if (note != null) ...[
                      const SizedBox(height: 4),
                      Text(note!, style: AppTextStyles.subtitle.copyWith(fontSize: 12)),
                    ],
                  ],
                ),
              ),
              if (trailing != null) trailing!,
            ],
          ),
        ),
        Separator(padding: separatorPadding),
      ],
    );
  }
}

/// Marks something unread.
class UnreadDot extends StatelessWidget {
  final Color color;

  const UnreadDot({super.key, this.color = Colors.blueGrey});

  @override
  Widget build(BuildContext context) => Icon(Icons.circle, size: 10, color: color);
}
