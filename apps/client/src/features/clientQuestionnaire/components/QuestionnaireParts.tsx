import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import {
  answerText,
  type QuestionnaireAnswer,
  type QuestionnaireProgress,
  type QuestionnaireSection,
} from '../model/questionnaire';

type Block = QuestionnaireProgress['blocks'][number];

/** The sections in order with their state (done, now, to do); a list, so a screen reader counts them. */
export function SectionProgress({ blocks }: Readonly<{ blocks: readonly Block[] }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  if (blocks.length === 0) return null;
  return (
    <View
      testID="q-sections"
      accessibilityRole="list"
      accessibilityLabel={copyOf('portal.q.progress')}
      style={{ gap: space.xs }}
    >
      {blocks.map((block, i) => (
        <View
          key={block.key}
          testID={`q-section-${block.key}`}
          accessibilityRole="listitem"
          style={{ flexDirection: 'row', gap: space.sm, alignItems: 'baseline' }}
        >
          <Text variant="label" color={block.state === 'todo' ? colors.textSecondary : colors.text}>
            {`${String(i + 1)}. ${localText(block.title, lang)}`}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf(`portal.q.state.${block.state}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function AnswerRow({
  answer,
  currency,
  onChange,
}: Readonly<{
  answer: QuestionnaireAnswer;
  currency: string | null;
  onChange?: (key: string) => void;
}>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const question = localText(answer.text, lang) || answer.key;
  const shown = answerText(answer, currency, lang);
  return (
    <View testID={`q-answer-${answer.key}`} style={{ gap: 2 }}>
      <Text variant="caption" color={colors.textSecondary}>
        {question}
      </Text>
      <Text>{shown ?? copyOf('portal.q.notAnswered')}</Text>
      {onChange ? (
        <LinkButton
          testID={`q-change-${answer.key}`}
          align="flex-start"
          label={copyOf('portal.q.review.change')}
          accessibilityLabel={copyOf('portal.q.review.changeLabel', { question })}
          onPress={() => {
            onChange(answer.key);
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Her answers by section, read only; with `onChange` each answer has a "Change" link (the review while she may still
 * change them). Section titles are level-2 headings.
 */
export function AnswerList({
  sections,
  currency,
  onChange,
}: Readonly<{
  sections: readonly QuestionnaireSection[];
  currency: string | null;
  onChange?: (key: string) => void;
}>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.md }} testID="q-answers">
      {sections.map((section) => (
        <Card key={section.key}>
          <View style={{ gap: space.sm }} testID={`q-review-${section.key}`}>
            <Text variant="title" accessibilityRole="header" aria-level={2}>
              {localText(section.title, lang) || copyOf('portal.q.title')}
            </Text>
            {section.answers.length === 0 ? (
              <Text color={colors.textSecondary}>{copyOf('portal.q.review.empty')}</Text>
            ) : (
              section.answers.map((answer) => (
                <AnswerRow
                  key={answer.key}
                  answer={answer}
                  currency={currency}
                  onChange={onChange}
                />
              ))
            )}
          </View>
        </Card>
      ))}
    </View>
  );
}
