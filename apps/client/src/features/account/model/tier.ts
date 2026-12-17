import { type AccountantProfile, canEdit } from '../../accountantProfile/model/accountantProfile';

/** The account tiers (identity `AccountTierName`, AC02). */
export type AccountTierName = 'personal' | 'accountant';

/** BFF `AccountTier`: the tier, the upgrade request and whether going back to personal is possible now. */
export interface AccountTier {
  tier: AccountTierName;
  request: AccountantProfile | null;
  canDowngrade: boolean;
  downgradeBlockedBy: string | null;
}

/** The line that says what kind of account this is. */
export function tierLineKey(view: AccountTier) {
  if (view.tier === 'accountant') return 'account.tier.accountant' as const;
  return view.request?.status === 'pending'
    ? ('account.tier.pending' as const)
    : ('account.tier.personal' as const);
}

/** A personal account may open the upgrade (the accountant request) unless staff locked the request. */
export function showsUpgrade(view: AccountTier): boolean {
  return view.tier === 'personal' && canEdit(view.request);
}

/** An accountant sees the way back; when it is blocked the button stays and the reason shows on trying. */
export function showsDowngrade(view: AccountTier): boolean {
  return view.tier === 'accountant';
}
