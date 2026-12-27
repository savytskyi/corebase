import Model, { attr, belongsTo } from '@ember-data/model';
import ENV from 'frontend/config/environment';

export default class LegalDocument extends Model {
  @attr('number') businessId;
  @attr('string') privacyPolicy;
  @attr('string') termsOfService;
  @attr('string') aboutBusiness;
  @belongsTo('business', { async: true, inverse: null }) business;

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given FAQ';
    } else if (
      this.privacyPolicy === null ||
      this.privacyPolicy === undefined
    ) {
      return 'Please set the privacy policy.';
    } else if (
      this.termsOfService === null ||
      this.termsOfService === undefined
    ) {
      return 'Please set the terms of service.';
    } else if (
      this.aboutBusiness === null ||
      this.aboutBusiness === undefined
    ) {
      return 'Please set the about.';
    }
    return null;
  }

  get pubTOSUrl() {
    let host = ENV['APP']['api_host'] + '/' + ENV['APP']['api_prefix'];
    host +=
      '/legal-documents/' + this.businessId + '/terms-of-service/' + this.id;
    return host;
  }

  get pubPrivacyUrl() {
    let host = ENV['APP']['api_host'] + '/' + ENV['APP']['api_prefix'];
    host +=
      '/legal-documents/' + this.businessId + '/privacy-policy/' + this.id;
    return host;
  }
}
