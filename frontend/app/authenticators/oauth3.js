import TokenAuthenticator from 'frontend/lib/token-authenticator';
import apiUrl from 'frontend/utils/api-url';

// A new business owner, with the code from the confirmation email and the password
// chosen at signup: the link alone does not show who asked for the account.
export default class SignupCodeAuthenticator extends TokenAuthenticator {
  serverTokenEndpoint = apiUrl('/users/email-confirmation');
  fields = {
    email: 'identification',
    one_time_password: 'verificationCode',
  };
  sendsPassword = true;
}
