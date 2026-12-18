import type { PortalAway } from './types';

/** The first names the screen knows (the data model has none yet: members have account ids only). */
export interface AwayNames {
  member?: string | undefined;
  cover?: string | undefined;
}

export interface AwayLine {
  /** A key of `portal.away.*` in the message catalogue. */
  key: string;
  /** The last day away, `YYYY-MM-DD`; the screen formats it. */
  until: string;
  member?: string;
  cover?: string;
}

/**
 * What the portal says while the contact the client deals with is away (AF05): "Georgi is away until 10.12, Daniela
 * replies" when both first names are known, a shorter line when only some are, and a plain one with none. Nothing when
 * nobody is away or the date is missing.
 */
export function awayLine(notice: PortalAway | undefined, names: AwayNames = {}): AwayLine | null {
  if (!notice?.away || !notice.until) return null;
  const covered = Boolean(notice.coverId);
  const line: AwayLine = { key: '', until: notice.until };
  if (names.member) line.member = names.member;
  if (names.cover) line.cover = names.cover;
  if (names.member && names.cover && covered) line.key = 'portal.away.both';
  else if (names.member) line.key = covered ? 'portal.away.member' : 'portal.away.memberAlone';
  else line.key = covered ? 'portal.away.generic' : 'portal.away.genericAlone';
  return line;
}
