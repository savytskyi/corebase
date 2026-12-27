import { module, test } from 'qunit';
import Ember from 'ember';
import { setupTest } from 'frontend/tests/helpers';
import ENV from 'frontend/config/environment';
import { initialize } from 'frontend/instance-initializers/rollbar';

module('Unit | Service | rollbar', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    this.config = { ...ENV.rollbar };
    this.onerror = Ember.onerror;
    Ember.onerror = undefined;
  });

  hooks.afterEach(function () {
    Object.assign(ENV.rollbar, this.config);
    Ember.onerror = this.onerror;
  });

  test('errors that Ember catches are only reported when there is a token', function (assert) {
    const reported = [];
    const rollbar = this.owner.lookup('service:rollbar');
    rollbar.notifier = { error: (error) => reported.push(error.message) };
    initialize(this.owner);

    assert.throws(() => Ember.onerror(new Error('first')), /first/);
    assert.deepEqual(reported, []);

    ENV.rollbar.enabled = true;
    assert.throws(() => Ember.onerror(new Error('second')), /second/);
    assert.deepEqual(reported, ['second']);
  });

  test('reports name the person by id, and no address or code', function (assert) {
    const rollbar = this.owner.lookup('service:rollbar');
    rollbar.identify({ id: '3', email: 'person@example.test' });
    const { payload, transform } = rollbar.notifier.options;
    assert.deepEqual(payload.person, { id: '3' });

    const report = {
      request: {
        url: 'https://booking.test/signup/code/person@example.test/abc123?x=1',
      },
      body: {
        telemetry: [
          { body: { to: '/invite/1/person%40example.test/uuid' } },
          { body: { url: '/api/v1/users?search=person' } },
          { body: { from: '/app/v1/businesses/1/bookings' } },
        ],
      },
    };
    transform(report);
    assert.deepEqual(report, {
      request: { url: 'https://booking.test/signup/code/...' },
      body: {
        telemetry: [
          { body: { to: '/invite/...' } },
          { body: { url: '/api/v1/users?...' } },
          { body: { from: '/app/v1/businesses/1/bookings' } },
        ],
      },
    });
  });
});
