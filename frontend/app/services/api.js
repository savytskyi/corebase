import Service, { service } from '@ember/service';
import apiUrl from 'frontend/utils/api-url';

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

// Requests that are not reads or writes of a record; those go through the store.
export default class ApiService extends Service {
  @service session;

  get(path, query) {
    const params = new URLSearchParams(query);
    return this.request('GET', query ? `${path}?${params}` : path);
  }

  post(path, body = {}) {
    return this.request('POST', path, body);
  }

  // Resolves with the parsed body, or rejects with an ApiError worth showing.
  async request(
    method,
    path,
    body,
    authorization = this.session.authorization,
  ) {
    const headers = { Accept: 'application/json' };
    if (authorization) headers.Authorization = authorization;
    if (body) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await window.fetch(apiUrl(path), {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    await this.session.handleUnauthorized(response.status, authorization);
    const json = await response.json().catch(() => null);
    const error = json?.error ?? json?.errors;
    if (error || !response.ok) {
      const message = Array.isArray(error) ? error.join(', ') : error;
      throw new ApiError(
        message || `The server could not be reached (${response.status})`,
        response.status,
        json?.code,
      );
    }
    return json;
  }
}
