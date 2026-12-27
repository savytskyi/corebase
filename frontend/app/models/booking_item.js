import Model, { attr, belongsTo } from '@ember-data/model';

export default class BookingItemModel extends Model {
  @attr('number') businessId;
  @attr('number') venueId;
  @attr('number') bookingId;
  @attr('number') serviceId;
  @attr('number') employeeId;
  @attr('number') durationInMinutes;
  @attr('number') priceInCents;
  @attr('string') comments;
  @attr('date') startAt;
  @attr('date') endAt;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('number') cancelledByUserId;
  @attr('date') cancelledAt;
  // Relations:
  @belongsTo('business', { async: true, inverse: null }) business;
  @belongsTo('booking', { async: true, inverse: 'bookingItems' }) booking;
  @belongsTo('venue', { async: true, inverse: null }) venue;
  @belongsTo('service', { async: true, inverse: 'bookingItems' }) service;
  @belongsTo('user', { async: true, inverse: null }) employee;

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given booking';
    } else if (this.bookingId === null || this.bookingId === undefined) {
      return 'Please select the booking related to a given item';
    } else if (this.venueId === null || this.venueId === undefined) {
      return 'Please select the venue related to a given booking';
    } else if (this.serviceId === null || this.serviceId === undefined) {
      return 'Please select the service related to a given booking';
    } else if (this.employeeId === null || this.employeeId === undefined) {
      return 'Please select the employee related to a given booking';
    } else if (
      this.durationInMinutes === null ||
      this.durationInMinutes === undefined
    ) {
      return 'Please select the duration related to a given booking';
    } else if (this.startAt === null || this.startAt === undefined) {
      return "Please select the booking's start date and time";
    } else if (this.endAt === null || this.endAt === undefined) {
      return "Please select the booking's end date and time";
    }
    return null;
  }
}
