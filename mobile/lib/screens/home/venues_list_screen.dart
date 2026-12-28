import 'package:corebase/models/business.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/screens/home/home_screen.dart';
import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/environment.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/cell_venue.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/round_icon_button.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';
import 'package:font_awesome_flutter/font_awesome_flutter.dart';

class VenuesListScreen extends StatefulWidget {
  const VenuesListScreen({super.key});

  @override
  State<VenuesListScreen> createState() => _VenuesListScreenState();
}

class _VenuesListScreenState extends State<VenuesListScreen> with ScreenActions, LoadsData {
  List<Venue> _venues = [];
  bool _searching = false;
  String _query = '';

  @override
  Future<void> onReady() => _load();

  Future<void> _load() async {
    Analytics.track('Venues List Screen: loadBusiness');
    await load(() => Business.getById(Environment().businessId()),
        (business) => _venues = business.venues());
    if (!mounted || loadStatus != LoadStatus.done || _venues.length != 1) return;
    // With a single venue there is nothing to choose.
    Navigator.pushReplacementNamed(context, HomeScreen.routeName,
        arguments: HomeScreenArguments(_venues.single, isOnlyVenue: true));
  }

  void _select(Venue venue) {
    Analytics.track('Venues List Screen: selectVenue');
    Navigator.pushNamed(context, HomeScreen.routeName, arguments: HomeScreenArguments(venue));
  }

  @override
  Widget build(BuildContext context) {
    final shown = _venues
        .where((venue) => SearchField.matches(_query,
            [venue.displayName, venue.address1, venue.address2, venue.city, venue.zip]))
        .toList();
    return wrapWithBanner(
      Scaffold(
        body: Column(
          children: [
            SizedBox(height: MediaQuery.paddingOf(context).top),
            if (_searching)
              SearchField(
                onChanged: (query) => setState(() => _query = query),
                onClose: () => setState(() => _searching = false),
              )
            else
              Padding(
                padding: const EdgeInsets.fromLTRB(25, 0, 25, 19),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Venues', style: AppTextStyles.header),
                    RoundIconButton(
                      label: 'Search venues',
                      icon: FontAwesomeIcons.magnifyingGlass,
                      onTap: () {
                        Analytics.track('Venues List Screen: toggleSearch');
                        setState(() => _searching = true);
                      },
                    ),
                  ],
                ),
              ),
            Expanded(
              child: shown.isEmpty
                  ? ListStatus(status: loadStatus, emptyText: 'No venues found', onRetry: _load)
                  : ListView.builder(
                      padding: EdgeInsets.zero,
                      itemCount: shown.length,
                      itemBuilder: (_, i) =>
                          CellVenue(venue: shown[i], onTap: () => _select(shown[i])),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
