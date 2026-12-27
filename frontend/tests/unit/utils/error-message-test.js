import { module, test } from 'qunit';
import errorMessage from 'frontend/utils/error-message';

module('Unit | Utility | error-message', function () {
  test('finds the text in every shape of a failed request', function (assert) {
    const cases = [
      [{ responseJSON: { error: 'Wrong code' } }, 'Wrong code'],
      [{ errors: ['Too short', 'Taken'] }, 'Too short, Taken'],
      [{ errors: [{ title: 'Bad', detail: 'Taken' }] }, 'Taken'],
      [new Error('Offline'), 'Offline'],
      [undefined, 'Please try again.'],
      [{ errors: [] }, 'Please try again.'],
    ];
    for (const [error, expected] of cases) {
      assert.strictEqual(errorMessage(error), expected);
    }
  });

  test('prefers what the server said to what ember-data makes of it', function (assert) {
    const error = Object.assign(
      new Error('Ember Data Request returned a 403'),
      {
        errors: [{ title: 'Ember Data Request returned a 403' }],
        payload: { error: 'Not enough permissions' },
      },
    );
    assert.strictEqual(errorMessage(error), 'Not enough permissions');
    error.payload = '<html>';
    assert.strictEqual(
      errorMessage(error),
      'Ember Data Request returned a 403',
    );
  });
});
