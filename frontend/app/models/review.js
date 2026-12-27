import Model, { attr, belongsTo, hasMany } from '@ember-data/model';

export default class ReviewModel extends Model {
  @attr('number') businessId;
  @attr('number') serviceId;
  @attr('number') venueId;
  @attr('number') bookingId;
  @attr('number') employeeId;
  @attr('number') customerId;
  @attr('string') comments;
  @attr('number') rating;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  // Relations:
  @belongsTo('business', { async: true, inverse: null }) business;
  @belongsTo('booking', { async: true, inverse: 'review' }) booking;
  @belongsTo('venue', { async: true, inverse: 'reviews' }) venue;
  @belongsTo('user', { async: true, inverse: null }) customer;
  @hasMany('service', { async: true, inverse: 'reviews' }) services;
  @hasMany('user', { async: false, inverse: null }) employees;
  @hasMany('image', { async: false, inverse: 'review' }) images;

  // The services that came with the review, without requesting them.
  get loadedServices() {
    return this.hasMany('services').value()?.slice() ?? [];
  }

  get shortComment() {
    if (this.comments === null || this.comments === undefined) {
      return '';
    }
    let d = this.comments;
    if (d.length > 50) d = d.substring(0, 50) + '...';
    return d;
  }

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given booking';
    } else if (this.venueId === null || this.venueId === undefined) {
      return 'Please select the venue related to a given booking';
    } else if (this.serviceId === null || this.serviceId === undefined) {
      return 'Please select the service related to a given booking';
    } else if (this.bookingId === null || this.bookingId === undefined) {
      return 'Please select the booking related to a given booking';
    } else if (this.rating === null || this.rating === undefined) {
      return 'Please set the review rating';
    }
    return null;
  }
}
