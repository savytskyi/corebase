import Model, { attr, hasMany } from '@ember-data/model';

export default class ServiceModel extends Model {
  @attr('number') businessId;
  @attr('string') displayName;
  @attr('string') description;
  @attr('number') priceInCents;
  @attr('number') durationInMinutes;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('string') imageUrl;
  @hasMany('image', { async: false, inverse: 'service' }) images;
  @hasMany('bookingItem', { async: true, inverse: 'service' }) bookingItems;
  @hasMany('review', { async: true, inverse: 'services' }) reviews;
  @hasMany('user', { async: false, inverse: 'services' }) employees;
  @hasMany('venue', { async: false, inverse: 'services' }) venues;

  get shortDescription() {
    let d = this.description;
    if (d.length > 75) d = d.substring(0, 75) + '...';
    return d;
  }

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given booking';
    } else if (this.displayName === null || this.displayName === undefined) {
      return 'Please set the service display name';
    } else if (this.description === null || this.description === undefined) {
      return 'Please set the service description';
    } else if (this.priceInCents === null || this.priceInCents === undefined) {
      return 'Please set the service price';
    } else if (
      this.durationInMinutes === null ||
      this.durationInMinutes === undefined
    ) {
      return 'Please set the service duration  (approximate or expected is OK)';
    }
    return null;
  }
}
