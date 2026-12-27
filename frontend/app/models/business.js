import Model, { attr, hasMany } from '@ember-data/model';
import isValidEmail from 'frontend/utils/validators';
import ENV from 'frontend/config/environment';

export default class BusinessModel extends Model {
  @attr('number') userId;
  @attr('string') displayName;
  @attr('string') industry;
  @attr('string') website;
  @attr('string') registrationType;
  @attr('string') companyLegalName;
  @attr('string') country;
  @attr('string') city;
  @attr('string') zip;
  @attr('string') state;
  @attr('string') address1;
  @attr('string') address2;
  @attr('boolean', { defaultValue: true }) isCashPaymentsAvailable;

  @attr('string') phoneNumber;
  @attr('string') email;
  @attr('string') instagramUrl;
  @attr('string') facebookUrl;
  @attr('string') linkedinUrl;
  @attr('string') tiktokUrl;
  @attr('string') snapchatUrl;

  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('string') imageUrl;
  @attr('string') currencyCode;
  @attr('string') currencySymbol;
  @attr('string') androidPackageName;

  @attr('string') mobileAppColor_1;
  @attr('string') mobileAppColor_2;
  @attr('string') mobileAppColor_3;
  @attr('string') mobileAppColor_4;
  @attr('string') businessDescription;

  @attr('string') stripeAccountId;
  @attr('boolean') stripeAccountVerified;
  @attr('boolean') isCardPaymentsAvailable;
  @attr('number') stripeBalanceAvailable;
  @attr('string') stripeBalanceAvailableCurrency;
  @attr('number') stripeBalancePending;
  @attr('string') stripeBalancePendingCurrency;
  @attr('string') urlHandle;

  @attr('boolean') stripeDetailsSubmitted;
  @attr('boolean') stripePayoutsEnabled;
  @attr('boolean') stripeCardPaymentsEnabled;
  @attr('boolean') stripePlatformPaymentsEnabled;
  @attr('boolean') stripeChargesEnabled;
  @attr('string') stripeFieldsNeeded;
  @hasMany('image', { async: true, inverse: 'business' }) images;
  @hasMany('booking', { async: true, inverse: 'business' }) bookings;
  @hasMany('venue', { async: true, inverse: 'business' }) venues;
  @hasMany('user', { async: true, inverse: null }) admins;
  @hasMany('user', { async: true, inverse: null }) managers;
  @hasMany('user', { async: true, inverse: null }) employees;
  @hasMany('user', { async: true, inverse: null }) customers;

  get mobileAppColor1Escaped() {
    return CSS.escape(this.mobileAppColor_1);
  }

  get pubBookingUrl() {
    let host = ENV['APP']['frontend_host'];
    host += '/customer/' + this.urlHandle + '/';
    return host;
  }

  get readableStripeFieldsNeeded() {
    let toReturn = [];
    if (
      this.stripeFieldsNeeded !== null &&
      this.stripeFieldsNeeded !== undefined
    ) {
      let parsed = JSON.parse(this.stripeFieldsNeeded);
      if (parsed !== null && parsed !== undefined && Array.isArray(parsed)) {
        parsed.forEach(function (val) {
          if (val === 'external_account') {
            toReturn.push('Bank Details');
          } else if (val === 'legal_entity.personal_address.city') {
            toReturn.push('Legal Entity: City');
          } else if (val === 'legal_entity.personal_address.line1') {
            toReturn.push('Legal Entity: Address 1');
          } else if (val === 'legal_entity.personal_address.postal_code') {
            toReturn.push('Legal Entity: ZIP');
          } else if (val === 'legal_entity.personal_address.state') {
            toReturn.push('Legal Entity: State');
          } else if (val === 'business_url') {
            toReturn.push('Business URL');
          } else if (val.includes('legal_entity.dob.')) {
            toReturn.push('Date of Birth');
          } else if (val === 'legal_entity.first_name') {
            toReturn.push('First Name');
          } else if (val === 'legal_entity.last_name') {
            toReturn.push('Last Name');
          } else if (val === 'legal_entity.personal_email') {
            toReturn.push('Email Address');
          } else if (val === 'legal_entity.personal_phone_number') {
            toReturn.push('Phone Number');
          } else if (val === 'tos_acceptance.date') {
            toReturn.push('Terms of Service not yet accepted');
          } else if (val === 'tos_acceptance.ip') {
            // skip
          } else if (val === 'legal_entity.verification.document') {
            toReturn.push('Verification documents');
          } else if (val === 'company.directors_provided') {
            toReturn.push('Company Directors Data (if any)');
          } else if (val === 'company.executives_provided') {
            toReturn.push('Company Executives Data (if any)');
          } else if (val === 'directors.dob.day') {
            toReturn.push('Directors Date of Births');
          } else if (val === 'directors.dob.month') {
            toReturn.push('Directors Date of Births');
          } else if (val === 'directors.dob.year') {
            toReturn.push('Directors Date of Births');
          } else if (val === 'directors.email') {
            toReturn.push('Director emails');
          } else if (val === 'directors.first_name') {
            toReturn.push('Director names');
          } else if (val === 'directors.last_name') {
            toReturn.push('Director names');
          } else if (val === 'directors.relationship.title') {
            toReturn.push('Director titles');
          } else if (val === 'executives.address.city') {
            toReturn.push("Executive's City");
          } else if (val === 'executives.address.line1') {
            toReturn.push("Executive's Address 1");
          } else if (val === 'executives.address.postal_code') {
            toReturn.push("Executive's Postal Code");
          } else if (val === 'executives.dob.day') {
            toReturn.push("Executive's Date of Birth");
          } else if (val === 'executives.dob.month') {
            toReturn.push("Executive's Date of Birth");
          } else if (val === 'executives.dob.year') {
            toReturn.push("Executive's Date of Birth");
          } else if (val === 'executives.email') {
            toReturn.push("Executive's email");
          } else if (val === 'executives.first_name') {
            toReturn.push("Executive's name");
          } else if (val === 'executives.last_name') {
            toReturn.push("Executive's name");
          } else {
            toReturn.push(val);
          }
        });
      }
    }
    return toReturn;
  }

  get verificationOnlyBankLeft() {
    return (
      this.stripeFieldsNeeded === '["external_account"]' ||
      this.stripeFieldsNeeded === '[]'
    );
  }

  validateAndReturnErrorIfAny(isPhoneValid) {
    if (this.displayName === null || this.displayName === undefined) {
      return 'Please set the Display Name';
    } else if (
      this.companyLegalName === null ||
      this.companyLegalName === undefined
    ) {
      return 'Please set the legal name of the business';
    } else if (this.country === null || this.country === undefined) {
      return 'Please set the country';
    } else if (this.city === null || this.city === undefined) {
      return "Please set the business' city";
    } else if (this.zip === null || this.zip === undefined) {
      return "Please set the business' ZIP code";
    } else if (this.address1 === null || this.address1 === undefined) {
      return "Please set the business' address";
    } else if (
      this.currencySymbol === null ||
      this.currencySymbol === undefined
    ) {
      return "Please set the business' currency code";
    } else if (this.currencyCode === null || this.currencyCode === undefined) {
      return "Please set the business' currency symbol";
    } else if (
      this.phoneNumber !== null &&
      this.phoneNumber !== undefined &&
      !isPhoneValid
    ) {
      return "Please set the business' phone number";
    } else if (
      this.email === null ||
      this.email === undefined ||
      this.email.length < 3 ||
      !this.isValidEmail
    ) {
      return "Please set the business' email address";
    }
    return null;
  }

  get isValidEmail() {
    return isValidEmail(this.email);
  }

  validateSecondaryAndReturnErrorIfAny() {
    if (this.mobileAppColor_1 === null || this.mobileAppColor_1 === undefined) {
      return "Please set the business' mobile app color #1";
    } else if (
      this.mobileAppColor_2 === null ||
      this.mobileAppColor_2 === undefined
    ) {
      return "Please set the business' mobile app color #2";
    } else if (
      this.mobileAppColor_3 === null ||
      this.mobileAppColor_3 === undefined
    ) {
      return "Please set the business' mobile app color #3";
    } else if (
      this.mobileAppColor_4 === null ||
      this.mobileAppColor_4 === undefined
    ) {
      return "Please set the business' mobile app color #4";
    }
    return null;
  }

  get brandColor1() {
    return this.mobileAppColor_1 || '#9dcfdd';
  }

  get considerAccountVerified() {
    return this.stripeAccountVerified === true || this.verificationOnlyBankLeft;
  }
}
