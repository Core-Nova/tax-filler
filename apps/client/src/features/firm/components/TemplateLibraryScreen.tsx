import type { FirmTemplate } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { errorCodeOf } from '../../../api/query/apiError';
import { Card, LinkButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useTemplateChanges, useTemplateList } from '../hooks/useTemplateLibrary';
import { can } from '../model/more';
import { TEMPLATE_KINDS, type TemplateKind, errorKeyOf } from '../model/templateLibrary';
import { Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { TemplateEditor } from './TemplateEditor';

type Open = { id: string | null; kind: TemplateKind } | null;

function TemplateRow({ template, onOpen }: { template: FirmTemplate; onOpen: () => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`tplib-row-${template.id}`}>
        <Text variant="answer">{template.name}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.tplib.row', {
            kind: copyOf(`firm.tplib.kind.${template.kind}`),
            version: String(template.version),
          })}
        </Text>
        <LinkButton
          testID={`tplib-open-${template.id}`}
          label={copyOf('firm.tplib.open')}
          onPress={onOpen}
        />
      </View>
    </Card>
  );
}

/** The firm's templates library (AF38): lists by kind and status, the standard set, and the editor. */
export function TemplateLibraryScreen() {
  const copyOf = useCopy();
  const { me } = useFirm();
  const canManage = can(me, 'firm.manage');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('active');
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useTemplateList(kind, status);
  const changes = useTemplateChanges();
  const items = list.data?.items ?? [];

  const seed = useCallback(
    () =>
      changes.seed.mutate(undefined, {
        onSuccess: (made) =>
          setNotice(copyOf('firm.tplib.seeded', { count: String(made.items.length) })),
        onError: (e) => setNotice(copyOf(errorKeyOf(errorCodeOf(e)))),
      }),
    [changes.seed, copyOf],
  );

  return (
    <FirmFrame title={copyOf('firm.tplib.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Section
          id="tplib-filters"
          title={copyOf('firm.tplib.title')}
          note={copyOf('firm.tplib.note')}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID="tplib-kind-all"
              label={copyOf('firm.tplib.all')}
              selected={kind === ''}
              onPress={() => setKind('')}
            />
            {TEMPLATE_KINDS.map((k) => (
              <ChipButton
                key={k}
                testID={`tplib-kind-${k}`}
                label={copyOf(`firm.tplib.kind.${k}`)}
                selected={kind === k}
                onPress={() => setKind(k)}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {(['active', 'archived'] as const).map((s) => (
              <ChipButton
                key={s}
                testID={`tplib-status-${s}`}
                label={copyOf(`firm.tplib.status.${s}`)}
                selected={status === s}
                onPress={() => setStatus(s)}
              />
            ))}
          </View>
        </Section>
        {canManage ? (
          <Section id="tplib-new" title={copyOf('firm.tplib.new')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {TEMPLATE_KINDS.map((k) => (
                <ChipButton
                  key={k}
                  testID={`tplib-new-${k}`}
                  label={copyOf(`firm.tplib.kind.${k}`)}
                  onPress={() => setOpen({ id: null, kind: k })}
                />
              ))}
            </View>
          </Section>
        ) : null}
        {open ? (
          <Card>
            <TemplateEditor
              key={open.id ?? `new-${open.kind}`}
              id={open.id}
              kind={open.kind}
              canManage={canManage}
              onDone={() => setOpen(null)}
            />
          </Card>
        ) : null}
        <View style={{ gap: space.sm }} testID="tplib-list">
          {items.map((template) => (
            <TemplateRow
              key={template.id}
              template={template}
              onOpen={() => setOpen({ id: template.id, kind: template.kind as TemplateKind })}
            />
          ))}
          {list.isSuccess && items.length === 0 ? (
            <Text testID="tplib-empty">{copyOf('firm.tplib.empty')}</Text>
          ) : null}
          {list.isError ? (
            <Text testID="tplib-load-failed" accessibilityRole="alert">
              {copyOf('firm.loadFailed')}
            </Text>
          ) : null}
        </View>
        {canManage && status === 'active' ? (
          <ChipButton testID="tplib-seed" label={copyOf('firm.tplib.seed')} onPress={seed} />
        ) : null}
        {notice ? <Text testID="tplib-seed-notice">{notice}</Text> : null}
        <Announcement message={notice} />
      </ScrollView>
    </FirmFrame>
  );
}
