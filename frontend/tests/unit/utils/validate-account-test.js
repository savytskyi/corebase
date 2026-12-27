import { module, test } from 'qunit';
import validateAccount from 'frontend/utils/validate-account';

const account = {
  email: 'jane@example.test',
  password: 'eight ch',
  phoneNumber: '+12025550101',
  isPhoneValid: true,
  fullName: 'Jane Doe',
};

module('Unit | Utility | validate-account', function () {
  test('passwords have at least eight characters, like on the server', function (assert) {
    assert.strictEqual(validateAccount(account), null);
    assert.ok(
      validateAccount({ ...account, password: 'seven c' }).includes('password'),
    );
    assert.ok(validateAccount({ ...account, password: undefined }));
  });
});
