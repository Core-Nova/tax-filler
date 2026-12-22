import { ScrollView } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { canSeeSettings } from '../model/more';
import { FirmFrame } from './FirmParts';
import { PlannerCard } from './PlannerCard';

/** The capacity planner under Money (AF36): who has room this week, and handing work to a colleague. */
export function PlannerScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  return (
    <FirmFrame
      title={copyOf('firm.plannerPage.title')}
      header={<Text color={colors.textSecondary}>{copyOf('firm.plannerPage.sub')}</Text>}
    >
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        <PlannerCard people={directory.people} canMove={canSeeSettings(me)} hiddenNote />
      </ScrollView>
    </FirmFrame>
  );
}
