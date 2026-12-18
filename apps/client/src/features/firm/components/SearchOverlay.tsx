import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Card, Field, LinkButton, Screen, Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import { useSearch } from '../hooks/useSearch';
import { canSearch, hitPath, hitState } from '../model/search';
import { PartialNote } from './FirmParts';

/** The search of the firm workspace over `GET /api/firm/v1/search`: type, pick a hit, the record opens. */
export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const copyOf = useCopy();
  const colors = useColors();
  const [text, setText] = useState('');
  const search = useSearch(text);
  const result = search.state.status === 'ready' ? search.state.result : null;
  const back = useCallback(() => {
    onClose();
    return true;
  }, [onClose]);
  return (
    <Screen wide onBack={back}>
      <Text variant="title" accessibilityRole="header" testID="search-title">
        {copyOf('firm.search.title')}
      </Text>
      <Field
        testID="search-input"
        label={copyOf('firm.search.label')}
        hint={copyOf('firm.search.hint')}
        value={text}
        onChangeText={setText}
        autoFocus
        autoCapitalize="none"
        returnKeyType="search"
      />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm }}>
        {search.state.status === 'loading' ? (
          <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
        ) : null}
        {search.state.status === 'error' ? (
          <View testID="search-error" accessibilityRole="alert" style={{ gap: space.xs }}>
            <Text color={colors.error}>{copyOf('firm.search.failed')}</Text>
            <LinkButton
              testID="search-retry"
              align="flex-start"
              label={copyOf('firm.partialRetry')}
              onPress={search.retry}
            />
          </View>
        ) : null}
        {result?.partial?.includes('search') ? (
          <PartialNote name="search" onRetry={search.retry} />
        ) : null}
        {result && result.items.length === 0 && !result.partial?.includes('search') ? (
          <Text testID="search-none" color={colors.textSecondary}>
            {copyOf('firm.search.none')}
          </Text>
        ) : null}
        {canSearch(text)
          ? result?.items.map((hit) => {
              const path = hitPath(hit);
              const state = hitState(hit);
              return (
                <Card key={`${hit.type}-${hit.id}`}>
                  <Tap
                    testID={`hit-${hit.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={hit.title}
                    accessibilityState={{ disabled: path === null }}
                    disabled={path === null}
                    onPress={() => {
                      if (path === null) return;
                      onClose();
                      router.push(path as Href);
                    }}
                  >
                    <Text variant="answer">{hit.title}</Text>
                    <Text variant="caption" color={colors.textSecondary}>
                      {[copyOf(`firm.search.type.${hit.type}`), state].filter(Boolean).join(' · ')}
                    </Text>
                    {path === null ? (
                      <Text variant="caption" color={colors.textSecondary}>
                        {copyOf('firm.search.noScreen')}
                      </Text>
                    ) : null}
                  </Tap>
                </Card>
              );
            })
          : null}
      </ScrollView>
      <LinkButton testID="search-close" label={copyOf('firm.search.close')} onPress={onClose} />
    </Screen>
  );
}
