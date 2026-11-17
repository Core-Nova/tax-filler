import { ScrollView, View } from 'react-native';
import { SummaryCard } from '../../../components/SummaryCard';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatMoney } from '../model/money';
import { canSubmit } from '../model/review';
import type { EditTarget, Review, ReviewCard, ReviewLine, ReviewWarning } from '../model/types';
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
  onFinish: () => void;
  onOpenPrepared: () => void;
  onHome: () => void;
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

/** What is left before preparing: missing things, or a version that is already prepared. */
function Notices({ props }: { props: ReviewViewProps }) {
  const colors = useColors();
  const { t } = useI18n();
  const { review } = props;
  return (
    <>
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
      {review.verify.length > 0 ? (
        <Text variant="body" color={colors.textSecondary} testID="review-verify">
          {t('review.notAdvice')}
        </Text>
      ) : null}
    </>
  );
}

/** The review: result, summary cards, warnings to acknowledge, and the prepare button. */
export function ReviewView(props: ReviewViewProps) {
  const colors = useColors();
  const { t } = useI18n();
  const { review, ticked } = props;
  const currency = review.case.currency;
  const ready = canSubmit(review, ticked);
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="review-prepare"
            label={t('review.prepare')}
            disabled={!ready}
            loading={props.busy}
            hint={review.canPrepare && !ready ? t('review.ackFirst') : undefined}
            onPress={props.onPrepare}
          />
          <LinkButton testID="home" label={t('interview.home')} onPress={props.onHome} />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ gap: space.lg, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="review-title">
          {t('review.title')}
        </Text>
        <ResultCard result={review.result} currency={currency} />
        {props.error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="review-error">
            {props.error}
          </Text>
        ) : null}
        <Notices props={props} />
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
        {review.cards.map((card) => (
          <CardView key={card.id} card={card} currency={currency} onEdit={props.onEdit} />
        ))}
      </ScrollView>
    </Screen>
  );
}
