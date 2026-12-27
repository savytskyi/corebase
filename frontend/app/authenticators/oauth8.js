import TokenAuthenticator from 'frontend/lib/token-authenticator';
import apiUrl from 'frontend/utils/api-url';

// An invited member of staff who creates an account.
export default class InviteSignupAuthenticator extends TokenAuthenticator {
  serverTokenEndpoint = apiUrl('/users/invite/signup');
  fields = {
    email: 'identification',
    phone_number: 'phoneNumber',
    full_name: 'fullName',
    invite_code: 'invite_code',
    business_id: 'business_id',
  };
  sendsPassword = true;
}
