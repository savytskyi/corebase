import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import {
  BUSINESS_CURRENCIES,
  INDUSTRIES,
  REGISTRATION_TYPES,
} from 'frontend/data/business';
import errorMessage from 'frontend/utils/error-message';

export default class AppRegistrationBusinessDetailsController extends Controller {
  @service router;

  availableIndustries = INDUSTRIES;
  registrationTypes = REGISTRATION_TYPES;
  availableCurrencies = BUSINESS_CURRENCIES;

  @tracked errorMessage;
  @tracked isLoading = false;
  @tracked isPhoneValid = true;

  get selectedIndustry() {
    const { industry } = this.model.business;
    return INDUSTRIES.find(({ code }) => code === industry);
  }

  get selectedRegistrationType() {
    const { registrationType } = this.model.business;
    return REGISTRATION_TYPES.find(({ code }) => code === registrationType);
  }

  get selectedCurrency() {
    const { currencyCode } = this.model.business;
    return BUSINESS_CURRENCIES.find(({ code }) => code === currencyCode);
  }

  reset() {
    this.errorMessage = null;
    this.isPhoneValid = true;
  }

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  onIndustryChange({ code }) {
    this.model.business.industry = code;
  }

  @action
  onRegistrationTypeChange({ code }) {
    this.model.business.registrationType = code;
  }

  @action
  onCountryChange({ code }) {
    this.model.business.country = code;
  }

  @action
  onStateChange(state) {
    this.model.business.state = state;
  }

  @action
  onCurrencyChange({ code, symbol }) {
    this.model.business.currencyCode = code;
    this.model.business.currencySymbol = symbol;
  }

  @action
  async saveData() {
    const { user, business } = this.model;
    const validationError =
      user.validateAndReturnErrorIfAny(false, false, true, null) ??
      business.validateAndReturnErrorIfAny(this.isPhoneValid);
    if (validationError) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await user.save();
      await business.save();
      this.router.transitionTo('app.registration.venue-details', {
        queryParams: { businessId: business.id },
      });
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
