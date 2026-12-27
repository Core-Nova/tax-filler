import type { ObligationQuestion } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { AnswerTile } from '../../../components/AnswerTile';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { DateField } from '../../../interview/fields';
import { type DateParts, isReadyToSave, localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { type ProfileAnswer, dateAnswer, datePartsOf } from '../model/profile';

interface AnswerInputProps {
  question: ObligationQuestion;
  answer: ProfileAnswer | undefined;
  /** An answer the person gave; undefined when they took it back. */
  onAnswer: (answer: ProfileAnswer | undefined) => void;
  /** The wide page: the tiles stand side by side. */
  inline: boolean;
}

interface Choice {
  value: string;
  label: string;
}

const NONE = 'none-of-these';

/** Yes and No come without options from the engine; the other kinds bring their own. */
function useChoices(question: ObligationQuestion): Choice[] {
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (question.type === 'yes_no') {
    return ['yes', 'no'].map((value) => ({ value, label: copyOf(`obligations.${value}`) }));
  }
  return question.options.map((o) => ({ value: o.value, label: localText(o.label, lang) }));
}

/** The list with one option ticked or not. */
function toggled(answer: ProfileAnswer | undefined, value: string): string[] {
  const list = Array.isArray(answer) ? answer : [];
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Tiles({ inline, children }: Readonly<{ inline: boolean; children: React.ReactNode }>) {
  if (!inline) return <View style={{ gap: space.md }}>{children}</View>;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>{children}</View>;
}

function Tile({ inline, children }: Readonly<{ inline: boolean; children: React.ReactNode }>) {
  return <View style={inline ? { flexGrow: 1, flexBasis: size.stageList } : null}>{children}</View>;
}

function OneChoice({ question, answer, onAnswer, inline }: Readonly<AnswerInputProps>) {
  const choices = useChoices(question);
  return (
    <Tiles inline={inline}>
      {choices.map((c) => (
        <Tile key={c.value} inline={inline}>
          <AnswerTile
            testID={`answer-${question.key}-${c.value}`}
            label={c.label}
            selected={answer === c.value}
            onPress={() => {
              onAnswer(c.value);
            }}
          />
        </Tile>
      ))}
    </Tiles>
  );
}

/** Several answers. "None of these" is an answer of its own (an empty list), so it is never the same as no answer. */
function ManyChoices({ question, answer, onAnswer, inline }: Readonly<AnswerInputProps>) {
  const choices = useChoices(question);
  const copyOf = useCopy();
  const none = Array.isArray(answer) && answer.length === 0;
  return (
    <Tiles inline={inline}>
      {choices.map((c) => (
        <Tile key={c.value} inline={inline}>
          <AnswerTile
            multi
            testID={`answer-${question.key}-${c.value}`}
            label={c.label}
            selected={Array.isArray(answer) && answer.includes(c.value)}
            onPress={() => {
              const next = toggled(answer, c.value);
              // the last tick taken away is "no answer yet", not "none of these"
              onAnswer(next.length > 0 ? next : undefined);
            }}
          />
        </Tile>
      ))}
      <Tile inline={inline}>
        <AnswerTile
          multi
          secondary
          testID={`answer-${question.key}-${NONE}`}
          label={copyOf('obligations.none')}
          selected={none}
          onPress={() => {
            onAnswer(none ? undefined : []);
          }}
        />
      </Tile>
    </Tiles>
  );
}

/** Day, month and year; kept as soon as the three make a date, an error only when the person leaves the field. */
function DateAnswer({ question, answer, onAnswer }: Readonly<AnswerInputProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [parts, setParts] = useState<DateParts>(() => datePartsOf(answer));
  const [wrong, setWrong] = useState(false);
  const read = dateAnswer(parts);
  // the answer was taken back outside the fields (they still hold a whole date): they start empty again
  const [seen, setSeen] = useState(answer);
  if (seen !== answer) {
    setSeen(answer);
    if (answer === undefined && 'ok' in read) setParts(datePartsOf(undefined));
  }
  return (
    <View style={{ gap: space.sm }} testID={`answer-${question.key}-date`}>
      <DateField
        value={parts}
        hasError={wrong}
        onChange={(next) => {
          setParts(next);
          setWrong(false);
          const value = dateAnswer(next);
          onAnswer('ok' in value ? value.ok : undefined);
        }}
        onSubmit={() => {
          setWrong('error' in read);
        }}
        onBlur={() => {
          setWrong('error' in read && isReadyToSave(parts));
        }}
      />
      {wrong ? (
        <Text
          variant="caption"
          color={colors.error}
          accessibilityRole="alert"
          testID={`answer-${question.key}-error`}
        >
          {copyOf('obligations.dateError')}
        </Text>
      ) : null}
    </View>
  );
}

/** The answer to one question of the profile, by its type. */
export function AnswerInput(props: Readonly<AnswerInputProps>) {
  switch (props.question.type) {
    case 'multi_choice':
      return <ManyChoices {...props} />;
    case 'date':
      return <DateAnswer {...props} />;
    default:
      return <OneChoice {...props} />;
  }
}
