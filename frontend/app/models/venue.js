import ENV from 'frontend/config/environment';
import Model, { attr, hasMany, belongsTo } from '@ember-data/model';
import isValidEmail from 'frontend/utils/validators';
import moment from 'moment-timezone';
import validateSchedule from 'frontend/utils/schedule';

export default class VenueModel extends Model {
  @attr('number') businessId;
  @attr('string') displayName;
  @attr('string') legalName;
  @attr('string') country;
  @attr('string') state;
  @attr('string') city;
  @attr('string') zip;
  @attr('string') address1;
  @attr('string') address2;
  @attr('number') latitude;
  @attr('number') longitude;
  @attr('string') timezoneName;
  @attr('number') timezoneOffset;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('string') imageUrl;

  @attr('string') phoneNumber;
  @attr('string') email;
  @attr('string') instagramUrl;
  @attr('string') facebookUrl;
  @attr('string') linkedinUrl;
  @attr('string') tiktokUrl;
  @attr('string') snapchatUrl;

  // Relations
  @hasMany('image', { async: false, inverse: 'venue' }) images;
  @belongsTo('business', { async: true, inverse: 'venues' }) business;
  @hasMany('booking', { async: true, inverse: 'venue' }) bookings;
  @hasMany('service', { async: false, inverse: 'venues' }) services;
  @hasMany('review', { async: true, inverse: 'venue' }) reviews;

  @hasMany('user', { async: false, inverse: null }) admins;
  @hasMany('user', { async: false, inverse: null }) managers;
  @hasMany('user', { async: false, inverse: null }) employees;
  @hasMany('user', { async: false, inverse: null }) customers;

  @attr('string') monday1Start;
  @attr('string') monday1End;
  @attr('string') monday2Start;
  @attr('string') monday2End;
  @attr('string') monday3Start;
  @attr('string') monday3End;

  @attr('string') tuesday1Start;
  @attr('string') tuesday1End;
  @attr('string') tuesday2Start;
  @attr('string') tuesday2End;
  @attr('string') tuesday3Start;
  @attr('string') tuesday3End;

  @attr('string') wednesday1Start;
  @attr('string') wednesday1End;
  @attr('string') wednesday2Start;
  @attr('string') wednesday2End;
  @attr('string') wednesday3Start;
  @attr('string') wednesday3End;

  @attr('string') thursday1Start;
  @attr('string') thursday1End;
  @attr('string') thursday2Start;
  @attr('string') thursday2End;
  @attr('string') thursday3Start;
  @attr('string') thursday3End;

  @attr('string') friday1Start;
  @attr('string') friday1End;
  @attr('string') friday2Start;
  @attr('string') friday2End;
  @attr('string') friday3Start;
  @attr('string') friday3End;

  @attr('string') saturday1Start;
  @attr('string') saturday1End;
  @attr('string') saturday2Start;
  @attr('string') saturday2End;
  @attr('string') saturday3Start;
  @attr('string') saturday3End;

  @attr('string') sunday1Start;
  @attr('string') sunday1End;
  @attr('string') sunday2Start;
  @attr('string') sunday2End;
  @attr('string') sunday3Start;
  @attr('string') sunday3End;

  validateAndReturnErrorIfAny(isPhoneValid) {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given booking';
    } else if (this.displayName === null || this.displayName === undefined) {
      return 'Please set the Display Name';
    } else if (this.legalName === null || this.legalName === undefined) {
      return 'Please set the legal name of the venue';
    } else if (this.country === null || this.country === undefined) {
      return 'Please set the country';
    } else if (this.city === null || this.city === undefined) {
      return "Please set the venue's city";
    } else if (this.zip === null || this.zip === undefined) {
      return "Please set the venue's ZIP code";
    } else if (this.address1 === null || this.address1 === undefined) {
      return "Please set the venue's address";
    } else if (
      this.phoneNumber !== null &&
      this.phoneNumber !== undefined &&
      !isPhoneValid
    ) {
      return "Please set the venue's phone number";
    } else if (
      this.email === null ||
      this.email === undefined ||
      this.email.length < 3 ||
      !this.isValidEmail
    ) {
      return "Please set the venue's email address";
    } else if (this.timezoneName === null || this.timezoneName === undefined) {
      return "Please set the venue's timezone";
    } else if (
      this.timezoneOffset === null ||
      this.timezoneOffset === undefined
    ) {
      return "Please set the venue's timezone";
    } else if (
      // Without a Maps key the map is hidden, so a location can not be picked.
      ENV.APP.google_maps_api_key &&
      (this.latitude === null ||
        this.latitude === undefined ||
        this.longitude === null ||
        this.longitude === undefined)
    ) {
      return "Please set the venue's location on map";
    }

    return validateSchedule(this);
  }

  get isValidEmail() {
    return isValidEmail(this.email);
  }

  get hasSchedule() {
    return (
      (this.monday1Start !== null && this.monday1Start !== undefined) ||
      (this.tuesday1Start !== null && this.tuesday1Start !== undefined) ||
      (this.wednesday1Start !== null && this.wednesday1Start !== undefined) ||
      (this.thursday1Start !== null && this.thursday1Start !== undefined) ||
      (this.friday1Start !== null && this.friday1Start !== undefined) ||
      (this.saturday1Start !== null && this.saturday1Start !== undefined) ||
      (this.sunday1Start !== null && this.sunday1Start !== undefined)
    );
  }

  setDefaultTimezone() {
    // try and guess the timezone:
    const tz = moment.tz.guess();
    if (
      (this.timezoneName === null || this.timezoneName === undefined) &&
      (this.timezoneOffset === null || this.timezoneOffset === undefined)
    ) {
      this.timezoneName = tz;
      this.timezoneOffset = moment.tz(tz).utcOffset();
    }
  }
}
