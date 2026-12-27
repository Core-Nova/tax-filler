import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Caption, ChoiceRow, Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { fileRow } from '../../model/documents';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { fire } from '../../accounting/hooks/useCalls';
import { useVatCalls } from '../hooks/useVatCalls';
import { plainAmount } from '../../accounting/model/amounts';
import {
  CREDITS,
  POSTING_KINDS,
  type PostingDraft,
  type PostingProblem,
  SUPPLIES,
  emptyLine,
  emptyPosting,
  postingBody,
  postingProblem,
  rateChoices,
} from '../model/postingDraft';
import type { Ledger, VatLayout, VatPeriod, VatPostedDocument } from '../model/types';
import { Remark } from '../../accounting/components/Parts';
import { VatNoticeLine } from './VatParts';

interface PostingProps {
  period: VatPeriod;
  ledger: Ledger;
  layout: VatLayout;
  onStored: () => void;
  onClose: () => void;
}

type FormProps = Readonly<{
  draft: PostingDraft;
  set: (patch: Partial<PostingDraft>) => void;
  problem: PostingProblem | null;
  ledger: Ledger;
  layout: VatLayout;
}>;

const FILES_SHOWN = 50;

/** The client's files, newest first, to say which one the facts are from; the row then links to it. */
function DocumentChoice({ period, draft, set }: Pick<PostingProps, 'period'> & FormProps) {
  const { api } = useFirm();
  const copyOf = useCopy();
  const { clientId, entityId } = period.data;
  const { state, reload } = useLoad(
    () => api.list('files', { client: clientId, entity: entityId, limit: FILES_SHOWN }),
    `${clientId}:${entityId}`,
  );
  return (
    <View style={{ gap: space.xs }}>
      <Caption text={copyOf('firm.vat.posting.document')} />
      <LoadGate load={state} onRetry={reload}>
        {({ items }) =>
          items.length === 0 ? (
            <Text variant="label" testID="vat-posting-no-files">
              {copyOf('firm.vat.posting.noFiles')}
            </Text>
          ) : (
            <ChoiceRow
              id="vat-posting-file"
              choices={items.map((item) => ({ value: item.id, label: fileRow(item).name }))}
              value={draft.documentId}
              onChange={(documentId) => {
                set({ documentId });
              }}
            />
          )
        }
      </LoadGate>
    </View>
  );
}

const TEXTS = ['country', 'vatNumber', 'identifier', 'name', 'subject'] as const;
const DAYS = ['documentDate', 'taxEventDate'] as const;

function Facts({ draft, set, problem }: FormProps) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.vat.posting.kind')} />
      <ChoiceRow
        id="vat-posting-kind"
        choices={POSTING_KINDS.map((k) => ({
          value: k,
          label: copyOf(`firm.vat.posting.kind.${k}`),
        }))}
        value={draft.kind}
        onChange={(kind) => {
          set({ kind });
        }}
      />
      <Field
        testID="vat-posting-documentNumber"
        label={copyOf('firm.vat.field.documentNumber')}
        value={draft.documentNumber}
        maxLength={40}
        onChangeText={(documentNumber) => {
          set({ documentNumber });
        }}
        {...(problem === 'documentNumber' ? { error: copyOf('firm.vat.wrong.required') } : {})}
      />
      {DAYS.map((name) => (
        <Field
          key={name}
          testID={`vat-posting-${name}`}
          label={copyOf(`firm.vat.field.${name}`)}
          hint={copyOf('firm.vat.day.hint')}
          value={draft[name]}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
          {...(problem === name ? { error: copyOf('firm.vat.wrong.date') } : {})}
        />
      ))}
      {TEXTS.map((name) => (
        <Field
          key={name}
          testID={`vat-posting-${name}`}
          label={copyOf(`firm.vat.posting.${name}`)}
          value={draft[name]}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
        />
      ))}
    </>
  );
}

/** What the document says about tax: a line per rate, with the ground when there is no tax. */
function Lines({ draft, set, problem, layout }: FormProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const change = useCallback(
    (at: number, patch: Partial<PostingDraft['lines'][number]>) => {
      set({ lines: draft.lines.map((line, i) => (i === at ? { ...line, ...patch } : line)) });
    },
    [draft.lines, set],
  );
  return (
    <View style={{ gap: space.md }}>
      {draft.lines.map((line, i) => (
        <View key={String(i)} style={{ gap: space.sm }} testID={`vat-posting-line-${String(i)}`}>
          <Caption text={copyOf('firm.vat.posting.line', { n: String(i + 1) })} />
          <ChoiceRow
            id={`vat-posting-rate-${String(i)}`}
            choices={rateChoices(layout, lang)}
            value={line.rate}
            onChange={(rate) => {
              change(i, { rate });
            }}
          />
          {(['base', 'vat'] as const).map((name) => (
            <Field
              key={name}
              testID={`vat-posting-${name}-${String(i)}`}
              label={copyOf(`firm.vat.posting.${name}`, { currency: layout.currency })}
              value={line[name]}
              onChangeText={(value) => {
                change(i, { [name]: value });
              }}
              {...(problem === 'lines' && name === 'base'
                ? { error: copyOf('firm.vat.wrong.amount') }
                : {})}
            />
          ))}
          <Caption text={copyOf('firm.vat.posting.noVatReason')} />
          <ChoiceRow
            id={`vat-posting-reason-${String(i)}`}
            choices={layout.noVatReasons.map((r) => ({ value: r.code, label: r.name[lang] }))}
            value={line.noVatReason}
            none={copyOf('firm.vat.posting.none')}
            onChange={(noVatReason) => {
              change(i, { noVatReason });
            }}
          />
        </View>
      ))}
      <LinkButton
        align="flex-start"
        testID="vat-posting-add-line"
        label={copyOf('firm.vat.posting.addLine')}
        onPress={() => {
          set({ lines: [...draft.lines, emptyLine()] });
        }}
      />
    </View>
  );
}

/** What the document does not say and a person decides: goods or service, the credit, the kind of expense. */
function Decisions({ draft, set, ledger, layout }: FormProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const none = copyOf('firm.vat.posting.none');
  return (
    <>
      <Caption text={copyOf('firm.vat.posting.supply')} />
      <ChoiceRow
        id="vat-posting-supply"
        choices={SUPPLIES.map((s) => ({ value: s, label: copyOf(`firm.vat.posting.supply.${s}`) }))}
        value={draft.supply}
        none={none}
        onChange={(supply) => {
          set({ supply });
        }}
      />
      {ledger === 'purchases' ? (
        <>
          <Caption text={copyOf('firm.vat.posting.credit')} />
          <ChoiceRow
            id="vat-posting-credit"
            choices={CREDITS.map((c) => ({
              value: c,
              label: copyOf(`firm.vat.posting.credit.${c}`),
            }))}
            value={draft.credit}
            none={none}
            onChange={(credit) => {
              set({ credit });
            }}
          />
          <Caption text={copyOf('firm.vat.field.expenseKind')} />
          <ChoiceRow
            id="vat-posting-expense"
            choices={layout.expenseKinds.map((e) => ({ value: e.code, label: e.name[lang] }))}
            value={draft.expenseKind}
            none={none}
            onChange={(expenseKind) => {
              set({ expenseKind });
            }}
          />
        </>
      ) : null}
      {draft.kind === 'PROTOCOL' || draft.country.trim().toUpperCase() !== 'BG' ? (
        <>
          <Field
            testID="vat-posting-protocolNumber"
            label={copyOf('firm.vat.posting.protocolNumber')}
            value={draft.protocolNumber}
            onChangeText={(protocolNumber) => {
              set({ protocolNumber });
            }}
          />
          <Field
            testID="vat-posting-protocolDate"
            label={copyOf('firm.vat.posting.protocolDate')}
            hint={copyOf('firm.vat.day.hint')}
            value={draft.protocolDate}
            onChangeText={(protocolDate) => {
              set({ protocolDate });
            }}
          />
        </>
      ) : null}
    </>
  );
}

/** The rows the rules propose: ledger and columns, why, on which ground, and what a person still has to decide. */
function Proposal({ posted }: Readonly<{ posted: VatPostedDocument }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.sm }} testID="vat-posting-proposal">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.vat.posting.proposal')}
      </Text>
      {posted.rows.map((row, i) => (
        <Remark key={String(i)} tone={row.verify ? 'warning' : 'info'}>
          <Text variant="label">{copyOf(`firm.vat.section.${row.fields.ledger}`)}</Text>
          <Text>
            {Object.entries(row.fields.amounts)
              .map(([c, a]) => `${copyOf('firm.vat.column', { n: c })}: ${plainAmount(a, lang)}`)
              .join('  ')}
          </Text>
          {row.reasons.map((reason) => (
            <Text key={reason.bg} variant="caption">
              {reason[lang]}
            </Text>
          ))}
          <Text variant="caption" color={colors.textSecondary}>
            {row.legalRefs.join('; ')}
          </Text>
          {row.verify ? (
            <Text variant="caption" color={colors.warning}>
              {copyOf('firm.vat.reason.unconfirmed_rule')}
            </Text>
          ) : null}
        </Remark>
      ))}
      {posted.personReasons.map((note) => (
        <Remark key={note.key} tone="warning">
          <Text>{note.text[lang]}</Text>
        </Remark>
      ))}
    </View>
  );
}

/** What the rules proposed, with the version of the document the facts were read from. */
interface Proposed {
  posted: VatPostedDocument;
  version: number;
}

/** The draft, the proposal for exactly this draft, and storing it: a changed fact drops the proposal. */
function usePosting({ period, ledger, onStored, onClose }: PostingProps) {
  const api = useAccountingApi();
  const { api: firm } = useFirm();
  const calls = useVatCalls();
  const { run } = calls;
  const [draft, setDraft] = useState<PostingDraft>(emptyPosting);
  const [problem, setProblem] = useState<PostingProblem | null>(null);
  const [proposed, setProposed] = useState<Proposed | null>(null);
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<PostingDraft>) => {
    key.current = newIdempotencyKey();
    setProposed(null);
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const propose = useCallback(async () => {
    const found = postingProblem(draft);
    setProblem(found);
    if (found) return;
    const done = await run(async () => {
      const versions = await firm.fileVersions(draft.documentId).catch(() => null);
      const version = versions?.items[0]?.number ?? 1;
      return { version, posted: await api.post(period.id, postingBody(draft, ledger, version)) };
    });
    if (done) setProposed(done.value);
  }, [draft, ledger, run, api, firm, period.id]);
  const store = useCallback(async () => {
    if (!proposed) return;
    const body = postingBody(draft, ledger, proposed.version);
    const done = await run(() => api.post(period.id, body, key.current));
    if (!done) return;
    onStored();
    onClose();
  }, [proposed, draft, ledger, run, api, period.id, onStored, onClose]);
  return { draft, set, problem, posted: proposed?.posted, propose, store, calls };
}

/**
 * Rows from a document in the client's files: a person gives the facts, the rules propose the ledger, the columns and
 * the ground, and the rows are stored as drafts to be looked at. The scanner does not read these facts yet.
 */
export function PostingPanel(props: Readonly<PostingProps>) {
  const copyOf = useCopy();
  const { ledger, layout, period, onClose } = props;
  const work = usePosting(props);
  const form = { draft: work.draft, set: work.set, problem: work.problem, ledger, layout };
  const { calls, posted } = work;
  return (
    <Section
      id="vat-posting"
      title={copyOf('firm.vat.posting.title')}
      note={copyOf('firm.vat.posting.note')}
    >
      <DocumentChoice period={period} {...form} />
      {work.problem === 'document' ? (
        <Text accessibilityRole="alert" testID="vat-posting-choose">
          {copyOf('firm.vat.posting.choose')}
        </Text>
      ) : null}
      <Facts {...form} />
      <Lines {...form} />
      <Decisions {...form} />
      <VatNoticeLine notice={calls.notice} testID="vat-posting-notice" />
      {posted ? <Proposal posted={posted} /> : null}
      <PrimaryButton
        testID={posted ? 'vat-posting-store' : 'vat-posting-propose'}
        label={copyOf(posted ? 'firm.vat.posting.store' : 'firm.vat.posting.propose')}
        loading={calls.busy}
        disabled={posted?.rows.length === 0}
        onPress={() => {
          fire(posted ? work.store() : work.propose());
        }}
      />
      <LinkButton testID="vat-posting-close" label={copyOf('firm.vat.cancel')} onPress={onClose} />
    </Section>
  );
}
