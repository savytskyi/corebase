import Model, { attr, belongsTo } from '@ember-data/model';

export default class Faq extends Model {
  @attr('number') businessId;
  @attr('string') question;
  @attr('string') answer;
  @belongsTo('business', { async: true, inverse: null }) business;

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given FAQ';
    } else if (this.question === null || this.question === undefined) {
      return 'Please set the Question of the FAQ';
    } else if (this.answer === null || this.answer === undefined) {
      return 'Please set the answer of the FAQ';
    }
    return null;
  }
}
