/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/restrict-template-expressions -- the BFF's JSON bodies are read field by field in the journey, as in firm/world.ts */
import { expect, test } from './base';

import { makeFirm } from './firm/world';
import { flagOff } from './individual/flags';
import {
  RETURN_YEAR,
  bffCall,
  draftAndSendIndividualProposal,
  openPublicPage,
  portalSession,
  readPublicPage,
  selfSignUpLead,
  signProposalAsPerson,
  signUpFromPage,
  walkQuestionnaire,
} from './individual/world';

/**
 * AF63 (preparation): the API half of the individual client journey, from a public page to the journey stepper, with no
 * browser: a person signs up on a firm's page, verifies her address, appears in the firm as a prospect with a lead of
 * source `self_signup`, the firm drafts and sends the individual proposal, she signs it, starts and answers her
 * questionnaire and reads the journey. The screens (axe in both themes, phone and desktop, the keyboard walk, the rejected
 * file, the firm filing, approval and payment, the second run with a salary and a child ending in a refund) come with the
 * screens; this file asserts only on the API.
 *
 * Needs the journey flags on in the stack (`pnpm dev:stack -- --e2e` sets them, packages/e2e/README.md, "Individual client
 * journey"); a flag that is off answers 404 and the test skips itself, saying which. Tag `@individual`. Runs once, in the
 * desktop project: nothing here depends on the screen size. Written without a running stack; it type-checks and lints.
 * Synthetic data only: made-up names and `@example.test` addresses.
 */
const INDIVIDUAL = { tag: '@individual' };

test.describe('individual client journey, API', () => {
  test(
    'sign-up on the page, proposal signed, questionnaire answered, journey shows the steps',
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
      expect(open.status).toBe(200);
      if (open.body.signUpOpen !== true) {
        test.skip(true, flagOff('portal.self_signup'));
        return;
      }

      const person = await signUpFromPage(page.slug);
      if (!person) {
        test.skip(true, flagOff('portal.self_signup'));
        return;
      }
      const { account } = person;

      // she is a prospect of the firm with a lead of source "self sign-up", and has portal access
      const { lead, clientId } = await selfSignUpLead(firm, account.email);
      expect(lead.data.referralSource).toBe('self_signup');
      const { tokens } = await portalSession(account);

      // the firm drafts and sends the individual proposal; she reads and signs it
      const proposalId = await draftAndSendIndividualProposal(firm, clientId);
      const listed = await bffCall(tokens, 'GET', `/api/portal/v1/proposals?client=${clientId}`);
      expect(listed.status).toBe(200);
      expect(listed.body.items.map((p: { id: string }) => p.id)).toContain(proposalId);
      const signed = await signProposalAsPerson(tokens, clientId, proposalId);
      expect(signed.status).toBe(200);
      expect(signed.body.status).toBe('signed');

      // the questionnaire: start, answer, and (once every required question is answered) send to the firm
      const walk = await walkQuestionnaire(tokens, clientId);
      if (!walk) {
        test.skip(true, flagOff('portal.questionnaire'));
        return;
      }
      expect(walk.answered.length).toBeGreaterThan(0);
      if (walk.done && walk.outcome === null) {
        const submit = await bffCall(
          tokens,
          'POST',
          `/api/portal/v1/return/submit?client=${clientId}&year=${RETURN_YEAR}`,
        );
        expect(submit.status).toBe(204);
      }

      // the journey: the five steps in order, the signatures done, the questionnaire begun
      const journey = await bffCall(
        tokens,
        'GET',
        `/api/portal/v1/journey?client=${clientId}&year=${RETURN_YEAR}`,
      );
      if (journey.status === 404) {
        test.skip(true, flagOff('portal.journey'));
        return;
      }
      expect(journey.status).toBe(200);
      const steps: { key: string; state: string }[] = journey.body.steps;
      expect(steps.map((s) => s.key)).toEqual([
        'questionnaire',
        'documents',
        'signatures',
        'return',
        'payment',
      ]);
      expect(steps.find((s) => s.key === 'signatures')?.state).toBe('done');
      expect(steps.find((s) => s.key === 'questionnaire')?.state).not.toBe('todo');
      expect(journey.body.taxYear).toBe(RETURN_YEAR);
    },
  );
});
