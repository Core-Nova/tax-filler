import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../../providers';
import { inactiveMemberIds } from '../model/clientFile';
import { type MemberName, memberNames } from '../model/jobReview';
import { titleOf } from '../model/rows';
import { useFirm } from './FirmProvider';
import { useCopy } from '../../../i18n/useCopy';

export interface ClientName {
  id: string;
  name: string;
}

const DIRECTORY_LIMIT = 100;

/** A short stand-in for an id the lists do not have (no name is ever invented). */
const shortId = (id: string) => id.slice(0, 8);

/**
 * The firm's members and clients as names, for the filters, report rows and @mentions. A list that does not load
 * leaves its names empty: screens then show a short id instead of failing.
 */
export function useDirectory() {
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [members, setMembers] = useState<RecordEnvelope[]>([]);
  const [clients, setClients] = useState<RecordEnvelope[]>([]);

  useEffect(() => {
    let alive = true;
    api
      .list('members', { limit: DIRECTORY_LIMIT })
      .then((page) => alive && setMembers(page.items))
      .catch(() => undefined);
    api
      .list('clients', { limit: DIRECTORY_LIMIT })
      .then((page) => alive && setClients(page.items))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, lang]);

  const people: MemberName[] = useMemo(
    () => memberNames(members, (n) => copyOf('firm.member.numbered', { n: String(n) })),
    [members, copyOf],
  );
  const clientNames: ClientName[] = useMemo(
    () => clients.map((c) => ({ id: c.id, name: titleOf(c) })),
    [clients],
  );

  const memberName = useCallback(
    (id: string) =>
      id === me.memberId && me.displayName
        ? me.displayName
        : (people.find((m) => m.id === id)?.name ?? shortId(id)),
    [people, me.memberId, me.displayName],
  );
  const clientName = useCallback(
    (id: string) => clientNames.find((c) => c.id === id)?.name ?? shortId(id),
    [clientNames],
  );
  /** Members who left the firm (AF04: not offered for a client's team). */
  const inactive = useMemo(() => inactiveMemberIds(members), [members]);
  return { people, clients: clientNames, memberName, clientName, inactive };
}
