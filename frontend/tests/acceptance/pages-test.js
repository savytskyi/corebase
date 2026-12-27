import { module, test } from 'qunit';
import { visit, currentURL } from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import { setupFakeApi } from 'frontend/tests/helpers/fake-api';
import { authenticateSession } from 'ember-simple-auth/test-support';

// Every page is opened with real records, and must show the text next to it.
const PROFILE = '/app/v1/businesses/1';
const HOME = '/customer/fresh/home';

const STAFF_PAGES = {
  '/account': 'Email',
  '/admins': 'Emil Employee',
  '/admins/2/profile': 'Emil Employee',
  '/admins/create': 'Create',
  '/bookings': 'Emil Employee',
  '/bookings/1/profile': 'Haircut',
  '/bookings/1/update': 'CHANGE BOOKING',
  '/bookings/create': 'CREATE NEW BOOKING',
  '/employees': 'Emil Employee',
  '/employees/2/bookings': 'Haircut',
  '/employees/2/images': '',
  '/employees/2/profile': 'Emil Employee',
  '/employees/2/reviews': 'Haircut',
  '/employees/2/schedule': 'Schedules at Venues',
  '/employees/2/settings': 'Haircut',
  '/employees/create': 'Create',
  '/legal-documents/about-business': 'Save',
  '/legal-documents/faq': 'Parking?',
  '/legal-documents/privacy-policy': 'Privacy Policy',
  '/legal-documents/terms-of-service': 'Terms',
  '/managers': 'Emil Employee',
  '/managers/2/profile': 'Emil Employee',
  '/managers/create': 'Create',
  '/messaging': 'Carla Customer',
  '/messaging/1/index': 'Are you open tomorrow?',
  '/mobile-app': 'Mobile App Color',
  '/notifications': 'Closed on Friday',
  '/notifications/1/profile': 'Closed on Friday',
  '/notifications/create': 'User Type',
  '/payouts': 'Payouts',
  '/readiness': 'Business Data',
  '/reviews': 'Haircut',
  '/reviews/1/profile': 'Lovely',
  '/reviews/1/update': 'Rating:',
  '/reviews/create': '',
  '/services': 'Haircut',
  '/services/1/images': '',
  '/services/1/profile': 'Haircut',
  '/services/1/reviews': 'Haircut',
  '/services/1/settings': 'Main venue',
  '/services/1/update': 'Duration in Minutes',
  '/services/create': 'Duration in Minutes',
  '/transactions': 'Carla Customer',
  '/transactions/1/profile': 'Carla Customer',
  '/update': 'Address 1',
  '/users': 'Carla Customer',
  '/users/3/bookings': 'Haircut',
  '/users/3/profile': 'Carla Customer',
  '/users/3/reviews': 'Haircut',
  '/venues': 'Main venue',
  '/venues/1/bookings': 'Haircut',
  '/venues/1/images': '',
  '/venues/1/profile': '1 Main Street',
  '/venues/1/schedule': '08:00',
  '/venues/1/settings': 'Haircut',
  '/venues/1/update': 'Address 1',
  '/venues/create': 'Address 1',
  '/verification': 'erif',
  '/web-widget': 'Installation instructions',
};

const CUSTOMER_PAGES = {
  '/bookings': 'Haircut',
  '/bookings/1/profile': 'Haircut',
  '/bookings/1/done': '',
  '/bookings/1/error': '',
  '/bookings/create': 'NEW BOOKING',
  '/employees/2/profile': 'Emil Employee',
  '/messaging': '',
  '/messaging/1/index': 'Are you open tomorrow?',
  '/payment-methods': '',
  '/services/1/profile': 'Haircut',
  '/venues': 'Main venue',
  '/venues/1/profile': 'Main venue',
};

const REGISTRATION_PAGES = {
  '/app/v1/businesses': 'Fresh Business',
  '/app/v1/registration/welcome': '',
  '/app/v1/registration/business-details': 'Company Legal Name',
  '/app/v1/registration/venue-details': 'Venue',
  '/app/v1/registration/done': 'CONTINUE',
};

const VISITOR_PAGES = {
  '/login/v1': 'Sign in',
  '/signup': 'Create Account',
  '/signup/code/new%40example.test/code': 'new@example.test',
  '/invite/1/new%40example.test/code': 'Sign up',
  '/customer/fresh/login/': 'Phone Login',
  '/customer/fresh/home/services/1/profile': 'Haircut',
  '/customer/fresh/home/bookings/create': 'NEW BOOKING',
  '/no-such-page': '',
};

module('Acceptance | pages', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    setupFakeApi(this.owner);
  });

  function testPages(who, prefix, pages, isSignedIn = true) {
    for (const [path, text] of Object.entries(pages)) {
      test(`${who}: ${prefix}${path}`, async function (assert) {
        if (isSignedIn) {
          await authenticateSession({ access_token: 'test' });
        }
        await visit(prefix + path);

        const url = (prefix + path).replace(/\/$/, '');
        assert.ok(currentURL().startsWith(url), currentURL());
        assert.dom(this.element).includesText(text);
      });
    }
  }

  testPages('staff', PROFILE, STAFF_PAGES);
  testPages('customer', HOME, CUSTOMER_PAGES);
  testPages('owner', '', REGISTRATION_PAGES);
  testPages('visitor', '', VISITOR_PAGES, false);
});
