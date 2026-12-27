import TokenAuthenticator from 'frontend/lib/token-authenticator';
import apiUrl from 'frontend/utils/api-url';

// A customer, with a code sent to their email address.
export default class EmailCodeAuthenticator extends TokenAuthenticator {
  serverTokenEndpoint = apiUrl('/users/email-confirmation');
  fields = {
    email: 'identification',
    one_time_password: 'verificationCode',
    business_id: 'businessId',
    business_url_handle: 'businessUrlHandle',
  };
}
