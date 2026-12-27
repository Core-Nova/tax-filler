import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { Card, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate, formatTime } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame } from '../../firm/components/FirmParts';
import type { NoticesApi } from '../api/noticesApi';
import { useHttpNoticesApi, useNotices, type NoticesState } from '../hooks/useNotices';
import { PORTAL_HOME, noticeText, type SentNotice } from '../model/notices';

function NoticeRow({
  notice,
  catalogue,
  onRead,
}: Readonly<{
  notice: SentNotice;
  onRead: (notice: SentNotice) => void;
  catalogue: Extract<NoticesState, { kind: 'ready' }>['catalogue'];
}>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const { title, body } = noticeText(notice, catalogue);
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`notice-${notice.eventId}`}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {body ? <Text color={colors.textSecondary}>{body}</Text> : null}
        <Text
          variant="caption"
          color={colors.textSecondary}
          testID={`notice-when-${notice.eventId}`}
        >
          {`${formatDate(notice.at, lang)} ${formatTime(notice.at)}`}
        </Text>
        <View accessibilityRole="list" style={{ gap: 2 }}>
          {notice.channels.map((c) => (
            <View key={c.channel} role="listitem">
              <Text
                variant="caption"
                color={colors.textSecondary}
                testID={`notice-channel-${notice.eventId}-${c.channel}`}
              >
                {copyOf('portal.notices.channelLine', {
                  channel: copyOf(`portal.notices.channel.${c.channel}`),
                  status: copyOf(`portal.notices.status.${c.status}`),
                })}
              </Text>
            </View>
          ))}
        </View>
        {notice.read ? null : (
          <Text variant="label" testID={`notice-unread-${notice.eventId}`}>
            {`● ${copyOf('portal.notices.unread')}`}
          </Text>
        )}
        {!notice.read && notice.inboxItemId ? (
          <SecondaryButton
            testID={`notice-read-${notice.eventId}`}
            label={copyOf('portal.notices.markRead')}
            onPress={() => {
              onRead(notice);
            }}
          />
        ) : null}
      </View>
    </Card>
  );
}

function NoticeList({
  data,
  paging,
  pagingFailed,
  readFailed,
  onMore,
  onRead,
}: Readonly<{
  data: Extract<NoticesState, { kind: 'ready' }>;
  paging: boolean;
  pagingFailed: boolean;
  readFailed: boolean;
  onMore: () => void;
  onRead: (notice: SentNotice) => void;
}>) {
  const colors = useColors();
  const copyOf = useCopy();
  if (data.items.length === 0) {
    return (
      <Text testID="notices-empty" color={colors.textSecondary}>
        {copyOf('portal.notices.empty')}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.md }} testID="notices-list" accessibilityRole="list">
        {data.items.map((n) => (
          <View key={n.eventId} role="listitem">
            <NoticeRow notice={n} catalogue={data.catalogue} onRead={onRead} />
          </View>
        ))}
      </View>
      {readFailed ? (
        <Text testID="notices-read-error" accessibilityRole="alert" color={colors.error}>
          {copyOf('portal.notices.readFailed')}
        </Text>
      ) : null}
      {pagingFailed ? (
        <Text testID="notices-more-error" accessibilityRole="alert" color={colors.error}>
          {copyOf('portal.notices.moreFailed')}
        </Text>
      ) : null}
      {data.more ? (
        <SecondaryButton
          testID="notices-more"
          label={copyOf('portal.notices.more')}
          disabled={paging}
          onPress={onMore}
        />
      ) : null}
    </View>
  );
}

function NoticesBody({ api }: Readonly<{ api: NoticesApi }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, paging, pagingFailed, readFailed, reload, loadMore, markRead } = useNotices(
    api,
    lang,
  );
  return (
    <FirmFrame scroll title={copyOf('portal.notices.title')}>
      {state.kind === 'error' ? (
        <View style={{ gap: space.md }} testID="notices-error" accessibilityRole="alert">
          <Text>{copyOf('portal.notices.failed')}</Text>
          <PrimaryButton
            testID="notices-retry"
            label={copyOf('portal.notices.retry')}
            onPress={reload}
          />
        </View>
      ) : null}
      {state.kind === 'loading' ? (
        <Text testID="notices-loading">{copyOf('portal.notices.loading')}</Text>
      ) : null}
      {state.kind === 'ready' ? (
        <NoticeList
          data={state}
          paging={paging}
          pagingFailed={pagingFailed}
          readFailed={readFailed}
          onMore={() => {
            void loadMore();
          }}
          onRead={(notice) => {
            void markRead(notice);
          }}
        />
      ) : null}
    </FirmFrame>
  );
}

function WithHttpApi() {
  return <NoticesBody api={useHttpNoticesApi()} />;
}

/** What was sent to her: channel, time, and the catalogue text (AF61, flag `portal.notices_page`; off, back to the portal home). */
export function NoticesScreen({ api }: Readonly<{ api?: NoticesApi }>) {
  const on = useFlag('portal.notices_page');
  if (!on) return <Redirect href={toHref(PORTAL_HOME)} />;
  return api ? <NoticesBody api={api} /> : <WithHttpApi />;
}
