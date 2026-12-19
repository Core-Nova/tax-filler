import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import {
  TEMPLATE_CATEGORIES,
  type TemplateForm,
  groupTemplates,
  templateBody,
  templateProblem,
  templateRow,
  variablesOf,
} from '../model/letters';
import { Caption, ChoiceRow, Section, patchOf } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';

function TemplateFormView({ ctx }: { ctx: ListContext }) {
  const copyOf = useCopy();
  const start: TemplateForm = { category: 'mail', name: '', subject: '', body: '', language: 'bg' };
  const [form, setForm] = useState<TemplateForm>(start);
  const [shown, setShown] = useState(false);
  const problem = shown ? templateProblem(form) : null;
  const set = patchOf(setForm);
  const vars = variablesOf(`${form.subject} ${form.body}`);
  return (
    <View style={{ gap: space.sm }} testID="template-form">
      <Caption text={copyOf('firm.tpl.new')} />
      <ChoiceRow
        id="tpl-category"
        choices={TEMPLATE_CATEGORIES.map((c) => ({
          value: c,
          label: copyOf(`firm.tpl.category.${c}`),
        }))}
        value={form.category}
        onChange={(category) => set({ category })}
      />
      <ChoiceRow
        id="tpl-language"
        choices={[
          { value: 'bg', label: 'BG' },
          { value: 'en', label: 'EN' },
        ]}
        value={form.language}
        onChange={(language) => set({ language: language as 'bg' | 'en' })}
      />
      <Field
        testID="tpl-name"
        label={copyOf('firm.tpl.name')}
        value={form.name}
        onChangeText={(name) => set({ name })}
        {...(problem === 'name' ? { error: copyOf('firm.tpl.nameMissing') } : {})}
      />
      <Field
        testID="tpl-subject"
        label={copyOf('firm.tpl.subject')}
        value={form.subject}
        onChangeText={(subject) => set({ subject })}
      />
      <Field
        testID="tpl-body"
        label={copyOf('firm.tpl.body')}
        hint={copyOf('firm.tpl.bodyHint', {
          client: '{{client}}',
          documents: '{{documents}}',
          deadline: '{{deadline}}',
        })}
        value={form.body}
        onChangeText={(body) => set({ body })}
        multiline
        {...(problem === 'body' ? { error: copyOf('firm.tpl.bodyMissing') } : {})}
      />
      {vars.length > 0 ? (
        <Text variant="caption" testID="tpl-vars">
          {copyOf('firm.tpl.variables', { names: vars.join(', ') })}
        </Text>
      ) : null}
      <PrimaryButton
        testID="tpl-save"
        label={copyOf('firm.tpl.add')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (templateProblem(form)) return;
          void ctx.writes.create(templateBody(form)).then((ok) => {
            if (ok) {
              setForm({ ...start, category: form.category, language: form.language });
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}

/** The conversation templates by category (mail, request, NRA letter, proposal, invoice) with their placeholders (AF38). */
export function TemplatesScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const [category, setCategory] = useState('');
  const all = useRecords('templates', { limit: 100 });
  const groups = groupTemplates(itemsOfLoad(all.state).map(templateRow));
  const describe = useCallback(
    (record: Parameters<typeof templateRow>[0]): RowInfo => {
      const r = templateRow(record);
      return {
        title: r.name,
        lines: [
          [
            copyOf(`firm.tpl.category.${r.category}`),
            r.language?.toUpperCase() ?? '',
            r.statusLabel,
          ]
            .filter(Boolean)
            .join(' · '),
          r.variables.length > 0
            ? copyOf('firm.tpl.variables', { names: r.variables.join(', ') })
            : '',
        ],
      };
    },
    [copyOf],
  );
  return (
    <FirmFrame title={copyOf('firm.tpl.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Section
          id="tpl-cats"
          title={copyOf('firm.tpl.categories')}
          note={copyOf('firm.tpl.note', { example: '{{client}}' })}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID="tpl-cat-all"
              label={copyOf('firm.pipeline.filter.all')}
              selected={category === ''}
              onPress={() => setCategory('')}
            />
            {groups.map((g) => (
              <ChipButton
                key={g.category}
                testID={`tpl-cat-${g.category}`}
                label={`${copyOf(`firm.tpl.category.${g.category}`)} (${g.rows.length})`}
                selected={category === g.category}
                onPress={() => setCategory(g.category)}
              />
            ))}
          </View>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.tpl.versionNote')}
          </Text>
        </Section>
        <RecordList
          id="templates"
          title={copyOf('firm.tpl.library')}
          type="templates"
          describe={describe}
          onOpen={onOpen}
          paramsKey={category}
          arrange={(items) =>
            items.filter((r) => !category || templateRow(r).category === category)
          }
          empty={copyOf('firm.tpl.empty')}
          form={(ctx) => <TemplateFormView ctx={ctx} />}
        />
      </ScrollView>
    </FirmFrame>
  );
}
