import type { FirmMe, FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { FirmApi } from '../src/features/firm/api/firmApi';
import { FirmProvider } from '../src/features/firm/hooks/FirmProvider';
import { PlatformProvider } from '../src/platform';
import { type FakePlatform, createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';

export const MEMBER = '00000000-0000-4000-8000-0000000000a1';
export const FIRM = '00000000-0000-4000-8000-0000000000f1';

/** A signed-in member (made-up data). */
export function me(over: Partial<FirmMe> = {}): FirmMe {
  return {
    memberId: MEMBER,
    firmId: FIRM,
    displayName: 'Sample Member',
    roles: ['accountant'],
    permissions: ['firm.read', 'job.read'],
    csrfToken: 'csrf',
    ...over,
  };
}

let counter = 0;

/** A record envelope with made-up data. */
export function record(over: Partial<RecordEnvelope> & { data?: Record<string, unknown> } = {}) {
  counter += 1;
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
  const envelope: RecordEnvelope = {
    id,
    type: 'job',
    version: 3,
    firmId: FIRM,
    data: { title: `Job ${counter}` },
    status: { key: 'open', label: 'Open', tone: 'info' },
    actions: [],
    lock: null,
    ...over,
  };
  return envelope;
}

const never = () => vi.fn(() => Promise.reject(new Error('not faked')));

/** A fake API: every call fails until a test gives it an answer. */
export function fakeApi(over: Partial<FirmApi> = {}): FirmApi {
  return {
    me: never(),
    firm: never(),
    erasures: never(),
    requestErasure: never(),
    confirmErasure: never(),
    cancelErasure: never(),
    roles: never(),
    today: never(),
    handBack: never(),
    triage: never(),
    planner: never(),
    search: never(),
    clientOverview: never(),
    onboarding: never(),
    clientRail: never(),
    filingAuthority: never(),
    list: never(),
    get: never(),
    history: never(),
    edit: never(),
    transition: never(),
    triageCommand: never(),
    remove: never(),
    create: never(),
    sendProposal: never(),
    feeLetter: never(),
    changeProposalFees: never(),
    invitePortalAccess: never(),
    report: never(),
    exportReport: never(),
    capacitySettings: never(),
    calendar: never(),
    calendarMeeting: never(),
    saveMeeting: never(),
    cancelMeeting: never(),
    answerMeeting: never(),
    setCapacityHours: never(),
    plannerWeek: never(),
    movePlannerWork: never(),
    checklist: never(),
    saveChecklist: never(),
    comments: never(),
    addComment: never(),
    completeFile: never(),
    putFileBytes: never(),
    restoreFile: never(),
    markFileConfidential: never(),
    unmarkFileConfidential: never(),
    addAmlDocument: never(),
    fileVersions: never(),
    startFileVersion: never(),
    completeFileVersion: never(),
    markFilesVisited: never(),
    downloadFile: never(),
    fileStatement: never(),
    exportStatement: never(),
    exportFilesIndex: never(),
    saftReadiness: never(),
    accountMapping: never(),
    saveAccountMapping: never(),
    previewJournalImport: never(),
    journalImports: never(),
    journalLines: never(),
    confirmJournalImport: never(),
    discardJournalImport: never(),
    statementMatchingSettings: never(),
    setStatementMatchingSettings: never(),
    statementImports: never(),
    proposeStatementMatches: never(),
    statementMatches: never(),
    confirmStatementMatch: never(),
    rejectStatementMatch: never(),
    timesheet: never(),
    timesheetAction: never(),
    setAmlAnswers: never(),
    amlRounds: never(),
    lengthenAmlRetention: never(),
    holdAmlFile: never(),
    liftAmlHold: never(),
    setAmlCheck: never(),
    addAmlOwner: never(),
    recordPayment: never(),
    remindInvoice: never(),
    addInvoiceNote: never(),
    preferences: never(),
    updatePreferences: never(),
    controls: never(),
    setUrgentOnly: never(),
    unmute: never(),
    firmDefaults: never(),
    updateFirmDefaults: never(),
    devices: never(),
    registerDevice: never(),
    removeDevice: never(),
    inbox: never(),
    markNoticeRead: never(),
    accessLog: never(),
    clientExports: never(),
    startClientExport: never(),
    clientExportLink: never(),
    firmExports: never(),
    startFirmExport: never(),
    firmExportLink: never(),
    offboarding: never(),
    penalties: never(),
    workflows: never(),
    generateRecurring: never(),
    eventsUrl: () => 'http://localhost:8080/api/firm/v1/events',
    ...over,
  } as FirmApi;
}

export const screen = (sections: FirmScreen['sections'], partial?: string[]): FirmScreen =>
  partial ? { sections, partial } : { sections };

/** Renders under the app providers and a firm provider with the fake API. */
export function renderFirm(
  ui: ReactElement,
  api: FirmApi,
  member: FirmMe = me(),
  platform: FakePlatform = createFakePlatform(),
) {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
  return renderDom(
    <PlatformProvider adapters={platform}>
      <FirmProvider me={member} api={api}>
        {ui}
      </FirmProvider>
    </PlatformProvider>,
  );
}
