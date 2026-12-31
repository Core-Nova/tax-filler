/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- the services' JSON bodies are read field by field, as in individual/world.ts */
import { expect, test } from './base';

import { makeFirm } from './firm/world';
import { flagOff } from './individual/flags';
import {
  PERSON_NAME,
  bffCall,
  draftAndSendIndividualProposal,
  openPublicPage,
  portalSession,
  readPublicPage,
  selfSignUpLead,
  signProposalAsPerson,
  signUpFromPage,
} from './individual/world';

/**
 * V44: a private person accepts a proposal without asking for the work to start at once, reads the confirmation and
 * withdraws: nothing is owed and the receipt says by when anything paid comes back. Fictional data only.
 */
const INDIVIDUAL = { tag: '@individual' };

test(
  'a proposal accepted without the early start, then withdrawn',
  INDIVIDUAL,
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern; no fixture is used
  async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'API only: one run is enough');
    test.setTimeout(240_000);
    const firm = await makeFirm();
    const page = await openPublicPage(firm);
    if (!page) {
      test.skip(true, flagOff('portal.public_page'));
      return;
    }
    const open = await readPublicPage(page.slug);
    expect(open.body.trader.name).toBeTruthy();
    const person = await signUpFromPage(page.slug);
    if (!person) {
      test.skip(true, flagOff('portal.self_signup'));
      return;
    }
    const { clientId } = await selfSignUpLead(firm, person.account.email);
    const { tokens } = await portalSession(person.account, clientId);
    const proposalId = await draftAndSendIndividualProposal(firm, clientId);

    const signed = await signProposalAsPerson(tokens, clientId, proposalId, { early: false });
    expect(signed.status).toBe(200);
    const contract = signed.body.consumer.contract;
    expect(contract.earlyStart).toBe(false);
    expect(contract.started).toBe(false);
    expect(contract.canWithdraw).toBe(true);

    const path = `/api/portal/v1/proposals/${proposalId}`;
    const copy = await bffCall(tokens, 'GET', `${path}/contract`);
    expect(copy.status).toBe(200);
    expect(copy.body.document).toContain(PERSON_NAME);

    const withdrawn = await bffCall(tokens, 'POST', `${path}/withdrawal`, {
      statementVersion: signed.body.consumer.withdrawalStatement.version,
      consumerName: PERSON_NAME,
    });
    expect(withdrawn.status).toBe(200);
    const receipt = withdrawn.body.contract.withdrawal;
    expect(receipt.consumerName).toBe(PERSON_NAME);
    expect(receipt.settled).toBe(true);
    expect(receipt.refundBy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    if (receipt.payable) expect(Number(receipt.payable.amount)).toBe(0);
  },
);
