import { NoticeLine } from '../../accounting/components/Parts';
import type { CallNotice } from '../../accounting/model/notices';
import { useCopy } from '../../../../i18n/useCopy';
import { missingKey } from '../model/months';

/** Why the last call was refused, with what is missing and "Reload" when somebody else changed the record. */
export function VatNoticeLine({
  notice,
  onReload,
  testID = 'vat-notice',
}: Readonly<{ notice: CallNotice | null; onReload?: () => void; testID?: string }>) {
  const copyOf = useCopy();
  return (
    <NoticeLine
      notice={notice}
      wordOf={(code) => copyOf(missingKey(code), { n: '' })}
      onReload={onReload}
      testID={testID}
    />
  );
}
