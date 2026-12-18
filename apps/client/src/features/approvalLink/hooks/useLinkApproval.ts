import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { Requester } from '../../../api/typed';
import {
  decideLink,
  linkedCase,
  openLink,
  sendLinkCode,
  verifyLinkCode,
} from '../api/approvalLinkApi';
import { type LinkCase, type LinkStep, isLinkToken, stepAfterError } from '../model/approvalLink';

export interface LinkApproval {
  step: LinkStep;
  busy: boolean;
  /** The problem code of the last refused call, for `errorText`. */
  error: string | undefined;
  /** A code went out (now or earlier) and still works. */
  codeSent: boolean;
  theCase: LinkCase | undefined;
  decision: 'approve' | 'decline' | undefined;
  requestCode: () => void;
  /** Go to the code field with a code that was already sent. */
  enterCode: () => void;
  verify: (code: string) => void;
  decide: (decision: 'approve' | 'decline', reason?: string) => void;
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'generic');

/**
 * The client's link page (AC07): opens the link (nothing is spent), asks for the code, checks it (the link is used from
 * then on), loads the bound return and sends the decision. Any ending refusal (used, revoked, expired, locked) shows the
 * "ask your accountant for a new link" screen.
 */
export function useLinkApproval(api: Requester, token: string | undefined): LinkApproval {
  const valid = isLinkToken(token);
  const [step, setStep] = useState<LinkStep>(valid ? 'opening' : 'gone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [codeSent, setCodeSent] = useState(false);
  const [theCase, setCase] = useState<LinkCase | undefined>(undefined);
  const [decision, setDecision] = useState<'approve' | 'decline' | undefined>(undefined);

  /** Runs one call; a refusal keeps its code and may end the page. */
  const run = useCallback(async (current: LinkStep, call: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await call();
    } catch (e) {
      const code = codeOf(e);
      setError(code);
      setStep(stepAfterError(current, code));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!valid) return;
    void run('opening', async () => {
      const state = await openLink(api, token);
      setCodeSent(state.codeSent);
      setStep('start');
    });
  }, [api, run, token, valid]);

  const requestCode = useCallback(() => {
    if (!valid) return;
    void run(step, async () => {
      await sendLinkCode(api, token);
      setCodeSent(true);
      setStep('code');
    });
  }, [api, run, step, token, valid]);

  const verify = useCallback(
    (code: string) => {
      if (!valid) return;
      void run('code', async () => {
        await verifyLinkCode(api, token, code);
        setCase(await linkedCase(api));
        setStep('review');
      });
    },
    [api, run, token, valid],
  );

  const decide = useCallback(
    (choice: 'approve' | 'decline', reason?: string) => {
      void run('review', async () => {
        await decideLink(api, choice, reason);
        setDecision(choice);
        setStep('done');
      });
    },
    [api, run],
  );

  const enterCode = useCallback(() => setStep('code'), []);

  return { step, busy, error, codeSent, theCase, decision, requestCode, enterCode, verify, decide };
}
