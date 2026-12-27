import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class AppRegistrationVenueDetailsController extends Controller {
  @service router;
  queryParams = ['businessId'];
  @tracked businessId = null;

  @tracked errorMessage;
  @tracked selectedBusiness;
  @tracked isLoading = false;
  @tracked isPhoneValid = true;

  reset() {
    this.errorMessage = null;
    this.selectedBusiness = null;
    this.isPhoneValid = true;
  }

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  onBusinessChange(business) {
    this.selectedBusiness = business;
    this.businessId = business.id;
    this.model.venue.businessId = business.id;
    this.model.venue.business = business;
  }

  @action
  onCountryChange({ code }) {
    this.model.venue.country = code;
  }

  @action
  onStateChange(state) {
    this.model.venue.state = state;
  }

  // Many businesses have one venue, at their own address.
  @action
  fillData() {
    const business = this.selectedBusiness;
    if (!business) {
      return;
    }
    Object.assign(this.model.venue, {
      displayName: business.displayName,
      legalName: business.companyLegalName,
      country: business.country,
      state: business.state,
      city: business.city,
      zip: business.zip,
      address1: business.address1,
      address2: business.address2,
      phoneNumber: business.phoneNumber,
      email: business.email,
    });
  }

  @action
  async saveData() {
    const { venue } = this.model;
    if (!this.selectedBusiness) {
      this.errorMessage = 'Select the business that owns this venue.';
      return;
    }
    const validationError = venue.validateAndReturnErrorIfAny(
      this.isPhoneValid,
    );
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await venue.save();
      this.router.transitionTo('app.registration.done');
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      alert(
        'Failed to create a new object. Please check if all data is correct, and try again in a moment.',
      );
    } finally {
      this.isLoading = false;
    }
  }
}
