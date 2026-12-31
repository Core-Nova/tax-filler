import type { BffFirmApi } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { useLoad } from '../../../api/query/useLoad';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { can } from '../model/more';
import {
  detailsFormOf,
  detailsUpdateOf,
  LEGAL_FIELDS,
  type DetailsForm,
} from '../model/legalDetails';
import { ChipButton } from './FirmParts';

type Details = BffFirmApi.components['schemas']['FirmLegalDetails'];

const PATH = '/api/firm/v1/settings/legal-details';

/** Saving replaces the whole record; `If-Match` once it exists. */
function useSave(stored: Details, onSaved: (next: Details) => void) {
  const { api } = useAuth();
  const [form, setForm] = useState<DetailsForm>(() => detailsFormOf(stored));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'saved' | 'failed' | 'changed' | null>(null);
  const change = useCallback((patch: Partial<DetailsForm>) => {
    setNote(null);
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);
  const save = useCallback(async () => {
    setBusy(true);
    try {
      const ifMatch = stored.version > 0 ? { ifMatch: `"${String(stored.version)}"` } : {};
      const next = await api.request<Details>('PUT', PATH, detailsUpdateOf(form), {
        retries: 0,
        ...ifMatch,
      });
      onSaved(next);
      setNote('saved');
    } catch (e) {
      setNote(e instanceof ApiError && e.code === 'record_changed' ? 'changed' : 'failed');
    } finally {
      setBusy(false);
    }
  }, [api, form, stored.version, onSaved]);
  return { form, busy, note, change, save };
}

function Editor({ initial }: Readonly<{ initial: Details }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const mayEdit = can(me, 'firm.manage');
  const [stored, setStored] = useState(initial);
  const editor = useSave(stored, setStored);
  const { form, change } = editor;
  return (
    <View style={{ gap: space.sm }} testID="legal-details">
      <Text variant="answer" accessibilityRole="header">
        {copyOf('firm.legal.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.legal.note')}
      </Text>
      {LEGAL_FIELDS.map((key) => (
        <Field
          key={key}
          testID={`legal-${key}`}
          label={copyOf(`firm.legal.${key}`)}
          value={form[key]}
          editable={mayEdit}
          onChangeText={(value) => {
            change({ [key]: value });
          }}
        />
      ))}
      <Text variant="label">{copyOf('firm.legal.vat')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {([true, false] as const).map((value) => (
          <ChipButton
            key={String(value)}
            testID={`legal-vat-${value ? 'yes' : 'no'}`}
            label={copyOf(value ? 'firm.legal.vatYes' : 'firm.legal.vatNo')}
            selected={form.vatRegistered === value}
            disabled={!mayEdit}
            onPress={() => {
              change({ vatRegistered: value });
            }}
          />
        ))}
      </View>
      {form.vatRegistered === true ? (
        <Field
          testID="legal-vatNumber"
          label={copyOf('firm.legal.vatNumber')}
          value={form.vatNumber}
          editable={mayEdit}
          autoCapitalize="characters"
          onChangeText={(vatNumber) => {
            change({ vatNumber });
          }}
        />
      ) : null}
      {stored.missing.length > 0 ? (
        <Text testID="legal-missing">
          {copyOf('firm.legal.missing', {
            fields: stored.missing.map((f) => copyOf(`firm.pp.missing.firm.${f}`)).join(', '),
          })}
        </Text>
      ) : null}
      {mayEdit ? (
        <PrimaryButton
          testID="legal-save"
          label={copyOf('firm.legal.save')}
          loading={editor.busy}
          onPress={() => void editor.save()}
        />
      ) : null}
      {editor.note ? (
        <Text accessibilityRole="alert" testID={`legal-${editor.note}`}>
          {copyOf(`firm.legal.${editor.note}`)}
        </Text>
      ) : null}
    </View>
  );
}

/** V45: the firm's legal details in the settings; nothing while the features that use them are off (404). */
export function LegalDetailsCard() {
  const { api } = useAuth();
  const copyOf = useCopy();
  const { state } = useLoad(() => api.request<Details>('GET', PATH, undefined, { retries: 0 }));
  if (state.status === 'loading') return null;
  if (state.status === 'error') {
    return /not_found$/.test(state.code) ? null : (
      <Card>
        <Text accessibilityRole="alert">{copyOf('firm.legal.loadFailed')}</Text>
      </Card>
    );
  }
  return (
    <Card>
      <Editor initial={state.data} />
    </Card>
  );
}
