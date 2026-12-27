import JSONAPIAdapter from '@ember-data/adapter/json-api';
import AdapterError from '@ember-data/adapter/error';
import ENV from 'frontend/config/environment';
import { service } from '@ember/service';

export default class ApplicationAdapter extends JSONAPIAdapter {
  @service session;
  @service currentBusiness;

  host = ENV.APP.api_host;
  namespace = ENV.APP.api_prefix;

  async _fetchRequest(options) {
    const authorization = options.headers?.Authorization;
    const response = await super._fetchRequest(options);
    await this.session.handleUnauthorized(response.status, authorization);
    return response;
  }

  handleResponse(status, headers, payload, ...rest) {
    const response = super.handleResponse(status, headers, payload, ...rest);
    if (response instanceof AdapterError) {
      response.payload = payload; // has a code where the app can do something about it
    }
    return response;
  }

  // Removing some records takes the current password, if the person signed in a while ago:
  // destroyRecord({ adapterOptions: { currentPassword } })
  deleteRecord(store, type, snapshot) {
    const { id, modelName, adapterOptions } = snapshot;
    if (!adapterOptions?.currentPassword) {
      return super.deleteRecord(store, type, snapshot);
    }
    const url = this.buildURL(modelName, id, snapshot, 'deleteRecord');
    return this.ajax(url, 'DELETE', {
      data: { current_password: adapterOptions.currentPassword },
    });
  }

  get headers() {
    const headers = {};
    // Tells the server which business a person is viewed or removed in.
    if (this.currentBusiness.id) {
      headers.business_id = this.currentBusiness.id;
    }
    const authorization = this.session.authorization;
    if (authorization) headers.Authorization = authorization;
    return headers;
  }
}
