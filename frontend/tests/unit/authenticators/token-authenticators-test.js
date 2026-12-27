import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';
import { startFakeFetch } from 'frontend/tests/helpers/fake-fetch';

const identification = 'a@example.test';
const CASES = {
  oauth3: {
    credentials: [{ identification, verificationCode: '1' }, 'password'],
    path: '/users/email-confirmation',
    sent: {
      email: identification,
      one_time_password: '1',
      password: 'password',
    },
  },
  oauth5: {
    credentials: [
      { identification, verificationCode: '1', businessUrlHandle: 'fresh' },
    ],
    path: '/users/phone-verification',
    sent: {
      phone_number: identification,
      verification_code: '1',
      business_url_handle: 'fresh',
      request_new_token: 'true',
    },
  },
  oauth6: {
    credentials: [{ identification, verificationCode: '1', businessId: 1 }],
    path: '/users/email-confirmation',
    sent: {
      email: identification,
      one_time_password: '1',
      business_id: '1',
    },
  },
  oauth7: {
    credentials: [
      { identification, invite_code: 'i', business_id: '1' },
      'password',
    ],
    path: '/users/invite/login',
    sent: {
      email: identification,
      invite_code: 'i',
      business_id: '1',
      password: 'password',
    },
  },
  oauth8: {
    credentials: [
      {
        identification,
        invite_code: 'i',
        business_id: '1',
        phoneNumber: '+1',
        fullName: 'Ann Other',
      },
      'password',
    ],
    path: '/users/invite/signup',
    sent: {
      email: identification,
      phone_number: '+1',
      full_name: 'Ann Other',
      invite_code: 'i',
      business_id: '1',
      password: 'password',
    },
  },
};

module('Unit | Authenticators', function (hooks) {
  setupTest(hooks);

  for (const [name, { credentials, path, sent }] of Object.entries(CASES)) {
    test(`${name} sends what ${path} expects`, async function (assert) {
      const server = startFakeFetch();
      server.respond(200, { access_token: 'token' });
      try {
        const authenticator = this.owner.lookup(`authenticator:${name}`);
        await authenticator.authenticate(...credentials);
      } finally {
        server.stop();
      }

      const [{ url, options }] = server.requests;
      assert.ok(url.endsWith(path), url);
      const { grant_type, ...fields } = Object.fromEntries(
        new URLSearchParams(options.body),
      );
      assert.strictEqual(grant_type, 'password');
      assert.deepEqual(fields, sent);
    });
  }
});
