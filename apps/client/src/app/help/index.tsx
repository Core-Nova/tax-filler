import { HelpScreen } from '../../features/help/components/HelpScreen';

/** `/help`: the help articles (OP08, flag `support.help_center`); signed out or flag off goes to the start. */
export default function HelpRoute() {
  return <HelpScreen />;
}
