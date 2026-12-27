import { module, test } from 'qunit';
import ENV from 'frontend/config/environment';
import {
  isTurnstileEnabled,
  renderTurnstile,
  resetTurnstile,
} from 'frontend/utils/turnstile';

module('Unit | Utility | turnstile', function (hooks) {
  let originalSiteKey;
  let originalTurnstile;

  hooks.beforeEach(function () {
    originalSiteKey = ENV.APP.turnstile_site_key;
    originalTurnstile = window.turnstile;
  });

  hooks.afterEach(function () {
    ENV.APP.turnstile_site_key = originalSiteKey;
    window.turnstile = originalTurnstile;
    const element = document.getElementById('turnstile-test');
    if (element !== null && element !== undefined) {
      element.remove();
    }
  });

  test('is disabled when no site key is configured', function (assert) {
    ENV.APP.turnstile_site_key = null;

    assert.false(isTurnstileEnabled());
  });

  test('renders widget and forwards token callbacks', async function (assert) {
    ENV.APP.turnstile_site_key = 'site-key';
    const element = document.createElement('div');
    element.id = 'turnstile-test';
    document.body.appendChild(element);

    const tokens = [];
    let errorCalled = false;
    window.turnstile = {
      render(renderElement, options) {
        assert.strictEqual(renderElement, element);
        assert.strictEqual(options.sitekey, 'site-key');

        options.callback('token');
        options['expired-callback']();
        options['error-callback']();

        return 'widget-id';
      },
    };

    const widgetId = await renderTurnstile(element, {
      onToken(token) {
        tokens.push(token);
      },
      onError() {
        errorCalled = true;
      },
    });

    assert.strictEqual(widgetId, 'widget-id');
    assert.strictEqual(element.dataset.turnstileWidgetId, 'widget-id');
    assert.deepEqual(tokens, ['token', null, null]);
    assert.true(errorCalled);
    assert.true(isTurnstileEnabled());
  });

  test('resets rendered widget', function (assert) {
    const reset = [];
    window.turnstile = { reset: (widgetId) => reset.push(widgetId) };

    resetTurnstile('widget-id');

    assert.deepEqual(reset, ['widget-id']);
  });
});
