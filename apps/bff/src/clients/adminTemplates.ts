import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** notification-service's admin template API (X18), called with the signed-in admin's own token. */
export interface AdminTemplatesClient {
  list(token: string): Promise<UpstreamResponse>;
  preview(token: string, name: string, locale: string): Promise<UpstreamResponse>;
  testSend(token: string, name: string, locale: string): Promise<UpstreamResponse>;
}

const part = (value: string) => encodeURIComponent(value);

export class HttpAdminTemplatesClient implements AdminTemplatesClient {
  constructor(private readonly notificationUrl: string) {}

  list(token: string) {
    return this.call(token, 'GET', '/v1/admin/templates');
  }
  preview(token: string, name: string, locale: string) {
    return this.call(token, 'GET', `/v1/admin/templates/${part(name)}/${part(locale)}`);
  }
  testSend(token: string, name: string, locale: string) {
    return this.call(token, 'POST', `/v1/admin/templates/${part(name)}/${part(locale)}/test-send`);
  }

  private call(token: string, method: string, path: string) {
    return callJson({ baseUrl: this.notificationUrl, token, method, path });
  }
}
