import type { FirmTemplate } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useTemplate, useTemplateFields, useTemplatePreview } from '../hooks/useTemplateLibrary';
import { useTemplateSave } from '../hooks/useTemplateSave';
import {
  type TemplateForm,
  contentOf,
  emptyForm,
  formOf,
  formProblem,
  unknownFields,
  withField,
} from '../model/templateLibrary';
import type { TemplateKind } from '../model/templateLibrary';
import { Section } from './FileParts';
import { type FieldTarget, FieldPicker, ItemLines, PreviewBox } from './TemplateEditorParts';

/** Everything the sample client stands for in the live preview (the service fills the rest). */
const SAMPLE_CLIENT: Record<'bg' | 'en', string> = { bg: 'Примерен клиент', en: 'Sample Client' };

function withTarget(form: TemplateForm, target: FieldTarget, key: string): TemplateForm {
  if (target === 'subject' || target === 'body' || target === 'title') {
    return { ...form, [target]: withField(form[target], key) };
  }
  const index = Number(target.slice('item-'.length));
  const items = form.items.map((item, i) =>
    i === index ? { ...item, text: withField(item.text, key) } : item,
  );
  return { ...form, items };
}

function MessageFields({
  form,
  set,
  onTarget,
}: {
  form: TemplateForm;
  set: (patch: Partial<TemplateForm>) => void;
  onTarget: (target: FieldTarget) => void;
}) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="tplib-subject"
        label={copyOf('firm.tplib.subject')}
        value={form.subject}
        onFocus={() => onTarget('subject')}
        onChangeText={(subject) => set({ subject })}
      />
      <Field
        testID="tplib-body"
        label={copyOf('firm.tplib.body')}
        value={form.body}
        multiline
        onFocus={() => onTarget('body')}
        onChangeText={(body) => set({ body })}
      />
    </>
  );
}

function RequestFields({
  form,
  set,
  onTarget,
}: {
  form: TemplateForm;
  set: (patch: Partial<TemplateForm>) => void;
  onTarget: (target: FieldTarget) => void;
}) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="tplib-title"
        label={copyOf('firm.tplib.requestTitle')}
        value={form.title}
        onFocus={() => onTarget('title')}
        onChangeText={(title) => set({ title })}
      />
      <Field
        testID="tplib-request-due"
        label={copyOf('firm.tplib.requestDue')}
        value={form.dueInDays}
        keyboardType="numbers-and-punctuation"
        onChangeText={(dueInDays) => set({ dueInDays })}
      />
    </>
  );
}

/** The versions of a saved template: load one into the form, a save then makes it the newest version. */
function Versions({
  template,
  onLoad,
}: {
  template: FirmTemplate;
  onLoad: (form: TemplateForm) => void;
}) {
  const copyOf = useCopy();
  return (
    <Section id="tplib-versions" title={copyOf('firm.tplib.versions')}>
      {(template.versions ?? []).map((v) => (
        <View key={v.version} style={{ gap: space.xs }} testID={`tplib-version-${v.version}`}>
          <Text>
            {copyOf('firm.tplib.versionLine', { version: String(v.version), name: v.name })}
          </Text>
          <LinkButton
            testID={`tplib-load-${v.version}`}
            label={copyOf('firm.tplib.loadVersion')}
            onPress={() =>
              onLoad(formOf({ kind: template.kind, name: v.name, content: v.content }))
            }
          />
        </View>
      ))}
    </Section>
  );
}

/**
 * Writes one template (AF38): a new one of [kind], or the saved one with [id]. The field picker adds a field to the text
 * changed last; the preview is the service's own fill of the draft; a save of a saved template is the next version.
 */
export function TemplateEditor({
  id,
  kind,
  canManage,
  onDone,
}: {
  id: string | null;
  kind: TemplateKind;
  canManage: boolean;
  onDone: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const saved = useTemplate(id);
  const fields = useTemplateFields();
  const saving = useTemplateSave(id, saved.data?.version, onDone);
  const [form, setForm] = useState<TemplateForm | null>(id ? null : emptyForm(kind));
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  const [target, setTarget] = useState<FieldTarget>(kind === 'message' ? 'body' : 'item-0');

  // the saved template arrives once (and again after a save): the form starts from it unless the person is typing
  if (id && saved.data && (form === null || loadedVersion !== saved.data.version)) {
    setForm(formOf(saved.data));
    setLoadedVersion(saved.data.version);
  }
  const keys = (fields.data?.fields ?? []).map((f) => f.key);
  const sample = { 'client.name': SAMPLE_CLIENT[lang] };
  const preview = useTemplatePreview(
    form ? { kind: form.kind, content: contentOf(form), context: sample } : null,
  );
  if (!form) return null;
  const problem = saving.shown ? formProblem(form) : null;
  const unknown = unknownFields(form, keys);
  const notice = saving.notice;

  return (
    <View style={{ gap: space.md }} testID="tplib-editor">
      <Text variant="label">{copyOf(`firm.tplib.kind.${form.kind}`)}</Text>
      <Field
        testID="tplib-name"
        label={copyOf('firm.tplib.name')}
        value={form.name}
        onChangeText={(name) => setForm({ ...form, name })}
        {...(problem === 'name' ? { error: copyOf('firm.tplib.problem.name') } : {})}
      />
      {form.kind === 'message' ? (
        <MessageFields
          form={form}
          set={(patch) => setForm({ ...form, ...patch })}
          onTarget={setTarget}
        />
      ) : null}
      {form.kind === 'request_list' ? (
        <RequestFields
          form={form}
          set={(patch) => setForm({ ...form, ...patch })}
          onTarget={setTarget}
        />
      ) : null}
      {form.kind !== 'message' ? (
        <ItemLines
          form={form}
          onChange={(items) => setForm({ ...form, items })}
          onTarget={setTarget}
        />
      ) : null}
      {problem && problem !== 'name' ? (
        <Text color={colors.error} testID="tplib-problem" accessibilityRole="alert">
          {copyOf(`firm.tplib.problem.${problem}`)}
        </Text>
      ) : null}
      <FieldPicker keys={keys} onPick={(key) => setForm(withTarget(form, target, key))} />
      <PreviewBox rendered={preview.rendered} unknown={unknown} />
      {notice ? (
        <Text testID="tplib-notice" accessibilityRole="alert">
          {copyOf(notice.key, notice.values)}
        </Text>
      ) : null}
      {canManage ? (
        <PrimaryButton
          testID="tplib-save"
          label={copyOf(id ? 'firm.tplib.saveVersion' : 'firm.tplib.save')}
          loading={saving.busy}
          onPress={() => saving.save(form, unknown)}
        />
      ) : (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.tplib.readOnly')}
        </Text>
      )}
      {id && saved.data && canManage ? (
        <LinkButton
          testID="tplib-archive"
          label={copyOf(
            saved.data.status === 'archived' ? 'firm.tplib.restore' : 'firm.tplib.archive',
          )}
          onPress={() => saving.change(saved.data.status === 'archived')}
        />
      ) : null}
      {saved.data ? <Versions template={saved.data} onLoad={setForm} /> : null}
      <LinkButton testID="tplib-close" label={copyOf('firm.tplib.close')} onPress={onDone} />
    </View>
  );
}
