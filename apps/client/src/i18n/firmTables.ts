/**
 * The text of the firm workspace (routes under /firm), by language: the tables firmCatalog.ts adds to `messages` when the
 * firm area loads (MB07). Data only; messages.ts reads its type. The order is the one the tables had in messages.ts (a
 * later table wins a shared key).
 */
import { workspaceFrameMessages } from './workspaceFrameMessages';
import { areaTabsMessages } from './areaTabsMessages';
import { clientTabsMessages } from './clientTabsMessages';
import { authorityMessages } from './authorityMessages';
import { bookMessages } from './bookMessages';
import { bookkeepingBridgeMessages } from './bookkeepingBridgeMessages';
import { journalImportMessages } from './journalImportMessages';
import { statementMatchingMessages } from './statementMatchingMessages';
import { crmMessages } from './crmMessages';
import { onboardingMessages } from './onboardingMessages';
import { dataProtectionMessages } from './dataProtectionMessages';
import { firmConsumerMessages } from './firmConsumerMessages';
import { firmErasureMessages } from './firmErasureMessages';
import { firmExportMessages } from './firmExportMessages';
import { firmFileMessages } from './firmFileMessages';
import { firmInboxMessages } from './firmInboxMessages';
import { firmMailMessages } from './firmMailMessages';
import { firmPhoneMessages } from './firmPhoneMessages';
import { firmPlannerMessages } from './firmPlannerMessages';
import { firmProposalMessages } from './firmProposalMessages';
import { firmRecordsMessages } from './firmRecordsMessages';
import { invoiceMessages } from './invoiceMessages';
import { firmStoreMessages } from './firmStoreMessages';
import { firmDocTypeMessages } from './firmDocTypeMessages';
import { firmTimerMessages } from './firmTimerMessages';
import { firmWorkMessages } from './firmWorkMessages';
import { paletteMessages } from './paletteMessages';
import { payrollMessages } from './payrollMessages';
import { quickCreateMessages } from './quickCreateMessages';
import { recordSheetMessages } from './recordSheetMessages';
import { recurringWorkMessages } from './recurringWorkMessages';
import { rolesMessages } from './rolesMessages';
import { corporateMessages } from './corporateMessages';
import { conditionalDeadlineMessages } from './conditionalDeadlineMessages';
import { registrationMessages } from './registrationMessages';
import { serviceCatalogueMessages } from './serviceCatalogueMessages';
import { templateLibraryMessages } from './templateLibraryMessages';
import { firmPublicPageMessages } from './firmPublicPageMessages';
import { firmReturnItemsMessages } from './firmReturnItemsMessages';
import { vatMessages } from './vatMessages';
import { workflowMessages } from './workflowMessages';

export const firmTables = {
  bg: {
    ...firmWorkMessages.bg,
    ...firmPlannerMessages.bg,
    ...firmProposalMessages.bg,
    ...dataProtectionMessages.bg,
    ...firmErasureMessages.bg,
    ...firmExportMessages.bg,
    ...templateLibraryMessages.bg,
    ...recurringWorkMessages.bg,
    ...firmConsumerMessages.bg,
    ...firmInboxMessages.bg,
    ...firmMailMessages.bg,
    ...firmStoreMessages.bg,
    ...bookkeepingBridgeMessages.bg,
    ...journalImportMessages.bg,
    ...statementMatchingMessages.bg,
    ...firmTimerMessages.bg,
    ...workspaceFrameMessages.bg,
    ...areaTabsMessages.bg,
    ...clientTabsMessages.bg,
    ...workflowMessages.bg,
    ...paletteMessages.bg,
    ...recordSheetMessages.bg,
    ...firmPhoneMessages.bg,
    ...firmFileMessages.bg,
    ...crmMessages.bg,
    ...onboardingMessages.bg,
    ...authorityMessages.bg,
    ...firmRecordsMessages.bg,
    ...invoiceMessages.bg,
    ...quickCreateMessages.bg,
    ...rolesMessages.bg,
    ...serviceCatalogueMessages.bg,
    ...conditionalDeadlineMessages.bg,
    ...registrationMessages.bg,
    ...vatMessages.bg,
    ...payrollMessages.bg,
    ...firmDocTypeMessages.bg,
    ...corporateMessages.bg,
    ...bookMessages.bg,
    ...firmReturnItemsMessages.bg,
    ...firmPublicPageMessages.bg,
  },
  en: {
    ...firmWorkMessages.en,
    ...firmPlannerMessages.en,
    ...firmProposalMessages.en,
    ...dataProtectionMessages.en,
    ...firmErasureMessages.en,
    ...firmExportMessages.en,
    ...templateLibraryMessages.en,
    ...recurringWorkMessages.en,
    ...firmConsumerMessages.en,
    ...firmInboxMessages.en,
    ...firmMailMessages.en,
    ...firmStoreMessages.en,
    ...bookkeepingBridgeMessages.en,
    ...journalImportMessages.en,
    ...statementMatchingMessages.en,
    ...firmTimerMessages.en,
    ...workspaceFrameMessages.en,
    ...areaTabsMessages.en,
    ...clientTabsMessages.en,
    ...workflowMessages.en,
    ...paletteMessages.en,
    ...recordSheetMessages.en,
    ...firmPhoneMessages.en,
    ...firmFileMessages.en,
    ...crmMessages.en,
    ...onboardingMessages.en,
    ...authorityMessages.en,
    ...firmRecordsMessages.en,
    ...invoiceMessages.en,
    ...quickCreateMessages.en,
    ...rolesMessages.en,
    ...serviceCatalogueMessages.en,
    ...conditionalDeadlineMessages.en,
    ...registrationMessages.en,
    ...vatMessages.en,
    ...payrollMessages.en,
    ...firmDocTypeMessages.en,
    ...corporateMessages.en,
    ...bookMessages.en,
    ...firmReturnItemsMessages.en,
    ...firmPublicPageMessages.en,
  },
} as const;

export type FirmTables = typeof firmTables;
