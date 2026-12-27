import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { COUNTRIES, findCountry } from 'frontend/data/countries';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';

export default class VerificationIndexController extends Controller {
  @service api;
  @service features;

  availableCountries = COUNTRIES;

  @tracked errorMessage;
  @tracked loadingConnectAccount = false;
  @tracked selectedCountry = findCountry('US');
  @tracked redirectUrl = null;

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';

  reset() {
    this.errorMessage = null;
    this.loadingConnectAccount = false;
    this.selectedCountry = findCountry('US');
    this.redirectUrl = null;
    this.askPassword = false;
    this.currentPassword = '';
  }

  // Called by the route with the country of the business.
  selectCountry(code) {
    this.selectedCountry = findCountry(code) ?? this.selectedCountry;
  }

  @action
  onCountryChange(country) {
    this.selectedCountry = country;
  }

  @action
  updateCurrentPassword(event) {
    this.currentPassword = event.target.value;
  }

  @action
  async connectStripe() {
    const { business } = this.model;
    this.errorMessage = null;
    this.loadingConnectAccount = true;
    try {
      // A returning business already has a connected account: make sure the
      // owner has a customer object on it. New accounts are created below.
      if (business.stripeAccountId) {
        await this.api.post('/users/create-customer-object', {
          business_id: business.id,
        });
      }
      const { url } = await this.api.post(
        `/businesses/${business.id}/stripe-account`,
        {
          country_code: this.selectedCountry.code,
          current_password: this.currentPassword || undefined,
        },
      );
      // The link is for this business only, and another one may be shown by now.
      if (business !== this.model.business) {
        return;
      }
      this.redirectUrl = url;
      this.askPassword = false;
      this.currentPassword = '';
      window.open(url, '_blank')?.focus();
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      this.askPassword ||= needsCurrentPassword(error);
      alert('Failed to setup connection with Stripe. ' + this.errorMessage);
    } finally {
      this.loadingConnectAccount = false;
    }
  }
}
