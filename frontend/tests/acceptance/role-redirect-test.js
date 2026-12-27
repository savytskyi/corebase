import { module, test } from 'qunit';
import { visit, currentURL } from '@ember/test-helpers';
import { setupApplicationTest } from 'frontend/tests/helpers';
import { authenticateSession } from 'ember-simple-auth/test-support';
import ApplicationAdapter from 'frontend/adapters/application';

const records = {
  users: {
    id: '2',
    type: 'users',
    attributes: { full_name: 'Staff Member', is_employee: true },
  },
  businesses: {
    id: '1',
    type: 'businesses',
    attributes: { user_id: 1, display_name: 'Business', url_handle: 'b' },
  },
};

module('Acceptance | role redirect', function (hooks) {
  setupApplicationTest(hooks);

  hooks.beforeEach(function () {
    this.owner.register(
      'adapter:application',
      class extends ApplicationAdapter {
        async ajax(url) {
          const path = new URL(url, 'http://localhost').pathname;
          const [resource, id] = path.split('/v1/')[1].split('/');
          const record = records[resource];
          return { data: id ? record : record ? [record] : [] };
        }
      },
    );
  });

  test('an employee opening an owner page is sent to bookings', async function (assert) {
    await authenticateSession({ access_token: 'test' });
    await visit('/app/v1/businesses/1/payouts');
    assert.strictEqual(currentURL(), '/app/v1/businesses/1/bookings');
  });
});
