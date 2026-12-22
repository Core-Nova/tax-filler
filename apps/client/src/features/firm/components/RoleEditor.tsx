import type { FirmRoleMatrix } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { type GroupEffect, groupEffects, roleNames, rolesProblem } from '../model/roles';
import { Caption, MultiChoiceRow } from './FileParts';

interface Member {
  id: string;
  name: string;
  roles: string[];
}

/** The review step: the roles before and after, and each permission group whose coverage moves. */
function Review({
  matrix,
  member,
  roles,
  effects,
  busy,
  onSave,
  onBack,
}: Readonly<{
  matrix: FirmRoleMatrix;
  member: Member;
  roles: string[];
  effects: GroupEffect[];
  busy: boolean;
  onSave: () => void;
  onBack: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID="roles-review">
      <Text variant="label">{copyOf('firm.roles.review')}</Text>
      <Text testID="roles-review-from">
        {copyOf('firm.roles.from', { roles: roleNames(matrix, member.roles) })}
      </Text>
      <Text testID="roles-review-to">
        {copyOf('firm.roles.to', { roles: roleNames(matrix, roles) })}
      </Text>
      <Caption text={copyOf('firm.roles.effects')} />
      {effects.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.roles.noEffect')}</Text>
      ) : null}
      {effects.map((e) => (
        <Text key={e.key} testID={`roles-effect-${e.key}`}>
          {copyOf('firm.roles.effect', {
            group: e.label,
            before: copyOf(`firm.roles.cell.${e.before}`),
            after: copyOf(`firm.roles.cell.${e.after}`),
          })}
        </Text>
      ))}
      <PrimaryButton
        testID="roles-save"
        label={copyOf('firm.roles.save')}
        loading={busy}
        onPress={onSave}
      />
      <LinkButton
        align="flex-start"
        testID="roles-back"
        label={copyOf('firm.roles.back')}
        onPress={onBack}
      />
    </View>
  );
}

/**
 * A partner's change of one member's roles (2026-12-22): choose the roles, review what changes, then save. A refusal
 * (`last_partner`) brings the choice back; the screen shows the notice.
 */
export function RoleEditor({
  matrix,
  member,
  busy,
  onSave,
  onClose,
}: Readonly<{
  matrix: FirmRoleMatrix;
  member: Member;
  busy: boolean;
  onSave: (roles: string[]) => Promise<boolean>;
  onClose: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [roles, setRoles] = useState<string[]>(member.roles);
  const [step, setStep] = useState<'choose' | 'review'>('choose');
  const [shown, setShown] = useState(false);
  const problem = shown ? rolesProblem(member.roles, roles) : null;
  if (step === 'review') {
    return (
      <Review
        matrix={matrix}
        member={member}
        roles={roles}
        effects={groupEffects(matrix, member.roles, roles)}
        busy={busy}
        onSave={() => {
          void onSave(roles).then((ok) => {
            if (ok) onClose();
            else setStep('choose');
          });
        }}
        onBack={() => {
          setStep('choose');
        }}
      />
    );
  }
  return (
    <View style={{ gap: space.sm }} testID={`roles-editor-${member.id}`}>
      <Caption text={copyOf('firm.roles.choose', { name: member.name })} />
      <MultiChoiceRow
        id="roles-pick"
        choices={matrix.roles.map((r) => ({ value: r.key, label: r.label }))}
        values={roles}
        onToggle={(r) => {
          setRoles((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
        }}
      />
      {problem ? (
        <Text testID="roles-problem" accessibilityRole="alert" color={colors.error}>
          {copyOf(problem === 'empty' ? 'firm.roles.empty' : 'firm.roles.unchanged')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="roles-review-open"
        label={copyOf('firm.roles.review')}
        onPress={() => {
          setShown(true);
          if (!rolesProblem(member.roles, roles)) setStep('review');
        }}
      />
      <LinkButton
        align="flex-start"
        testID="roles-cancel"
        label={copyOf('firm.roles.cancel')}
        onPress={onClose}
      />
    </View>
  );
}
