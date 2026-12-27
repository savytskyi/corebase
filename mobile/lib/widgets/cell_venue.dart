import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/widgets/avatar.dart';
import 'package:corebase/widgets/separator.dart';
import 'package:corebase/widgets/venue_map.dart';
import 'package:flutter/material.dart';

class CellVenue extends StatelessWidget {
  final Venue venue;
  final VoidCallback onTap;

  const CellVenue({super.key, required this.venue, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(15, 30, 20, 15),
            child: Row(
              children: [
                Avatar(
                    imageUrl: venue.imageUrl, initials: venue.initials(), size: 50, fontSize: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(venue.displayName ?? '',
                          style: AppTextStyles.semibold.copyWith(fontSize: 15)),
                      const SizedBox(height: 6),
                      Text(venue.shortAddress(),
                          style: AppTextStyles.subtitle.copyWith(fontSize: 14)),
                    ],
                  ),
                ),
              ],
            ),
          ),
          VenueMap(venue: venue, height: 140, onTap: onTap),
          const Separator(padding: EdgeInsets.fromLTRB(15, 0, 20, 30)),
        ],
      ),
    );
  }
}
