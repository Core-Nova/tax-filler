import { describe, expect, it } from 'vitest';
import { handoffCodeFrom } from '../src/documents/handoff';
import { isAppScheme, resolveLink } from '../src/features/links/model/deepLink';

const ID = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';
const CODE = 'abCD1234-efgh_5678';

describe('deep link parser', () => {
  it('opens firm records from the three address forms', () => {
    const want = `/firm/record/jobs/${ID}`;
    expect(resolveLink(`taxfiller://firm/jobs/${ID}`)).toBe(want);
    expect(resolveLink(`https://app.example.test/firm/jobs/${ID}`)).toBe(want);
    expect(resolveLink(`/firm/jobs/${ID}`)).toBe(want);
    expect(resolveLink(`/firm/requests/${ID}`)).toBe(`/firm/record/requests/${ID}`);
    expect(resolveLink(`/firm/proposals/${ID}`)).toBe(`/firm/record/proposals/${ID}`);
  });

  it('opens /firm/records/{type}/{id} and sends a bare record reference to the firm home', () => {
    expect(resolveLink(`/firm/records/clients/${ID}`)).toBe(`/firm/record/clients/${ID}`);
    expect(resolveLink(`taxfiller://firm/records/jobs/${ID}`)).toBe(`/firm/record/jobs/${ID}`);
    expect(resolveLink(`/firm/records/${ID}`)).toBe('/firm');
    expect(resolveLink(`/firm/records/nonsense/${ID}`)).toBe('/firm');
  });

  it('maps the other catalogue links to the screens that exist', () => {
    expect(resolveLink('/firm/today')).toBe('/firm');
    expect(resolveLink('/firm/time')).toBe('/firm/time');
    expect(resolveLink(`/firm/aml/${ID}`)).toBe('/firm/aml');
    expect(resolveLink(`/firm/invoices/${ID}`)).toBe('/firm/billing');
    expect(resolveLink(`/firm/approvals/${ID}`)).toBe('/firm');
    expect(resolveLink('/portal')).toBe('/portal');
    expect(resolveLink(`/portal/messages/${ID}`)).toBe('/portal/messages');
    expect(resolveLink(`/portal/requests/${ID}`)).toBe('/portal');
    expect(resolveLink(`/portal/approvals/${ID}`)).toBe('/portal');
    expect(resolveLink(`/portal/invoices/${ID}`)).toBe(`/portal/invoices/${ID}`);
  });

  it('routes delegation invitations, on the phone scheme and on the web path', () => {
    const want = `/accountant/invitations/accept?code=${CODE}`;
    expect(resolveLink(`taxfiller://accountant/invitations/accept?code=${CODE}`)).toBe(want);
    expect(resolveLink(`https://app.example.test/accountant/invitations/accept?code=${CODE}`)).toBe(
      want,
    );
    expect(resolveLink('/accountant/invitations/accept')).toBeNull();
    expect(resolveLink('/accountant/invitations/accept?code=a')).toBeNull();
  });

  it('routes firm invitations to the join page with the code', () => {
    expect(resolveLink(`taxfiller://firm/invitations/accept?code=${CODE}`)).toBe(
      `/join-firm?code=${CODE}`,
    );
    expect(resolveLink('/firm/invitations/accept')).toBeNull();
    expect(resolveLink(`/firm/invitations/other?code=${CODE}`)).toBeNull();
  });

  it('routes portal invitations to the join page on the phone scheme and on the web path', () => {
    const want = `/join-portal?code=${CODE}`;
    expect(resolveLink(`taxfiller://portal/invitations/accept?code=${CODE}`)).toBe(want);
    expect(resolveLink(`https://app.example.test/portal/invitations/accept?code=${CODE}#x`)).toBe(
      want,
    );
    expect(resolveLink('/portal/invitations/accept?code=ab~c.d-e_f')).toBe(
      '/join-portal?code=ab~c.d-e_f',
    );
    expect(resolveLink('/portal/invitations/accept')).toBeNull();
    expect(resolveLink('/portal/invitations/accept?code=a')).toBeNull();
    expect(resolveLink(`/portal/invitations/other?code=${CODE}`)).toBeNull();
    expect(resolveLink(`/portal/invitations/accept/x?code=${CODE}`)).toBeNull();
    expect(resolveLink(`/portal/invitations?code=${CODE}`)).toBeNull();
  });

  it('routes the QR hand-off to the documents screen', () => {
    const want = `/documents?handoff=${CODE}`;
    expect(resolveLink(`taxfiller://handoff?code=${CODE}`)).toBe(want);
    expect(resolveLink(`/documents/handoff?code=${CODE}`)).toBe(want);
    expect(resolveLink(`https://app.example.test/documents/handoff?code=${CODE}#x`)).toBe(want);
    expect(resolveLink('/documents/handoff')).toBeNull();
    expect(resolveLink('/documents')).toBe('/documents');
  });

  it('recognises the app scheme', () => {
    expect(isAppScheme('taxfiller://firm/time')).toBe(true);
    expect(isAppScheme('TaxFiller://firm/time')).toBe(true);
    expect(isAppScheme('https://x.test/firm/time')).toBe(false);
  });

  it.each([
    '',
    '   ',
    'javascript:alert(1)',
    '//evil.test/firm/time',
    'https://app.example.test/../firm/time',
    '/firm/../secret',
    '/firm/%2e%2e/jobs',
    '/firm/jobs/..',
    '/firm\\time',
    '/firm/jobs/a%2Fb',
    '/firm/jobs/%E0%A4%A',
    '/firm/jobs/-bad',
    '/firm/jobs/has space',
    '/unknown/path',
    '/firm/clients',
    '/portal/invoices/x/y',
    'ftp://host/firm',
    'exp://host/--/firm',
    `/firm/${'a/'.repeat(2000)}`,
  ])('refuses %j', (raw) => {
    expect(resolveLink(raw)).toBeNull();
  });

  it('never returns anything but an app route', () => {
    for (const raw of [`/firm/jobs/${ID}`, `taxfiller://handoff?code=${CODE}`, '/portal']) {
      expect(resolveLink(raw)?.startsWith('/')).toBe(true);
    }
  });
});

describe('deep links to firm conversations, portal records and the own return', () => {
  it('opens the firm areas, the inbox and a conversation in it', () => {
    expect(resolveLink('taxfiller://firm/calendar')).toBe('/firm/calendar');
    expect(resolveLink('/firm/registers')).toBe('/firm/registers');
    expect(resolveLink('/firm/settings')).toBe('/firm/settings');
    expect(resolveLink('/firm/inbox')).toBe('/firm/inbox');
    expect(resolveLink(`taxfiller://firm/threads/${ID}`)).toBe(`/firm/inbox?thread=${ID}`);
    expect(resolveLink(`/firm/inbox?client=${ID}&thread=${ID}`)).toBe(
      `/firm/inbox?client=${ID}&thread=${ID}`,
    );
    // ids that are not uuids are dropped from the inbox query, and a thread needs one
    expect(resolveLink('/firm/inbox?thread=nope&client=<x>')).toBe('/firm/inbox');
    expect(resolveLink('/firm/threads/not-a-uuid')).toBeNull();
    expect(resolveLink(`/firm/threads/${ID}/x`)).toBeNull();
    expect(resolveLink('/firm/calendar/x')).toBeNull();
  });

  it('opens portal records and areas', () => {
    expect(resolveLink(`taxfiller://portal/proposals/${ID}`)).toBe(`/portal/proposals/${ID}`);
    expect(resolveLink(`/portal/poas/${ID}`)).toBe(`/portal/poas/${ID}`);
    expect(resolveLink('/portal/poas')).toBe('/portal/poas');
    expect(resolveLink('/portal/return')).toBe('/portal/return');
    expect(resolveLink('/portal/documents')).toBe('/portal/documents');
    expect(resolveLink('/portal/notifications')).toBe('/portal/notifications');
    expect(resolveLink(`taxfiller://portal/messages/${ID}`)).toBe('/portal/messages');
    expect(resolveLink(`/portal/return/${ID}`)).toBeNull();
    expect(resolveLink('/portal/proposals/-bad')).toBeNull();
  });

  it("sends the person's own return to the home screen", () => {
    expect(resolveLink('taxfiller://return')).toBe('/');
    expect(resolveLink('/return/x')).toBeNull();
  });
});

describe('one-time codes in links', () => {
  // one-time codes are random URL-safe base64, so about one in 32 starts with "-" or "_"
  it.each(['_', '-'])('keeps a one-time code that starts with "%s"', (first) => {
    const code = `${first}AbCd1234-efgh_5678`;
    expect(resolveLink(`/firm/invitations/accept?code=${code}`)).toBe(`/join-firm?code=${code}`);
    expect(resolveLink(`/portal/invitations/accept?code=${code}`)).toBe(
      `/join-portal?code=${code}`,
    );
    expect(resolveLink(`/accountant/invitations/accept?code=${code}`)).toBe(
      `/accountant/invitations/accept?code=${code}`,
    );
    expect(resolveLink(`/documents/handoff?code=${code}`)).toBe(`/documents?handoff=${code}`);
    expect(handoffCodeFrom(code)).toBe(code);
  });
});
