import { module, test } from 'qunit';
import { visit, currentURL } from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import { authenticateSession } from 'ember-simple-auth/test-support';
import ApplicationAdapter from 'frontend/adapters/application';
import { resolve } from 'rsvp';

// A brand-new business: no Stripe account, no subscription, no approval.
const user = {
  id: '1',
  type: 'users',
  attributes: {
    full_name: 'New Owner',
    email: 'owner@example.test',
    is_root_user: true,
    is_owner: true,
  },
};
const business = {
  id: '1',
  type: 'businesses',
  attributes: {
    user_id: 1,
    display_name: 'Fresh Business',
    url_handle: 'fresh',
    currency_code: 'USD',
    currency_symbol: '$',
    country: 'US',
  },
};
const venue = {
  id: '1',
  type: 'venues',
  attributes: { business_id: 1, display_name: 'Main venue' },
};
const service = {
  id: '1',
  type: 'services',
  attributes: {
    business_id: 1,
    display_name: 'Haircut',
    description: 'x',
    price_in_cents: 2000,
    duration_in_minutes: 30,
  },
};

function respond(url) {
  const path = new URL(url, 'http://localhost').pathname.split('/v1/')[1];
  const [resource, id] = path.split('/');
  const all = {
    users: [user],
    businesses: [business],
    venues: [venue],
    services: [service],
    'legal-documents': [
      { id: '1', type: 'legal-documents', attributes: { business_id: 1 } },
    ],
  };
  const list = all[resource] || [];
  return { data: id ? list[0] : list };
}

module(
  'Acceptance | smoke (self-hosted, cash-only business)',
  function (hooks) {
    setupApplicationTest(hooks);

    hooks.beforeEach(function () {
      this.owner.register(
        'adapter:application',
        class extends ApplicationAdapter {
          ajax(url) {
            return resolve(respond(url));
          }
        },
      );
    });

    const ownerPages = [
      '/app/v1/businesses',
      '/app/v1/registration/business-details',
      '/app/v1/businesses/1/readiness',
      '/app/v1/businesses/1/update',
      '/app/v1/businesses/1/mobile-app',
      '/app/v1/businesses/1/payouts',
      '/app/v1/businesses/1/services/1/profile',
    ];

    ownerPages.forEach((url) => {
      test('owner can open ' + url, async function (assert) {
        await authenticateSession({ access_token: 'test' });
        await visit(url);
        assert.ok(currentURL().startsWith(url), currentURL());
      });
    });

    const customerPages = [
      '/customer/fresh/home/bookings/create',
      '/customer/fresh/home/payment-methods',
    ];

    customerPages.forEach((url) => {
      test('customer can open ' + url, async function (assert) {
        await authenticateSession({ access_token: 'test' });
        await visit(url);
        assert.ok(currentURL().startsWith(url), currentURL());
        assert.dom('#card-element').doesNotExist();
      });
    });

    ['/login/v1', '/signup', '/customer/fresh/login/'].forEach((url) => {
      test('visitor can open ' + url, async function (assert) {
        await visit(url);
        assert.ok(
          currentURL().startsWith(url.replace(/\/$/, '')),
          currentURL(),
        );
      });
    });
  },
);
