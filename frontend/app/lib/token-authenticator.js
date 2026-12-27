import OAuth2PasswordGrant from 'ember-simple-auth/authenticators/oauth2-password-grant';

// Base of the ways to sign in that need more than a name and a password. They
// are called with an object of credentials instead of the name:
//
//   session.authenticate('authenticator:oauth5', { identification, ... })
//
// The names of the authenticators are stored in people's browsers together with
// their session, so renaming one signs everybody out who used it.
export default class TokenAuthenticator extends OAuth2PasswordGrant {
  // Request field: name of the credential sent in it.
  fields = {};
  // Always sent.
  extraFields = {};
  sendsPassword = false;

  makeRequest(url, data, headers = {}) {
    const { username, password, ...request } = data;
    const credentials = username ?? {};
    for (const [field, name] of Object.entries(this.fields)) {
      if (credentials[name] !== null && credentials[name] !== undefined) {
        request[field] = credentials[name];
      }
    }
    if (this.sendsPassword && password !== undefined) {
      request.password = password;
    }
    return super.makeRequest(url, { ...request, ...this.extraFields }, headers);
  }
}
