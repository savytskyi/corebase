import 'package:corebase/models/service.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/widgets/list_row.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class CellServiceSimple extends StatelessWidget {
  final Service? service;
  final bool selected;
  final int? priceInCents;

  /// Why the service cannot be picked; null when it can.
  final String? unavailableReason;

  const CellServiceSimple({
    super.key,
    required this.service,
    this.selected = false,
    this.unavailableReason,
    this.priceInCents,
  });

  @override
  Widget build(BuildContext context) {
    final service = this.service;
    final price = priceInCents ?? service?.priceInCents;
    return Opacity(
      opacity: unavailableReason == null ? 1 : 0.5,
      child: ListRow(
        title: service?.displayName ?? '',
        subtitle: price == null ? '' : Environment().business()?.formatPrice(price) ?? '',
        note: unavailableReason,
        imageUrl: service?.imageUrl,
        verticalPadding: 10,
        trailing: selected
            ? Padding(
                padding: const EdgeInsets.all(10),
                child: FaIcon(FontAwesomeIcons.check, size: 22, color: Environment().brandColor()),
              )
            : null,
      ),
    );
  }
}
