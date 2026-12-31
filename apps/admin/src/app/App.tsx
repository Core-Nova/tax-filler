import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { SessionGate } from '../features/session/components/SessionGate';
import { SessionProvider, useMe } from '../features/session/hooks/useSession';
import { SECTIONS, type Section, canUse } from '../features/session/model/access';
import { AccountantsPage } from '../pages/AccountantsPage';
import { AuditPage } from '../pages/AuditPage';
import { ComingSoonPage } from '../pages/ComingSoonPage';
import { EmailTemplatesPage } from '../pages/EmailTemplatesPage';
import { EmergencyAccessPage } from '../pages/EmergencyAccessPage';
import { FirmDeletionsPage } from '../pages/FirmDeletionsPage';
import { NoAccessPage } from '../pages/NoAccessPage';
import { FlagsPage } from '../pages/FlagsPage';
import { HelpArticlesPage } from '../pages/HelpArticlesPage';
import { OverviewPage } from '../pages/OverviewPage';
import { PacksPage } from '../pages/PacksPage';
import { RefundsPage } from '../pages/RefundsPage';
import { ReportsPage } from '../pages/ReportsPage';
import { SupportInboxPage } from '../pages/SupportInboxPage';
import { SystemPage } from '../pages/SystemPage';
import { UsagePage } from '../pages/UsagePage';
import { UsersPage } from '../pages/UsersPage';

/** Built sections by id; a section without an entry here shows its "coming in phase" page. */
const PAGES: Record<string, () => ReactElement> = {
  overview: () => <OverviewPage />,
  flags: () => <FlagsPage />,
  users: () => <UsersPage />,
  accountants: () => <AccountantsPage />,
  emergency: () => <EmergencyAccessPage />,
  usage: () => <UsagePage />,
  reports: () => <ReportsPage />,
  system: () => <SystemPage />,
  packs: () => <PacksPage />,
  email: () => <EmailTemplatesPage />,
  audit: () => <AuditPage />,
  help: () => <HelpArticlesPage />,
  support: () => <SupportInboxPage />,
  refunds: () => <RefundsPage />,
  deletions: () => <FirmDeletionsPage />,
};

function SectionPage({ section }: { section: Section }) {
  const me = useMe();
  if (!canUse(me.roles, section)) return <NoAccessPage />;
  const page = PAGES[section.id];
  return page ? page() : <ComingSoonPage section={section} />;
}

/** Session, gate and routes. The router is supplied by the caller (BrowserRouter, MemoryRouter in tests). */
export function App() {
  return (
    <SessionProvider>
      <SessionGate>
        <Routes>
          <Route element={<AppShell />}>
            {SECTIONS.map((section) => (
              <Route
                key={section.id}
                path={section.path}
                element={<SectionPage section={section} />}
              />
            ))}
            <Route path="*" element={<NoAccessPage />} />
          </Route>
        </Routes>
      </SessionGate>
    </SessionProvider>
  );
}
