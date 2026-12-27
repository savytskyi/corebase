import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';
import { authenticateSession } from 'ember-simple-auth/test-support';
import { startFakeFetch } from 'frontend/tests/helpers/fake-fetch';

module('Unit | Service | api', function (hooks) {
  setupTest(hooks);

  hooks.beforeEach(function () {
    this.api = this.owner.lookup('service:api');
    this.server = startFakeFetch();
  });

  hooks.afterEach(function () {
    this.server.stop();
  });

  test('sends the token and the body', async function (assert) {
    await authenticateSession({ access_token: 'secret' });
    this.server.respond(200, { data: 1 });

    assert.deepEqual(await this.api.post('/users/x', { a: 1 }), { data: 1 });

    const [{ url, options }] = this.server.requests;
    assert.ok(url.endsWith('/users/x'), url);
    assert.strictEqual(options.method, 'POST');
    assert.strictEqual(options.headers.Authorization, 'Bearer secret');
    assert.strictEqual(options.body, '{"a":1}');
  });

  test('rejects with the reason, also when the status is 200', async function (assert) {
    this.server.respond(200, { error: 'Not today' });
    await assert.rejects(this.api.get('/x'), /Not today/);

    this.server.respond(422, { errors: ['One', 'Two'] });
    await assert.rejects(this.api.get('/x'), /One, Two/);

    this.server.respond(502, '<html>');
    await assert.rejects(this.api.get('/x'), /502/);
  });

  test('an authenticated action expires the current session on a 401', async function (assert) {
    await authenticateSession({ access_token: 'expired' });
    this.server.respond(401, { error: 'Please sign in' });
    await assert.rejects(this.api.post('/x'), /Please sign in/);
    assert.false(this.owner.lookup('service:session').isAuthenticated);
  });

  test('a delayed 401 from either transport leaves a newer session authenticated', async function (assert) {
    const session = this.owner.lookup('service:session');
    const adapter = this.owner.lookup('adapter:application');
    for (const [label, request] of [
      ['action', () => this.api.post('/x')],
      ['Ember Data', () => adapter.ajax('/x', 'GET')],
    ]) {
      await authenticateSession({ access_token: 'old' });
      let respond;
      window.fetch = () => new Promise((resolve) => (respond = resolve));
      const pending = request();
      await authenticateSession({ access_token: 'new' });
      respond(new Response('{"error":"Unauthorized"}', { status: 401 }));
      await assert.rejects(pending);
      assert.strictEqual(session.authorization, 'Bearer new', label);
    }
  });

  test('an anonymous 401 preserves the form error without invalidating the session', async function (assert) {
    const session = this.owner.lookup('service:session');
    session.invalidate = () => assert.step('invalidated');
    this.server.respond(401, { error: 'Unauthorized' });
    await assert.rejects(this.api.post('/x'), /Unauthorized/);
    assert.verifySteps([]);
  });

  test('concurrent 401s invalidate the session once', async function (assert) {
    const session = this.owner.lookup('service:session');
    const invalidate = session.invalidate.bind(session);
    session.invalidate = () => {
      assert.step('invalidate');
      return invalidate();
    };
    await authenticateSession({ access_token: 'expired' });
    this.server.respond(401, { error: 'Unauthorized' });
    const adapter = this.owner.lookup('adapter:application');
    await Promise.all([
      assert.rejects(this.api.post('/x')),
      assert.rejects(adapter.ajax('/x', 'GET')),
    ]);
    assert.verifySteps(['invalidate']);
    assert.false(session.isAuthenticated);
  });
});
