import type { FirmRoleMatrix, RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { size, space, stroke } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { type Load, useLoad } from '../../../api/query/useLoad';
import { useFirm } from '../hooks/FirmProvider';
import { itemsOfLoad, useCalls, useRecordWrites, useRecords } from '../hooks/useRecordCalls';
import { type Coverage, editable, holds, roleNames, rolesBody, rolesNotice } from '../model/roles';
import { canManageMembers } from '../model/team';
import { CallNoticeLine, Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { RoleEditor } from './RoleEditor';

const GLYPH: Record<Coverage, string> = { all: '✓', some: '◐', none: '–' };
const LABEL_COLUMN = size.stageList;
const ROLE_COLUMN = size.touchTarget * 2;

type Copy = ReturnType<typeof useCopy>;

function glyphColor(colors: ReturnType<typeof useColors>, c: Coverage): string {
  if (c === 'all') return colors.success;
  return c === 'some' ? colors.warning : colors.textSecondary;
}

/** One cell of the matrix: a glyph, spoken as role, group and coverage. */
function Cell({
  coverage,
  label,
  testID,
}: Readonly<{ coverage: Coverage; label: string; testID: string }>) {
  const colors = useColors();
  return (
    <View
      style={{ width: ROLE_COLUMN, alignItems: 'center', justifyContent: 'center' }}
      role="cell"
      accessible
      accessibilityLabel={label}
      testID={testID}
    >
      <Text color={glyphColor(colors, coverage)}>{GLYPH[coverage]}</Text>
    </View>
  );
}

/** A group row, and its permissions one per row while it is open. */
function GroupRows({
  matrix,
  group,
}: Readonly<{
  matrix: FirmRoleMatrix;
  group: FirmRoleMatrix['groups'][number];
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View
      style={{ borderTopWidth: stroke.hairline, borderColor: colors.border }}
      testID={`roles-group-${group.key}`}
    >
      <View role="row" style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View role="rowheader" style={{ width: LABEL_COLUMN }}>
          <LinkButton
            align="flex-start"
            testID={`roles-group-open-${group.key}`}
            label={`${open ? '▾' : '▸'} ${group.label}`}
            onPress={() => {
              setOpen((v) => !v);
            }}
          />
        </View>
        {matrix.roles.map((role) => {
          const coverage: Coverage = role.coverage[group.key] ?? 'none';
          return (
            <Cell
              key={role.key}
              coverage={coverage}
              testID={`roles-cell-${group.key}-${role.key}`}
              label={copyOf('firm.roles.cellLabel', {
                role: role.label,
                group: group.label,
                coverage: copyOf(`firm.roles.cell.${coverage}`),
              })}
            />
          );
        })}
      </View>
      {open
        ? group.permissions.map((p) => (
            <PermissionRow key={p.key} matrix={matrix} permission={p} copyOf={copyOf} />
          ))
        : null}
    </View>
  );
}

function PermissionRow({
  matrix,
  permission,
  copyOf,
}: Readonly<{
  matrix: FirmRoleMatrix;
  permission: { key: string; label: string };
  copyOf: Copy;
}>) {
  const colors = useColors();
  return (
    <View
      role="row"
      style={{ flexDirection: 'row', paddingVertical: space.xs }}
      testID={`roles-perm-${permission.key}`}
    >
      <View role="rowheader">
        <Text
          variant="caption"
          color={colors.textSecondary}
          style={{ width: LABEL_COLUMN, paddingLeft: space.lg }}
        >
          {permission.label}
        </Text>
      </View>
      {matrix.roles.map((role) => {
        const held = holds(matrix, role.key, permission.key);
        return (
          <Cell
            key={role.key}
            coverage={held ? 'all' : 'none'}
            testID={`roles-perm-${permission.key}-${role.key}`}
            label={copyOf('firm.roles.permLabel', {
              role: role.label,
              permission: permission.label,
              held: copyOf(held ? 'firm.roles.held' : 'firm.roles.notHeld'),
            })}
          />
        );
      })}
    </View>
  );
}

/** The matrix roles × permission groups, the same for every member (AX01 catalogue, from the BFF). */
function RoleMatrixCard({ matrix }: Readonly<{ matrix: FirmRoleMatrix }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Section
      id="roles-matrix"
      title={copyOf('firm.roles.matrix')}
      note={copyOf('firm.roles.matrixNote')}
    >
      <Text variant="caption" color={colors.textSecondary} testID="roles-legend">
        {copyOf('firm.roles.legend')}
      </Text>
      <ScrollView horizontal>
        <View role="table" aria-label={copyOf('firm.roles.matrix')}>
          <View role="row" style={{ flexDirection: 'row', paddingBottom: space.xs }}>
            <View role="columnheader">
              <Text variant="label" color={colors.textSecondary} style={{ width: LABEL_COLUMN }}>
                {copyOf('firm.roles.group')}
              </Text>
            </View>
            {matrix.roles.map((role) => (
              <View key={role.key} role="columnheader">
                <Text
                  variant="label"
                  testID={`roles-head-${role.key}`}
                  style={{ width: ROLE_COLUMN, textAlign: 'center' }}
                >
                  {role.label}
                </Text>
              </View>
            ))}
          </View>
          {matrix.groups.map((group) => (
            <GroupRows key={group.key} matrix={matrix} group={group} />
          ))}
        </View>
      </ScrollView>
      {matrix.roles.map((role) => (
        <Text key={role.key} variant="caption" color={colors.textSecondary}>
          {`${role.label}: ${role.description}`}
        </Text>
      ))}
    </Section>
  );
}

interface MemberLine {
  id: string;
  name: string;
  roles: string[];
  record: RecordEnvelope;
}

function memberLines(records: RecordEnvelope[], copyOf: Copy): MemberLine[] {
  return records.map((record, index) => {
    const data = record.data as { displayName?: string; name?: string; roles?: string[] };
    return {
      id: record.id,
      name:
        data.displayName ?? data.name ?? copyOf('firm.member.numbered', { n: String(index + 1) }),
      roles: data.roles ?? [],
      record,
    };
  });
}

/** Who holds which role; a partner changes them here (identity-service decides, `last_partner` included). */
function MemberRoles({ matrix, manage }: Readonly<{ matrix: FirmRoleMatrix; manage: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const members = useRecords('members', { limit: 100 });
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const calls = useCalls(members.reload, rolesNotice);
  const writes = useRecordWrites('members', calls);
  const lines = memberLines(itemsOfLoad(members.state), copyOf);
  const save = useCallback(
    async (line: MemberLine, roles: string[]) => {
      const ok = await writes.edit(line.record, rolesBody(roles));
      setSaved(ok);
      return ok;
    },
    [writes],
  );
  return (
    <Section
      id="roles-members"
      title={copyOf('firm.roles.members')}
      note={copyOf(manage ? 'firm.roles.membersNote' : 'firm.roles.readOnly')}
      failed={members.state.status === 'error'}
      onRetry={members.reload}
    >
      {lines.map((line) => (
        <View key={line.id} style={{ gap: space.xs }} testID={`roles-member-${line.id}`}>
          <Text variant="label">{line.name}</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {roleNames(matrix, line.roles)}
          </Text>
          {manage && editable(line.record) && editing !== line.id ? (
            <ChipButton
              testID={`roles-change-${line.id}`}
              label={copyOf('firm.roles.change')}
              disabled={calls.busy}
              onPress={() => {
                setSaved(false);
                calls.clear();
                setEditing(line.id);
              }}
            />
          ) : null}
          {manage && editing === line.id ? (
            <RoleEditor
              matrix={matrix}
              member={line}
              busy={calls.busy}
              onSave={(roles) => save(line, roles)}
              onClose={() => {
                setEditing(null);
              }}
            />
          ) : null}
        </View>
      ))}
      {saved ? (
        <Text testID="roles-saved" accessibilityRole="alert" color={colors.success}>
          {copyOf('firm.roles.saved')}
        </Text>
      ) : null}
      <CallNoticeLine notice={calls.notice} onReload={members.reload} testID="roles-notice" />
    </Section>
  );
}

function MatrixLoad({
  load,
  onRetry,
}: Readonly<{ load: Load<FirmRoleMatrix>; onRetry: () => void }>) {
  const copyOf = useCopy();
  if (load.status !== 'error') return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="roles-failed">
        <Text accessibilityRole="alert">{copyOf('firm.roles.failed')}</Text>
        <LinkButton
          align="flex-start"
          testID="roles-retry"
          label={copyOf('firm.roles.retry')}
          onPress={onRetry}
        />
      </View>
    </Card>
  );
}

/**
 * The Roles tab of the firm settings (2026-12-22): every member sees what each role allows and who holds which; a
 * member with `firm.members.manage` (a partner) changes a colleague's roles after reviewing what changes.
 */
export function RolesTab() {
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const matrix = useLoad(() => api.roles(), lang);
  const manage = canManageMembers(me);
  if (matrix.state.status !== 'ready')
    return <MatrixLoad load={matrix.state} onRetry={matrix.reload} />;
  return (
    <>
      <RoleMatrixCard matrix={matrix.state.data} />
      <MemberRoles matrix={matrix.state.data} manage={manage} />
    </>
  );
}
