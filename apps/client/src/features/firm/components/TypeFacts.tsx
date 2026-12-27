import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { SpecialMark, isSpecialType } from '../../documentTypes';

/** More names than this do not help on a row. */
const SHOWN = 3;

type Copy = ReturnType<typeof useCopy>;

/** `2001-3` is appendix 3 of the yearly return; `2001-0` or a bare form is the return itself. */
function formName(form: string, copyOf: Copy): string {
  const number = /-(\d+)$/.exec(form)?.[1];
  return number
    ? `${copyOf('firm.doctype.formMain')}, ${copyOf('firm.doctype.form', { number })}`
    : copyOf('firm.doctype.formMain');
}

/** The services and the parts of the yearly return a type feeds, in words. */
export function feedsLine(type: DocumentTypeInfo, copyOf: Copy): string {
  const names = [
    ...type.feeds.services.map((s) => copyOf(`firm.doctype.service.${s}`)),
    ...type.feeds.forms.map((f) => formName(f, copyOf)),
  ];
  if (names.length === 0) return copyOf('firm.doctype.feedsNone');
  const listed = names.slice(0, SHOWN).join('; ');
  const services =
    names.length > SHOWN
      ? copyOf('firm.doctype.feedsMore', {
          services: listed,
          count: String(names.length - SHOWN),
        })
      : listed;
  return copyOf('firm.doctype.feeds', { services });
}

/** How long the law keeps a type; a period nobody read in the act yet says so. */
function keepsLine(type: DocumentTypeInfo, copyOf: Copy): string {
  const { years, verify } = type.retention;
  if (years === null) return copyOf('firm.doctype.keepsNone');
  const line = copyOf('firm.doctype.keeps', { years: String(years) });
  return verify ? `${line} ${copyOf('firm.doc.keepVerify')}` : line;
}

/** In the picker, for a firm: what the chosen type feeds, how long the law keeps it, its folder and the special mark. */
export function TypeFacts({ type }: Readonly<{ type: DocumentTypeInfo }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const keeps = keepsLine(type, copyOf);
  const folder = copyOf('firm.doctype.folder', {
    kind: copyOf(`firm.doc.kind.${type.kinds[0] ?? 'other'}`),
  });
  return (
    <View style={{ gap: space.xs }} testID="type-facts">
      {isSpecialType(type) ? <SpecialMark /> : null}
      {[feedsLine(type, copyOf), keeps, folder].map((line) => (
        <Text key={line} variant="caption" color={colors.textSecondary}>
          {line}
        </Text>
      ))}
    </View>
  );
}
