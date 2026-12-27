import { module, test } from 'qunit';
import { css } from 'frontend/helpers/css';

module('Unit | Helper | css', function () {
  test('writes declarations and drops anything else', function (assert) {
    assert.strictEqual(
      css([], { width: '20pt', color: '#554fd8' }).toString(),
      'width: 20pt; color: #554fd8;',
    );
    assert.strictEqual(
      css([], { color: 'red; background: url(x)', width: null }).toString(),
      '',
    );
  });
});
