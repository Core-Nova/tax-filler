import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { PortalApi } from '../src/features/portal/api/portalApi';
import { PortalProvider } from '../src/features/portal/hooks/PortalProvider';
import type {
  PortalEntity,
  PortalHome,
  PortalTodo,
  RecordEnvelope,
  RecordPage,
} from '../src/features/portal/model/types';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';

export const FIRM = '00000000-0000-4000-8000-0000000000f1';
export const CLIENT_A = '00000000-0000-4000-8000-0000000000c1';
export const CLIENT_B = '00000000-0000-4000-8000-0000000000c2';

/** An entity of the contact (made-up data). */
export const entity = (name: string, clientId = CLIENT_A, id = `e-${name}`): PortalEntity => ({
  id,
  name,
  clientId,
  kind: 'company',
});

let counter = 0;

/** A record envelope with made-up data. */
export function envelope(
  type: string,
  data: Record<string, unknown>,
  over: Partial<RecordEnvelope> = {},
): RecordEnvelope {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    type,
    version: 1,
    firmId: FIRM,
    data,
    status: { key: 'issued', label: 'Issued', tone: 'info' },
    actions: [],
    lock: null,
    ...over,
  } as RecordEnvelope;
}

export const page = (items: RecordEnvelope[]): RecordPage => ({ items, nextCursor: null });

export const todo = (over: Partial<PortalTodo> & Pick<PortalTodo, 'kind' | 'id'>): PortalTodo => ({
  title: `To-do ${over.id}`,
  ...over,
});

/** A home as the BFF answers it: `todos` in rank order, the head as `first`, the rest as `waiting`. */
export const homeOf = (todos: PortalTodo[], over: Partial<PortalHome> = {}): PortalHome => {
  const [first, ...waiting] = todos;
  return { todos, ...(first ? { first } : {}), waiting, ...over };
};

const never = () => vi.fn(() => Promise.reject(new Error('not faked')));

/** A fake API: every call fails until a test gives it an answer. */
export function fakePortalApi(over: Partial<PortalApi> = {}): PortalApi {
  return {
    home: never(),
    entities: never(),
    account: never(),
    branding: never(),
    documents: never(),
    uploadTarget: never(),
    putBytes: never(),
    completeUpload: never(),
    messages: never(),
    sendMessage: never(),
    chatState: never(),
    markChatRead: never(),
    eventsUrl: () => 'http://localhost:8080/api/portal/v1/events',
    invoices: never(),
    invoice: never(),
    pay: never(),
    approve: never(),
    away: never(),
    feedbackPrompt: never(),
    rateFeedback: never(),
    ...over,
  } as PortalApi;
}

/** Renders under the app providers, a portal provider and a fake device (camera, files). */
export function renderPortal(
  ui: ReactElement,
  api: PortalApi,
  entities: PortalEntity[] = [],
  platform: FakePlatform = createFakePlatform(),
) {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
  return renderDom(
    <PlatformProvider adapters={platform}>
      <PortalProvider api={api} entities={entities}>
        {ui}
      </PortalProvider>
    </PlatformProvider>,
  );
}
