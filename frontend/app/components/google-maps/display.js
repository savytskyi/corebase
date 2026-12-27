import Component from '@glimmer/component';
import { action } from '@ember/object';
import ENV from 'frontend/config/environment';
import loadScript from 'frontend/utils/load-script';

const TIMES_SQUARE = { lat: 40.758896, lng: -73.98513 };

// The position of a venue on a map. With @editable it can be moved.
export default class GoogleMapsDisplayComponent extends Component {
  isEnabled = Boolean(ENV.APP.google_maps_api_key);
  map = null;
  marker = null;

  @action
  async setUp(element) {
    // The script insists on calling a global function once it is ready.
    window.initMap ??= () => {};
    const key = encodeURIComponent(ENV.APP.google_maps_api_key);
    try {
      await loadScript(
        `https://maps.googleapis.com/maps/api/js?callback=initMap&key=${key}`,
      );
    } catch (error) {
      console.error(error);
      return;
    }
    const maps = window.google?.maps;
    if (!maps?.Map || this.isDestroying) {
      return;
    }
    const { venue, editable } = this.args;
    const hasPosition =
      typeof venue?.latitude === 'number' &&
      typeof venue?.longitude === 'number';
    const position = hasPosition
      ? { lat: venue.latitude, lng: venue.longitude }
      : TIMES_SQUARE;
    this.map = new maps.Map(element, {
      zoom: 11,
      center: position,
      disableDefaultUI: editable === false,
    });
    this.marker = new maps.Marker({
      position,
      draggable: editable === true,
      map: this.map,
    });
    this.marker.addListener('dragend', () =>
      this.updateVenue(this.marker.getPosition()),
    );
  }

  updateVenue(position) {
    this.args.venue.latitude = position.lat();
    this.args.venue.longitude = position.lng();
  }

  @action
  setFromAddress() {
    const { venue } = this.args;
    if (!venue || !this.map) {
      return;
    }
    const address = [
      venue.country,
      venue.city,
      venue.state,
      venue.zip,
      venue.address1,
      venue.address2,
    ]
      .filter(Boolean)
      .join(' ');
    new window.google.maps.Geocoder().geocode(
      { address },
      (results, status) => {
        if (status !== 'OK') {
          alert(
            'Geocode was not successful for the following reason: ' + status,
          );
          return;
        }
        const { location } = results[0].geometry;
        this.map.setCenter(location);
        this.marker.setPosition(location);
        this.updateVenue(location);
      },
    );
  }
}
