import { useCallback, useState } from 'react';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { testSendTemplate } from '../api/templatesApi';
import { type Locale, templateProblemText } from '../model/template';

type Phase = 'idle' | 'asking' | 'sending' | 'sent';

/** "Send test to me": the mail goes to the signed-in admin's own verified address; the page never sees or asks for it. */
export function TestSend({ name, locale }: { name: string; locale: Locale }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | undefined>(undefined);

  const send = useCallback(async () => {
    setPhase('sending');
    setError(undefined);
    try {
      await testSendTemplate(name, locale);
      setPhase('sent');
    } catch (e) {
      setError(templateProblemText(e));
      setPhase('asking');
    }
  }, [name, locale]);

  return (
    <>
      <button type="button" className="btn primary" onClick={() => setPhase('asking')}>
        Send test to me
      </button>
      {phase === 'sent' ? (
        <span role="status" className="chip good">
          Test mail sent to your own address
        </span>
      ) : null}
      {phase === 'asking' || phase === 'sending' ? (
        <ConfirmDialog
          title="Send a test mail"
          confirmLabel="Send"
          busy={phase === 'sending'}
          error={error}
          onConfirm={send}
          onCancel={() => setPhase('idle')}
        >
          <p>
            Send “{name}” ({locale}) with sample values to{' '}
            <strong>your own verified address</strong>. The subject starts with [TEST]. At most five
            an hour.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
