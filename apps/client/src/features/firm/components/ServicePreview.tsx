import type { CatalogueServiceDetail } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { catalogueServiceQuery } from '../api/serviceCatalogueQueries';
import { deadlineNames } from '../model/serviceCatalogue';
import { PartialNote } from './FirmParts';

function Part({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label" accessibilityRole="header" aria-level={4}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The dates of the service by name; what no rule pack holds yet is counted, never shown as a key. */
function Deadlines({ detail }: Readonly<{ detail: CatalogueServiceDetail }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { names, unnamed } = deadlineNames(detail, lang);
  if (detail.partial?.includes('deadlineTitles')) {
    return <Text color={colors.warning}>{copyOf('firm.cat.deadlines.failed')}</Text>;
  }
  return (
    <>
      {names.map((name) => (
        <Text key={name}>{name}</Text>
      ))}
      {unnamed > 0 ? (
        <Text color={colors.textSecondary}>
          {copyOf('firm.cat.deadlines.unnamed', { count: String(unnamed) })}
        </Text>
      ) : null}
      {names.length + unnamed === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.cat.deadlines.none')}</Text>
      ) : null}
      {unnamed > 0 && detail.dueRule !== undefined ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.cat.dueDays', { days: String(detail.dueDays) })}
        </Text>
      ) : null}
    </>
  );
}

function Body({ detail }: Readonly<{ detail: CatalogueServiceDetail }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <>
      <Part title={copyOf('firm.cat.steps')}>
        {detail.steps.map((step, i) => (
          <Text key={step.en}>{`${String(i + 1)}. ${localText(step, lang)}`}</Text>
        ))}
      </Part>
      <Part title={copyOf('firm.cat.documents')}>
        {detail.documents.length === 0 ? (
          <Text color={colors.textSecondary}>{copyOf('firm.cat.documents.none')}</Text>
        ) : null}
        {detail.documents.map((doc) => (
          <Text key={doc.type}>{localText(doc.name, lang)}</Text>
        ))}
      </Part>
      <Part title={copyOf('firm.cat.deadlines')}>
        <Deadlines detail={detail} />
      </Part>
      <Part title={copyOf('firm.cat.who')}>
        <Text>
          {copyOf('firm.cat.who.prepares', { role: copyOf(`firm.cat.role.${detail.preparedBy}`) })}
        </Text>
        <Text>
          {copyOf('firm.cat.who.reviews', { role: copyOf(`firm.cat.role.${detail.review}`) })}
        </Text>
        {detail.clientApproves ? <Text>{copyOf('firm.cat.who.client')}</Text> : null}
      </Part>
      <Part title={copyOf('firm.cat.price')}>
        <Text>{copyOf('firm.cat.price.note')}</Text>
      </Part>
      {detail.verifyNote ? (
        <Text variant="caption" color={colors.warning}>
          {localText(detail.verifyNote, lang)}
        </Text>
      ) : null}
    </>
  );
}

/** One ready-made service as it would be worked on: steps, documents, dates, roles and that no price is set. */
export function ServicePreview({
  serviceKey,
  name,
}: Readonly<{ serviceKey: string; name: string }>) {
  const { api } = useAuth();
  const copyOf = useCopy();
  const colors = useColors();
  const detail = useQuery(catalogueServiceQuery(api, serviceKey));
  return (
    <View
      testID={`cat-preview-${serviceKey}`}
      role="region"
      accessibilityLabel={copyOf('firm.cat.previewOf', { name })}
      style={{
        gap: space.md,
        paddingLeft: space.md,
        borderLeftWidth: 2,
        borderLeftColor: colors.border,
      }}
    >
      {detail.isPending ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      ) : null}
      {detail.isError ? (
        <PartialNote
          name={`cat-${serviceKey}`}
          onRetry={() => {
            void detail.refetch();
          }}
        />
      ) : null}
      {detail.data ? <Body detail={detail.data} /> : null}
    </View>
  );
}
