import TokenAuthenticator from 'frontend/lib/token-authenticator';
import apiUrl from 'frontend/utils/api-url';

// A customer, with a code sent to their phone.
export default class PhoneCodeAuthenticator extends TokenAuthenticator {
  serverTokenEndpoint = apiUrl('/users/phone-verification');
  fields = {
    phone_number: 'identification',
    verification_code: 'verificationCode',
    business_id: 'businessId',
    business_url_handle: 'businessUrlHandle',
  };
  extraFields = { request_new_token: true };
}
