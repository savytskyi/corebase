import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { later } from '@ember/runloop';
import { tracked } from '@glimmer/tracking';
import ENV from 'frontend/config/environment';
import { CURRENCIES, REGISTRATION_TYPES } from 'frontend/data/business';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';
import stripeFor from 'frontend/utils/stripe';

// Saves a card to pay with (@createCard) or a bank account for payouts
// (@createIban). The details go to Stripe; the API only gets their ids.
export default class AddPaymentMethodEditableFormComponent extends Component {
  @service api;
  @service features;
  @service store;

  availableCurrencies = CURRENCIES.map((currency) => currency.code).sort();
  registrationTypes = REGISTRATION_TYPES;

  @tracked errorMessage;
  @tracked cardErrors = '';
  @tracked stripeClientSecret;
  @tracked isLoadingIntent = false;
  @tracked isLoadingSaving = false;

  @tracked selectedRegistrationType = REGISTRATION_TYPES.find(
    (type) => type.code === 'company',
  );
  @tracked selectedCurrency = this.args.business.currencyCode ?? 'USD';
  @tracked bankCountry = this.args.business.country ?? null;
  @tracked bankRoutingNumber = null;
  @tracked bankAccountNumber = null;
  @tracked bankAccountHolderName = null;

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';

  stripe = null;
  cardElement = null;

  constructor(owner, args) {
    super(owner, args);
    this.createIntent();
  }

  willDestroy() {
    super.willDestroy(...arguments);
    this.cardElement?.destroy();
  }

  get shouldShowRoutingNumber() {
    return this.selectedCurrency !== 'EUR';
  }

  @action
  onRegistrationTypeChange(type) {
    this.selectedRegistrationType = type;
  }

  @action
  updateCurrentPassword(event) {
    this.currentPassword = event.target.value;
  }

  @action
  onCountryChange(country) {
    this.bankCountry = country.code;
  }

  @action
  onCurrencyChange(currency) {
    this.selectedCurrency = currency;
  }

  // Stripe asks for a new setup intent for every saved method.
  async createIntent() {
    const { id, stripeAccountId } = this.args.business;
    if (!this.features.stripeForms || !stripeAccountId) {
      return;
    }
    this.isLoadingIntent = true;
    try {
      const { client_secret } = await this.api.post(
        `/businesses/${id}/stripe-create-setup-intent`,
        { stripe_connected_account_id: stripeAccountId },
      );
      const stripe = await stripeFor(this.args.business);
      if (this.isDestroying) {
        return;
      }
      this.stripe = stripe;
      if (this.args.createCard) {
        this.showCardField(client_secret);
      }
      this.stripeClientSecret = client_secret;
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    } finally {
      this.isLoadingIntent = false;
    }
  }

  showCardField(clientSecret) {
    this.cardElement = this.stripe
      .elements({ clientSecret })
      .create('card', {});
    this.cardElement.mount('#card-element');
    this.cardElement.on('change', ({ error }) => {
      this.cardErrors = error ? error.message : '';
    });
  }

  @action
  savePayoutDetails() {
    return this.save(async () => {
      const details = {
        country: this.bankCountry,
        currency: this.selectedCurrency,
        account_number: this.bankAccountNumber,
        account_holder_name: this.bankAccountHolderName,
        account_holder_type: this.selectedRegistrationType.code,
      };
      if (this.bankRoutingNumber) {
        details.routing_number = this.bankRoutingNumber;
      }
      const { token, error } = await this.stripe.createToken(
        'bank_account',
        details,
      );
      if (error) {
        throw error;
      }
      return this.store.createRecord('payoutMethod', {
        businessId: this.args.business.id,
        lastDigits: null,
        paymentMethodType: 'iban',
        stripePayoutMethodToken: token.id,
        accountHolderName: details.account_holder_name,
        accountHolderType: details.account_holder_type,
        country: details.country,
        currency: details.currency,
        currentPassword: this.currentPassword || undefined,
      });
    });
  }

  @action
  savePaymentDetails() {
    return this.save(async () => {
      const { id } = this.args.business;
      const { setupIntent, error } = await this.stripe.confirmCardSetup(
        this.stripeClientSecret,
        {
          payment_method: { card: this.cardElement, billing_details: {} },
          return_url: `${ENV.APP.frontend_host}/app/businesses/${id}/update`,
        },
      );
      if (error) {
        throw error;
      }
      return this.store.createRecord('paymentMethod', {
        businessId: id,
        lastDigits: null,
        paymentMethodType: 'card',
        stripePaymentMethodId: setupIntent.payment_method,
      });
    });
  }

  async save(createRecord) {
    this.errorMessage = null;
    this.isLoadingSaving = true;
    let record;
    try {
      record = await createRecord();
      await record.save();
    } catch (error) {
      console.error(error);
      record?.unloadRecord();
      this.errorMessage = errorMessage(error);
      this.askPassword ||= needsCurrentPassword(error);
      alert('Failed to save payment method: ' + this.errorMessage);
      return;
    } finally {
      this.isLoadingSaving = false;
    }
    this.askPassword = false;
    this.currentPassword = '';
    this.bankAccountHolderName = null;
    this.bankAccountNumber = null;
    this.bankRoutingNumber = null;
    this.cardElement?.destroy();
    this.cardElement = null;
    this.stripeClientSecret = null;
    this.args.onCreate?.(record);
    later(this, 'createIntent', 1000);
  }
}
