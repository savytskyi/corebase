import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { COUNTRIES, findCountry } from 'frontend/data/countries';

export default class CountrySelector extends Component {
  availableCountries = COUNTRIES;

  @tracked pickedCountry = null;

  get selectedCountry() {
    return this.pickedCountry ?? findCountry(this.args.currentCountry);
  }

  @action
  onCountryChange(country) {
    this.pickedCountry = country;
    this.args.onCountryChange?.(country);
  }
}
