import Controller from '@ember/controller';
import { service } from '@ember/service';
import ENV from 'frontend/config/environment';
import { DAYS, timeframesOf } from 'frontend/utils/schedule';

const BUSINESS_DETAILS = [
  'displayName',
  'registrationType',
  'industry',
  'companyLegalName',
  'country',
  'city',
  'zip',
  'address1',
  'currencyCode',
  'currencySymbol',
  'phoneNumber',
  'email',
];
const VENUE_DETAILS = [
  'displayName',
  'legalName',
  'country',
  'state',
  'city',
  'zip',
  'address1',
  'timezoneOffset',
  'imageUrl',
  'phoneNumber',
  'email',
];
const SERVICE_DETAILS = [
  'displayName',
  'description',
  'priceInCents',
  'durationInMinutes',
  'imageUrl',
];
const OPENING_TIMES = DAYS.flatMap(timeframesOf).map(
  ({ startKey }) => startKey,
);

const has = (record) => (key) => (record.get(key) ?? null) !== null;
const IMAGE = 'imageUrl';
const count = (...checks) => checks.filter(Boolean).length;

// There is at least one record, and all of them have these attributes.
function allHave(records, keys) {
  return records.length > 0 && records.every((item) => keys.every(has(item)));
}

// How far a business is with setting itself up.
export default class ReadinessIndexController extends Controller {
  @service features;

  locationsRequired = Boolean(ENV.APP.google_maps_api_key);

  // Images can not be asked for where none can be uploaded.
  required(keys) {
    return keys.filter((key) => key !== IMAGE || this.features.fileUploads);
  }

  get hasBusinessDetails() {
    return BUSINESS_DETAILS.every(has(this.model.business));
  }

  get hasBusinessLogo() {
    return Boolean(this.model.business.imageUrl);
  }

  get hasLegalDocs() {
    const texts = this.model.legal_documents[0];
    return Boolean(
      texts?.privacyPolicy && texts.termsOfService && texts.aboutBusiness,
    );
  }

  get hasFaq() {
    return this.model.faqs.length > 0;
  }

  get hasVenues() {
    return this.model.venues.length > 0;
  }

  get hasVenueDetails() {
    const { venues } = this.model;
    return (
      allHave(venues, this.required(VENUE_DETAILS)) &&
      venues.every((venue) => OPENING_TIMES.some(has(venue)))
    );
  }

  get hasTimezones() {
    return allHave(this.model.venues, ['timezoneName', 'timezoneOffset']);
  }

  get hasLocations() {
    return allHave(this.model.venues, ['latitude', 'longitude']);
  }

  get hasService() {
    return this.model.services.length > 0;
  }

  get hasServiceDetails() {
    return allHave(this.model.services, this.required(SERVICE_DETAILS));
  }

  get hasManagers() {
    return this.model.managers.length > 0;
  }

  get hasEmployee() {
    return this.model.employees.length > 0;
  }

  get employeesWithoutSchedule() {
    const { employeeSchedules, employees } = this.model;
    const scheduled = new Set(
      employeeSchedules.map(({ employeeId }) => String(employeeId)),
    );
    return employees.filter(({ id }) => !scheduled.has(id));
  }

  get allSchedulesSet() {
    return this.employeesWithoutSchedule.length === 0;
  }

  get hasBusinessVerified() {
    const { business } = this.model;
    return (
      business.stripeCardPaymentsEnabled === true &&
      business.stripePlatformPaymentsEnabled === true &&
      business.stripeChargesEnabled === true &&
      business.verificationOnlyBankLeft === true
    );
  }

  get hasPayoutMethods() {
    return (
      this.model.payoutMethods.length > 0 &&
      this.model.business.considerAccountVerified
    );
  }

  get businessDone() {
    return count(
      this.hasBusinessDetails,
      this.features.fileUploads && this.hasBusinessLogo,
      this.hasLegalDocs,
      this.hasFaq,
    );
  }

  get venuesDone() {
    return count(
      this.hasVenues,
      this.hasVenueDetails,
      this.hasTimezones,
      this.locationsRequired && this.hasLocations,
    );
  }

  get servicesDone() {
    return count(this.hasService, this.hasServiceDetails);
  }

  get usersDone() {
    return count(this.hasManagers, this.hasEmployee, this.allSchedulesSet);
  }

  get paymentsDone() {
    return count(this.hasBusinessVerified, this.hasPayoutMethods);
  }
}
