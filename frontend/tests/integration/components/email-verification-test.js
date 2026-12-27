import { module, test } from 'qunit';
import { click, fillIn, render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { setupRenderingTest } from 'frontend/tests/helpers';

module('Integration | Component | users/email-verification', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    const test = this;
    this.posts = [];
    this.fail = null;
    this.owner.register(
      'service:api',
      class extends Service {
        async post(path, body) {
          test.posts.push([path, body.email, body.one_time_password]);
          test.currentPassword = body.current_password;
          if (test.fail) {
            throw Object.assign(new Error(test.fail), { code: test.code });
          }
          return {};
        }
      },
    );
    this.owner.register(
      'service:features',
      class extends Service {
        email = test.hasEmail ?? true;
      },
    );
    this.user = this.owner.lookup('service:store').createRecord('user', {
      email: 'old@example.test',
      isEmailVerified: true,
    });
  });

  test('a changed address is confirmed with the code sent to it', async function (assert) {
    await render(hbs`<Users::EmailVerification @user={{this.user}}/>`);
    assert.dom(this.element).includesText('confirmed');
    assert.strictEqual(this.element.querySelector('button'), null);

    this.user.email = 'new@example.test';
    await settled();
    await click('button');
    await fillIn('#email_verification', ' abc123 ');
    this.fail = 'Incorrect credentials';
    await click('button');
    assert.dom('.text-danger').includesText('Incorrect credentials');

    this.fail = null;
    await click('button');
    assert.dom('.badge-success').exists();
    assert.deepEqual(this.posts, [
      ['/users/email-login', 'new@example.test', undefined],
      ['/users/email-confirmation', 'new@example.test', 'abc123'],
      ['/users/email-confirmation', 'new@example.test', 'abc123'],
    ]);
  });

  test('nothing is offered by a server that sends no email', async function (assert) {
    this.hasEmail = false;
    this.user.isEmailVerified = false;
    this.user.email = 'new@example.test';
    await render(hbs`<Users::EmailVerification @user={{this.user}}/>`);
    assert.dom(this.element).includesText('does not send emails');
    assert.dom('button').doesNotExist();
  });

  test('the current password is asked for once the server wants it', async function (assert) {
    await render(hbs`<Users::EmailVerification @user={{this.user}}/>`);
    this.user.email = 'new@example.test';
    await settled();
    assert.dom('input').doesNotExist();

    this.fail = 'Please enter your current password';
    this.code = 'current_password_required';
    await click('button');
    assert.strictEqual(this.currentPassword, undefined);
    assert.dom('.text-danger').includesText(this.fail);

    this.fail = null;
    await fillIn('input[type=password]', 'secret');
    await click('button');
    assert.strictEqual(this.currentPassword, 'secret');
    assert.dom('#email_verification').exists();
  });
});
