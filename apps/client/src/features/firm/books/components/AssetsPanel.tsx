import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Tap, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { ChoiceRow, Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { fire } from '../../accounting/hooks/useCalls';
import { plainAmount } from '../../accounting/model/amounts';
import { useBooksApi } from '../hooks/useBooks';
import { usePages } from '../hooks/usePages';
import type { FixedAsset } from '../model/types';
import type { Books } from '../model/workspace';
import { AssetForm } from './AssetForm';
import { AssetPage } from './AssetPage';
import { MoreRows } from './BookParts';

type Status = '' | 'active' | 'disposed';

function AssetRow({
  asset,
  onOpen,
}: Readonly<{ asset: FixedAsset; onOpen: (id: string) => void }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const { data } = asset;
  return (
    <Tap
      testID={`books-asset-row-${asset.id}`}
      accessibilityRole="button"
      onPress={() => {
        onOpen(asset.id);
      }}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.sm,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 200 }}>
        <Text variant="label" color={colors.brand}>{`${data.inventoryNumber} ${data.name} `}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {`${formatDate(data.acquiredOn, lang)} `}
        </Text>
      </View>
      <Text variant="label">{`${plainAmount(data.cost, lang)} `}</Text>
      <StatusChip status={asset.status} />
    </Tap>
  );
}

/** The fixed assets of a company; one opens with its plans, and a form adds or changes one. */
export function AssetsPanel({ books }: Readonly<{ books: Books }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [status, setStatus] = useState<Status>('');
  const [openId, setOpenId] = useState('');
  const [form, setForm] = useState(false);
  const pages = usePages(
    (cursor) => api.assets(books.entityId, status, cursor),
    `${lang}:${books.entityId}:${status}`,
    books.stamp,
  );
  const open = pages.items.find((asset) => asset.id === openId);
  const saved = useCallback((id: string) => {
    setForm(false);
    setOpenId(id);
  }, []);
  const list = (
    <Section
      id="books-assets"
      title={copyOf('firm.books.section.assets')}
      note={copyOf('firm.books.assets.what')}
    >
      {books.writable ? (
        <View style={{ flexDirection: 'row' }}>
          <ChipButton
            testID="books-asset-add"
            label={copyOf('firm.books.asset.new')}
            onPress={() => {
              setOpenId('');
              setForm(true);
            }}
          />
        </View>
      ) : null}
      <ChoiceRow
        id="books-assets-status"
        none={copyOf('firm.books.assets.status.all')}
        choices={(['active', 'disposed'] as const).map((value) => ({
          value,
          label: copyOf(`firm.books.assets.status.${value}`),
        }))}
        value={status}
        onChange={(value) => {
          setStatus(value as Status);
        }}
      />
      <LoadGate load={pages.load} onRetry={pages.reload}>
        {(assets) =>
          assets.length === 0 ? (
            <Text testID="books-assets-empty">
              {copyOf(status === '' ? 'firm.books.assets.empty' : 'firm.books.empty.filtered')}
            </Text>
          ) : (
            assets.map((asset) => <AssetRow key={asset.id} asset={asset} onOpen={setOpenId} />)
          )
        }
      </LoadGate>
      <MoreRows
        cursor={pages.cursor}
        more={pages.more}
        testID="books-assets-more"
        onMore={() => {
          fire(pages.loadMore());
        }}
      />
    </Section>
  );
  return (
    <ScrollView tabIndex={0} contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
      {form ? (
        <AssetForm
          books={books}
          asset={open ?? null}
          onDone={saved}
          onClose={() => {
            setForm(false);
          }}
        />
      ) : null}
      {open && !form ? (
        <AssetPage
          key={open.id}
          books={books}
          asset={open}
          onEdit={() => {
            setForm(true);
          }}
          onBack={() => {
            setOpenId('');
          }}
        />
      ) : null}
      {open || form ? null : list}
    </ScrollView>
  );
}
