import { hash } from 'rsvp';
import PageRoute from 'frontend/lib/page-route';

export default class RegistrationBusinessDetailsRoute extends PageRoute {
  trackingName = 'registration/business-details model()';

  model() {
    this.trackVisit();
    const { user } = this.modelFor('app');
    return hash({
      user,
      business: this.store.createRecord('business', {
        registrationType: 'company',
        country: 'US',
        currencyCode: 'USD',
        currencySymbol: '$',
        phoneNumber: user.phoneNumber,
        email: user.email,
      }),
    });
  }
}
