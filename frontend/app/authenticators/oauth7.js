import TokenAuthenticator from 'frontend/lib/token-authenticator';
import apiUrl from 'frontend/utils/api-url';

// An invited member of staff who has an account.
export default class InviteLoginAuthenticator extends TokenAuthenticator {
  serverTokenEndpoint = apiUrl('/users/invite/login');
  fields = {
    email: 'identification',
    invite_code: 'invite_code',
    business_id: 'business_id',
  };
  sendsPassword = true;
}
