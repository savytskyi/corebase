import OAuth2PasswordGrant from 'ember-simple-auth/authenticators/oauth2-password-grant';
import apiUrl from 'frontend/utils/api-url';

// Staff, with email and password.
export default class PasswordAuthenticator extends OAuth2PasswordGrant {
  serverTokenEndpoint = apiUrl('/users/login');
}
