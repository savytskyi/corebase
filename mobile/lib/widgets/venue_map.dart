import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/optional_permission.dart';
import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:permission_handler/permission_handler.dart';

/// Where the venue is, for builds with maps and venues with coordinates.
class VenueMap extends StatefulWidget {
  final Venue venue;
  final double height;
  final VoidCallback? onTap;

  const VenueMap({super.key, required this.venue, required this.height, this.onTap});

  static bool canShow(Venue venue) =>
      AppConfig.mapsEnabled && venue.latitude != null && venue.longitude != null;

  @override
  State<VenueMap> createState() => _VenueMapState();
}

class _VenueMapState extends State<VenueMap> {
  bool _showLocation = false;
  bool _requesting = false;

  Future<void> _enableLocation() async {
    setState(() => _requesting = true);
    final granted = await OptionalPermission.request(
      () async => (await Permission.locationWhenInUse.request()).isGranted,
    );
    if (!mounted) return;
    setState(() {
      _requesting = false;
      _showLocation = granted;
    });
    if (!granted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('To show your location on the map, allow location in device settings.'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final VenueMap(:venue, :height, :onTap) = widget;
    if (!VenueMap.canShow(venue)) return const SizedBox.shrink();
    final position = LatLng(venue.latitude!, venue.longitude!);
    return SizedBox(
      height: height,
      child: Stack(
        fit: StackFit.expand,
        children: [
          GoogleMap(
            myLocationEnabled: _showLocation,
            myLocationButtonEnabled: _showLocation,
            initialCameraPosition: CameraPosition(target: position, zoom: 15),
            onTap: onTap == null ? null : (_) => onTap(),
            markers: {
              Marker(
                markerId: MarkerId('${venue.id}'),
                position: position,
                onTap: onTap,
                infoWindow: onTap == null
                    ? InfoWindow(title: venue.displayName)
                    : InfoWindow.noText,
              ),
            },
          ),
          if (onTap == null && !_showLocation)
            Positioned(
              top: 8,
              right: 8,
              child: FloatingActionButton.small(
                heroTag: null,
                tooltip: 'Show my location',
                onPressed: _requesting ? null : _enableLocation,
                child: const Icon(Icons.my_location),
              ),
            ),
        ],
      ),
    );
  }
}
