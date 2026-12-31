import type { PackJurisdiction } from '@taxfiller/api-types';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useContentWidth, useInFrame } from '../../../components/contentWidth';
import { Card, Screen, Text } from '../../../components/ui';
import type { CaseInfo } from '../../../interview/types';
import { HomeDeletion } from '../../caseDeletion';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { type HomeData, type MainAction, homeLayoutFor, mainAction } from '../model/home';
import {
  AccountCard,
  DocumentsButton,
  type HomeLinkActions,
  HomeLinks,
  LoadFailed,
  MainButton,
  ReturnsStartFailed,
} from './HomeParts';
import { HomeReturns } from './HomeReturns';
import { HomeProgress } from './HomeStages';

interface HomeBodyProps extends HomeLinkActions {
  me: { id: string; roles: string[]; email?: unknown };
  home: HomeData | null;
  /** The return Home is about (picked or just started here); absent means the server's own return. */
  focus?: CaseInfo | null;
  /** The room the page has; absent, the window's width less a frame's sidebar (tests pass one). */
  width?: number;
  onContinue: () => void;
  onDocuments: () => void;
  /** Set when the stages could not be read (a service is down or slow): the screen says so and offers to try again. */
  onRetry?: () => void;
  /** Every return by country and year, and the ones to start (CY17); drawn only when there is something to choose. */
  returns?: {
    cases: CaseInfo[];
    choices: PackJurisdiction[];
    failed?: boolean;
    onStart: (j: PackJurisdiction) => void;
    /** Opens a return: the interview, documents and review then work on it. */
    onOpen?: (caseId: string) => void;
  };
}

function Title() {
  const { t } = useI18n();
  return (
    <Text variant="question" accessibilityRole="header" testID="home-title">
      {t('home.title')}
    </Text>
  );
}

/** The return's progress, the list of returns and a failed start: the main column on a wide page. */
function ReturnParts({ props, focus }: { props: HomeBodyProps; focus: CaseInfo | null }) {
  const { home, returns } = props;
  return (
    <>
      <HomeProgress home={home} focus={focus} />
      {returns ? (
        <HomeReturns
          cases={returns.cases}
          choices={returns.choices}
          states={home?.returns}
          onStart={returns.onStart}
          {...(returns.onOpen ? { onOpen: returns.onOpen } : {})}
        />
      ) : null}
      {returns?.failed ? <ReturnsStartFailed /> : null}
      <HomeDeletion cases={returns?.cases ?? []} focus={focus} />
    </>
  );
}

/** Phone: one column; Start or Continue and Documents stay pinned at the foot, everything else scrolls above them. */
function PhoneHome({ props, focus, action }: LayoutProps) {
  return (
    <Screen
      scroll
      footer={
        <>
          <MainButton action={action} onPress={props.onContinue} />
          <DocumentsButton onPress={props.onDocuments} />
        </>
      }
    >
      <Title />
      {props.onRetry ? <LoadFailed onRetry={props.onRetry} /> : null}
      <ReturnParts props={props} focus={focus} />
      <AccountCard me={props.me} />
      <HomeLinks
        actions={props}
        isAccountant={props.me.roles.includes('ACCOUNTANT')}
        inFrame={false}
      />
    </Screen>
  );
}

/**
 * Tablet and desktop (DM08): the whole page scrolls, the actions sit beside the heading, and the cards stand side by
 * side (the return on the left, the account and the other links on the right), wrapping when the room runs out.
 */
function WideHome({ props, focus, action }: LayoutProps) {
  const colors = useColors();
  const { t } = useI18n();
  const inFrame = useInFrame();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        testID="home-page"
        contentContainerStyle={{
          width: '100%',
          maxWidth: size.wideColumn,
          alignSelf: 'center',
          padding: space.xl,
          gap: space.xl,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.lg,
          }}
        >
          <Title />
          <View
            testID="home-actions"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}
          >
            <MainButton action={action} onPress={props.onContinue} />
            <DocumentsButton onPress={props.onDocuments} />
          </View>
        </View>
        {props.onRetry ? <LoadFailed onRetry={props.onRetry} /> : null}
        <View
          testID="home-columns"
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            gap: space.xl,
          }}
        >
          <View style={{ flexGrow: 2, flexBasis: size.sidePanel, gap: space.lg }}>
            <ReturnParts props={props} focus={focus} />
          </View>
          <View style={{ flexGrow: 1, flexBasis: size.sidePanel, gap: space.lg }}>
            <AccountCard me={props.me} />
            <Card testID="home-more">
              <Text variant="label" accessibilityRole="header" aria-level={2}>
                {t('home.more')}
              </Text>
              <HomeLinks
                actions={props}
                isAccountant={props.me.roles.includes('ACCOUNTANT')}
                inFrame={inFrame}
              />
            </Card>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

interface LayoutProps {
  props: HomeBodyProps;
  focus: CaseInfo | null;
  action: MainAction;
}

/** What the signed-in home shows; separate from the route so a test can render it with data. */
export function HomeBody(props: HomeBodyProps) {
  const room = useContentWidth();
  const width = props.width ?? room;
  const focus = props.focus === undefined ? (props.home?.case ?? null) : props.focus;
  const action = mainAction(focus, props.home);
  return homeLayoutFor(width) === 'wide' ? (
    <WideHome props={props} focus={focus} action={action} />
  ) : (
    <PhoneHome props={props} focus={focus} action={action} />
  );
}
