import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { PrimaryButton } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { type Colors, space, type as typeScale } from '../../../theme/tokens';
import { reportUnexpectedError } from '../api/install';
import { fallbackText } from '../model/fallbackText';
import type { ErrorKind } from '../model/event';
import type { Language } from '../../../i18n/messages';

interface Props {
  children: ReactNode;
  colors: Colors;
  lang: Language;
  /** The reporter; the app's installed one unless a test passes its own. */
  report?: (error: unknown, kind: ErrorKind) => void;
}
interface State {
  failed: boolean;
}

/**
 * Catches render errors below it, reports each one once (scrubbed, only with a DSN and consent) and shows a short
 * apology with a retry instead of a blank screen. The component stack is not read: it names components of the
 * screen and is not needed to group the error.
 */
export class ReportingErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    (this.props.report ?? reportUnexpectedError)(error, 'render');
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const text = fallbackText(this.props.lang);
    const { colors } = this.props;
    return (
      <View
        accessibilityRole="alert"
        style={{ flex: 1, padding: space.xl, gap: space.md, justifyContent: 'center' }}
      >
        <Text style={{ color: colors.text, ...typeScale.title }}>{text.title}</Text>
        <Text style={{ color: colors.textSecondary }}>{text.body}</Text>
        <PrimaryButton label={text.retry} onPress={() => this.setState({ failed: false })} />
      </View>
    );
  }
}

/** The boundary of the app: colours and language come from the providers it sits inside. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <ReportingErrorBoundary colors={colors} lang={lang}>
      {children}
    </ReportingErrorBoundary>
  );
}
