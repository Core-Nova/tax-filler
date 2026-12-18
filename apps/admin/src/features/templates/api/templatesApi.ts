import type { components } from '@taxfiller/api-types';

import { api } from '../../../api/http';
import type { EmailTemplate, Locale, TemplatePreview } from '../model/template';

type TemplateList = components['schemas']['AdminTemplateList'];
type TestSend = components['schemas']['AdminTestSend'];

const path = (name: string, locale: Locale) =>
  `/api/admin/templates/${encodeURIComponent(name)}/${locale}`;

export async function listTemplates(): Promise<EmailTemplate[]> {
  return (await api<TemplateList>('/api/admin/templates')).items;
}

export function previewTemplate(name: string, locale: Locale): Promise<TemplatePreview> {
  return api<TemplatePreview>(path(name, locale));
}

/** No body and no address: the service mails the signed-in admin's own verified address. */
export function testSendTemplate(name: string, locale: Locale): Promise<TestSend> {
  return api<TestSend>(`${path(name, locale)}/test-send`, { method: 'POST' });
}
