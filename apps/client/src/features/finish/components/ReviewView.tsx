import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useContentWidth } from '../../../components/contentWidth';
import { SummaryCard } from '../../../components/SummaryCard';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, radius, space } from '../../../theme/tokens';
import {
  canPrint,
  printBreak,
  printHide,
  printOnly,
  printPage,
  printStack,
  printThePage,
} from '../../../web/print';
import { formatMoney } from '../model/money';
import { canSubmit } from '../model/review';
import type {
  EditTarget,
  NotIncluded,
  Review,
  ReviewCard,
  ReviewLine,
  ReviewWarning,
} from '../../../api/finishTypes';
import { AckCheckbox } from './AckCheckbox';

export interface ReviewViewProps {
  review: Review;
  /** Codes of the warnings the person has ticked. */
  ticked: string[];
  busy: boolean;
  /** Why the last prepare did not work, already translated. */
  error?: string | undefined;
  onToggle: (code: string) => void;
  onEdit: (target: EditTarget) => void;
  onPrepare: () => void;
  /** Shown instead of prepare while the return waits for the client's approval (PV11). */
  onApprove?: (() => void) | undefined;
  onFinish: () => void;
  onOpenPrepared: () => void;
  /** Opens the history of changes (PV19); no link when absent. */
  onHistory?: (() => void) | undefined;
  /** The correction panel (PV20): mark filed, correct a filed return, or a correction's banner; shown first. */
  correction?: ReactNode;
  /** "Send the approval link" for a managed client (AC07); shown after the correction panel. */
  approvalLink?: ReactNode;
  /** "Delete this return" (V49); shown last. */
  deletion?: ReactNode;
  onHome: () => void;
  /** Window width; read from the device when not given (tests give it). */
  width?: number;
}

/** The result at the top: the amount in the case currency and what it means in words. */
export function ResultCard({ result, currency }: { result: Review['result']; currency: string }) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const zero = result.kind === 'zero';
  return (
    <View
      testID="review-result"
      style={{
        backgroundColor: result.kind === 'refund' ? colors.goodNewsTint : colors.surface,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: space.lg,
        gap: space.xs,
      }}
    >
      {zero ? (
        // a11y-ok: a result statement, not a heading
        <Text variant="title" testID="review-result-words">
          {t('review.zero')}
        </Text>
      ) : (
        <>
          <Text variant="amountLarge" testID="review-result-amount">
            {formatMoney(result.amount, currency, lang)}
          </Text>
          <Text variant="answer" testID="review-result-words">
            {result.kind === 'refund' ? t('review.refund') : t('review.pay')}
          </Text>
        </>
      )}
    </View>
  );
}

function LineRow({
  line,
  currency,
  onEdit,
}: {
  line: ReviewLine;
  currency: string;
  onEdit: (target: EditTarget) => void;
}) {
  const { t, lang } = useI18n();
  const label = localText(line.label, lang);
  return (
    <View testID={`line-${line.code}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text style={{ flex: 1 }}>{label}</Text>
        <Text variant="answer">{formatMoney(line.value, currency, lang)}</Text>
      </View>
      {line.edit ? (
        <LinkButton
          testID={`edit-${line.code}`}
          align="flex-start"
          label={t('review.change')}
          accessibilityLabel={`${t('review.change')}: ${label}`}
          onPress={() => line.edit && onEdit(line.edit)}
        />
      ) : null}
    </View>
  );
}

function CardView({
  card,
  currency,
  onEdit,
}: {
  card: ReviewCard;
  currency: string;
  onEdit: (target: EditTarget) => void;
}) {
  const { lang } = useI18n();
  return (
    <SummaryCard testID={`card-${card.id}`} title={localText(card.title, lang)}>
      {card.lines.map((line) => (
        <LineRow key={line.code} line={line} currency={currency} onEdit={onEdit} />
      ))}
    </SummaryCard>
  );
}

/** A warning to tick, or an error that blocks; both can send the person to the place to fix. */
function WarningView({
  warning,
  checked,
  onToggle,
  onEdit,
}: {
  warning: ReviewWarning;
  checked: boolean;
  onToggle: (code: string) => void;
  onEdit: (target: EditTarget) => void;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const text = localText(warning.text, lang);
  return (
    <View
      testID={`warning-${warning.code}`}
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: warning.blocking ? colors.error : colors.warning,
        padding: space.lg,
        gap: space.xs,
      }}
    >
      <Text color={warning.blocking ? colors.error : colors.warning} accessibilityRole="alert">
        {`⚠ ${text}`}
      </Text>
      {warning.blocking ? (
        <Text variant="caption" testID={`blocking-${warning.code}`}>
          {t('review.blocking')}
        </Text>
      ) : null}
      {warning.edit ? (
        <LinkButton
          testID={`edit-warning-${warning.code}`}
          align="flex-start"
          label={t('review.change')}
          accessibilityLabel={`${t('review.change')}: ${text}`}
          onPress={() => warning.edit && onEdit(warning.edit)}
        />
      ) : null}
      {warning.ackRequired ? (
        <AckCheckbox
          testID={`ack-${warning.code}`}
          label={t('review.ack')}
          checked={checked}
          onToggle={() => onToggle(warning.code)}
        />
      ) : null}
    </View>
  );
}

/** The not-legal-advice line, only when a rule behind this result is marked [verify]. */
function VerifyLine({ review }: { review: Review }) {
  const colors = useColors();
  const { t } = useI18n();
  if (review.verify.length === 0) return null;
  return (
    <Text variant="body" color={colors.textSecondary} testID="review-verify">
      {t('review.notAdvice')}
    </Text>
  );
}

/** What is left before preparing: missing things, or a version that is already prepared. */
function Notices({ props }: { props: ReviewViewProps }) {
  const { t } = useI18n();
  const { review } = props;
  return (
    <>
      {props.correction ?? null}
      {props.approvalLink ?? null}
      {review.missingCount > 0 ? (
        <LinkButton
          testID="review-missing"
          align="flex-start"
          label={`${t('review.missingSome')} ${t('finish.title')} ›`}
          onPress={props.onFinish}
        />
      ) : null}
      {review.preparation ? (
        <LinkButton
          testID="review-prepared"
          align="flex-start"
          label={`${t('review.alreadyPrepared')} ${t('review.openPrepared')} ›`}
          onPress={props.onOpenPrepared}
        />
      ) : null}
      {props.onHistory ? (
        <LinkButton
          testID="review-history"
          align="flex-start"
          label={`${t('review.history')} ›`}
          onPress={props.onHistory}
        />
      ) : null}
    </>
  );
}

/** A part of the situation that needs an accountant and is left out of this return. */
function NotIncludedView({
  item,
  onEdit,
}: {
  item: NotIncluded;
  onEdit: (target: EditTarget) => void;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  const title = item.title ? localText(item.title, lang) : t('review.notIncludedLine');
  const edit = item.edit;
  return (
    <View
      testID={`not-included-${item.outcomeKey}`}
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        borderWidth: 1.5,
        borderColor: colors.border,
        padding: space.lg,
        gap: space.xs,
      }}
    >
      <Text accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      {item.title ? <Text variant="caption">{t('review.notIncludedLine')}</Text> : null}
      {edit ? (
        <LinkButton
          testID={`edit-not-included-${item.outcomeKey}`}
          align="flex-start"
          label={t('interview.outcomeChange')}
          accessibilityLabel={`${t('interview.outcomeChange')}: ${title}`}
          onPress={() => onEdit(edit)}
        />
      ) : null}
    </View>
  );
}

function NotIncludedList({ props }: { props: ReviewViewProps }) {
  const colors = useColors();
  const { t } = useI18n();
  const items = props.review.notIncluded ?? [];
  if (items.length === 0) return null;
  return (
    <>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('review.notIncluded')}
      </Text>
      {items.map((item) => (
        <NotIncludedView key={item.outcomeKey} item={item} onEdit={props.onEdit} />
      ))}
    </>
  );
}

function WarningList({ props }: { props: ReviewViewProps }) {
  const colors = useColors();
  const { t } = useI18n();
  const { review, ticked } = props;
  return (
    <>
      <NotIncludedList props={props} />
      {review.warnings.length > 0 ? (
        <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
          {t('review.warnings')}
        </Text>
      ) : null}
      {review.warnings.map((w) => (
        <WarningView
          key={w.code}
          warning={w}
          checked={ticked.includes(w.code)}
          onToggle={props.onToggle}
          onEdit={props.onEdit}
        />
      ))}
    </>
  );
}

function CardList({ props }: { props: ReviewViewProps }) {
  const { review } = props;
  return (
    <View {...printBreak} style={{ gap: space.lg }}>
      {review.cards.map((card) => (
        <CardView key={card.id} card={card} currency={review.case.currency} onEdit={props.onEdit} />
      ))}
    </View>
  );
}

function ErrorLine({ error }: { error?: string | undefined }) {
  const colors = useColors();
  if (!error) return null;
  return (
    <Text color={colors.error} accessibilityRole="alert" testID="review-error">
      {error}
    </Text>
  );
}

function PrepareButton({ props }: { props: ReviewViewProps }) {
  const { t } = useI18n();
  // a filed return is frozen: nothing to prepare (PV20)
  if (props.review.case.status === 'filed') return null;
  if (props.onApprove && props.review.case.status === 'awaiting_client_approval') {
    return (
      <PrimaryButton
        testID="review-approve"
        label={t('review.approve')}
        loading={props.busy}
        onPress={props.onApprove}
      />
    );
  }
  const ready = canSubmit(props.review, props.ticked);
  return (
    <PrimaryButton
      testID="review-prepare"
      label={t('review.prepare')}
      disabled={!ready}
      loading={props.busy}
      hint={props.review.canPrepare && !ready ? t('review.ackFirst') : undefined}
      onPress={props.onPrepare}
    />
  );
}

/**
 * What the paper copy starts with (shown only when printing): the app, the return's year and, until it is
 * filed, the line "Draft, not filed". Hidden on screen by the print stylesheet.
 */
export function PrintHeader({ review }: { review: Review }) {
  const { t } = useI18n();
  const filed = review.case.status === 'filed';
  return (
    <View testID="review-print-header" {...printOnly}>
      <Text variant="title" accessibilityRole="header" aria-level={1}>
        {`${t('app.name')} · ${t('review.title')}`}
      </Text>
      <Text testID="review-print-year">{`${t('review.printYear')}: ${review.case.taxYear}`}</Text>
      {filed ? null : (
        <Text variant="label" testID="review-print-draft">
          {t('review.printDraft')}
        </Text>
      )}
    </View>
  );
}

/** "Print": opens the browser's print dialog; web only, and not part of the printed page. */
function PrintButton() {
  const { t } = useI18n();
  if (!canPrint) return null;
  return (
    <View {...printHide}>
      <LinkButton
        testID="review-print"
        align="flex-start"
        label={t('review.print')}
        onPress={printThePage}
      />
    </View>
  );
}

function PhoneReview({ props }: { props: ReviewViewProps }) {
  const { t } = useI18n();
  const { review } = props;
  return (
    <Screen
      footer={
        <>
          <PrepareButton props={props} />
          <LinkButton testID="home" label={t('interview.home')} onPress={props.onHome} />
        </>
      }
    >
      <ScrollView {...printPage} contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <PrintHeader review={review} />
        <Text variant="question" accessibilityRole="header" testID="review-title">
          {t('review.title')}
        </Text>
        <PrintButton />
        <ResultCard result={review.result} currency={review.case.currency} />
        <ErrorLine error={props.error} />
        <Notices props={props} />
        <VerifyLine review={review} />
        <WarningList props={props} />
        <CardList props={props} />
        {props.deletion ?? null}
      </ScrollView>
    </Screen>
  );
}

const BUTTON_WIDTH = 300;
const BAND_FALLBACK_HEIGHT = 120;

/**
 * Desktop: the result band stays on top while the columns scroll under it. The prepare button
 * belongs to the band but comes last in the document, so the focus order is result, summary
 * cards, warnings, button; it is laid over the right end of the band.
 */
function DesktopReview({ props }: { props: ReviewViewProps }) {
  const { t } = useI18n();
  const { review } = props;
  const [bandHeight, setBandHeight] = useState(BAND_FALLBACK_HEIGHT);
  return (
    <Screen
      wide
      footer={<LinkButton testID="home" label={t('interview.home')} onPress={props.onHome} />}
    >
      <View testID="review-desktop" {...printPage} style={{ flex: 1, gap: space.lg }}>
        <View
          testID="review-band"
          onLayout={(e) => setBandHeight(Math.round(e.nativeEvent.layout.height))}
          style={{ gap: space.sm, paddingRight: BUTTON_WIDTH + space.lg }}
        >
          <PrintHeader review={review} />
          <Text variant="question" accessibilityRole="header" testID="review-title">
            {t('review.title')}
          </Text>
          <PrintButton />
          <ResultCard result={review.result} currency={review.case.currency} />
          <VerifyLine review={review} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
          <View
            {...printStack}
            style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}
          >
            <View testID="review-col-cards" style={{ flex: 1, gap: space.lg }}>
              <CardList props={props} />
            </View>
            <View testID="review-col-warnings" style={{ flex: 1, gap: space.lg }}>
              <ErrorLine error={props.error} />
              <Notices props={props} />
              <WarningList props={props} />
              {props.deletion ?? null}
            </View>
          </View>
        </ScrollView>
        <View
          testID="review-band-button"
          {...printHide}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            // a11y-ok: measured from the band (onLayout), so it grows with the font size
            height: bandHeight,
            width: BUTTON_WIDTH,
            justifyContent: 'center',
          }}
        >
          <PrepareButton props={props} />
        </View>
      </View>
    </Screen>
  );
}

/** The review: result, summary cards, warnings to acknowledge, and the prepare button. */
export function ReviewView(props: ReviewViewProps) {
  const device = useContentWidth();
  const width = props.width ?? device;
  return width >= breakpoints.desktop ? (
    <DesktopReview props={props} />
  ) : (
    <PhoneReview props={props} />
  );
}
