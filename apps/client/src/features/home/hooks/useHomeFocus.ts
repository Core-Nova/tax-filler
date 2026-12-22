import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import type { CaseInfo } from '../../../interview/types';
import { chooseCase, chosenCase, unchooseCase } from '../../questionnaire';
import { type HomeData, focusCase } from '../model/home';

export interface HomeFocus {
  /** The return Home is about (see `focusCase`); null before the person has any. */
  focus: CaseInfo | null;
  /** Makes a return the one the interview, documents and review work on, and the one Home is about. */
  pick: (c: CaseInfo) => void;
  /** Hands the focused return to the next screen (or the default one when there is none). */
  handOver: () => void;
}

/**
 * Which return Home's main button, progress card and documents button are about (DM08): the one the person picked or
 * just started here, kept across visits to Home in this session; else the server's.
 */
export function useHomeFocus(userId: string, cases: CaseInfo[], home: HomeData | null): HomeFocus {
  const { selectCountry } = useI18n();
  const [picked, setPicked] = useState(() => chosenCase(userId));
  const focus = focusCase(picked, cases, home);
  const pick = useCallback(
    (c: CaseInfo) => {
      const j = c.jurisdiction;
      if (j) selectCountry(j.country, j.taxYear);
      chooseCase(userId, c.id);
      setPicked(c.id);
    },
    [selectCountry, userId],
  );
  const handOver = useCallback(() => {
    if (focus) pick(focus);
    else unchooseCase();
  }, [focus, pick]);
  return { focus, pick, handOver };
}
