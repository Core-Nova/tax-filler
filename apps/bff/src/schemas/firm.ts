import { z } from 'zod';

/**
 * Request shapes of `/api/firm/v1` (contracts/openapi/bff-firm.yaml). The BFF bounds sizes and shapes; the owning
 * service validates the record fields themselves. Query parameters the contract does not name are dropped.
 */

const Uuid = z.string().uuid();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const RecordIdParams = z.object({ id: Uuid });

/** `?authority=` of the filing-authority view (AF33): the NRA or the NSSI, NRA by default. */
export const FilingAuthorityQuery = z.object({ authority: z.enum(['nra', 'nssi']).default('nra') });

/** The kinds of a firm file (document-service `FileKind`): the folders under a year. */
const FileKinds = [
  'sales_invoices',
  'purchase_invoices',
  'bank_statements',
  'payroll',
  'contracts',
  'nra_letters',
  'filings',
  'other',
] as const;

/** AF12: the answer of a person to the sort queue; `learn` teaches the firm a keyword for the kind. */
export const SortBody = z
  .object({
    kind: z.enum(FileKinds),
    /** TX21: also what the document is, a key of the registry of document types. */
    docType: z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,63}$/)
      .optional(),
    learn: z
      .object({ text: z.string().min(3).max(60), weight: z.number().gt(0).max(5).optional() })
      .strict()
      .optional(),
  })
  .strict();

/** TX21: asks by name for what is in a paper with special data; any other value is 400. */
export const ShowQuery = z.object({ show: z.enum(['special']).optional() });

/** AF12: the sort queue, newest first; other query parameters are dropped. */
export const SortQueueQuery = z.object({
  client: Uuid.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
});

export const ListQuery = z.object({
  q: z.string().max(200).optional(),
  sort: z
    .string()
    .regex(/^-?[A-Za-z][A-Za-z0-9_]{0,38}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  status: z
    .string()
    .regex(/^[a-z0-9_-]+(,[a-z0-9_-]+)*$/)
    .max(200)
    .optional(),
  assignee: z.union([z.literal('me'), Uuid]).optional(),
  client: Uuid.optional(),
  entity: Uuid.optional(),
  /** Powers of attorney and KEP certificates that run out within this many days (or already did). */
  expiringWithin: z.coerce.number().int().min(0).max(3650).optional(),
  /** The holder of a KEP certificate (a member's account id or a contact). */
  holder: Uuid.optional(),
  /** Files: the tax year of the folder, the folder kind, and the bin instead of the folders. */
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  kind: z
    .string()
    .regex(/^[a-z][a-z_]{0,39}$/)
    .optional(),
  deleted: z.enum(['true', 'false']).optional(),
  /** Triage items past the firm's first-reply time (AF37). */
  overdue: z.enum(['true']).optional(),
  /** Threads (AF13): who owes the next answer, and only those the member has not read. */
  waiting: z.enum(['us', 'client']).optional(),
  unread: z.enum(['true']).optional(),
  /** Messages: those of one conversation thread. */
  thread: Uuid.optional(),
  /** Time entries, timesheets and invoices: the ISO week, the member and the invoice period. */
  week: z
    .string()
    .regex(/^\d{4}-W\d{2}$/)
    .optional(),
  member: Uuid.optional(),
  period: z
    .string()
    .regex(/^\d{4}(-\d{2})?$/)
    .optional(),
  /** Files (AF11): the document status, where the file came from and only those new since the member's last visit. */
  docStatus: z.enum(['new', 'processed', 'archived']).optional(),
  source: z.enum(['upload', 'portal', 'email', 'scan', 'nra', 'bank']).optional(),
  new: z.enum(['true']).optional(),
  /** Jobs, tasks and triage items (AF05): what the system gave to the cover of this away member (account id). */
  coveredFor: Uuid.optional(),
});

/** `POST /files/{id}/versions`: what the next version is (AF11). */
export const FileVersionBody = z
  .object({
    name: z.string().min(1).max(200).optional(),
    contentType: z.string().min(1).max(100),
    size: z.number().int().min(1),
  })
  .strict();

/** `POST /files/visits`: the client (and entity) whose documents the member has seen (AF11). */
export const FileVisitBody = z.object({ clientId: Uuid, entityId: Uuid.optional() }).strict();

export const FileVersionParams = z.object({
  id: Uuid,
  number: z.coerce.number().int().min(1).max(100000),
});

export const HistoryQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** A record's own fields (create) or a JSON Merge Patch of them (edit): an object; the service checks the fields. */
export const RecordBody = z.record(z.unknown());

export const TransitionBody = z
  .object({ to: z.string().min(1).max(60), input: z.record(z.unknown()).optional() })
  .strict();

/** `POST /proposals/{id}/send`: the cover text (to the e-signature provider only) and how the signer is reached. */
export const SendProposalBody = z
  .object({
    message: z.string().max(1000).optional(),
    channel: z.enum(['portal', 'email']).optional(),
  })
  .strict();

export const BulkBody = z
  .object({
    ids: z.array(Uuid).min(1).max(200),
    action: z.string().min(1).max(60),
    input: z.record(z.unknown()).optional(),
  })
  .strict();

/** `If-Match: "<version>"` (also `7` or `W/"7"`, as the services accept). */
export const IfMatch = z.string().regex(/^(W\/)?"?\d{1,10}"?$/);

/** A client-made UUID (the services key their idempotency records on it). */
export const IdempotencyKey = Uuid;

/** The triage inbox of one client group (`?client=`); nothing else is passed on. */
export const TriageQuery = z.object({ client: Uuid.optional() });

export const PlannerQuery = z.object({
  week: z
    .string()
    .regex(/^\d{4}-W\d{2}$/)
    .optional(),
});

export const SearchQuery = z.object({ q: z.string().trim().min(2).max(200) });

export const ReportParams = z.object({ name: z.string().regex(/^[a-z0-9-]{1,60}$/) });

export const ReportQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
  client: Uuid.optional(),
  member: Uuid.optional(),
});

/** The report's filters plus the CSV layout (AF36): the delimiter is a semicolon or a comma, decimals a point or a comma. */
export const ReportExportQuery = ReportQuery.extend({
  delimiter: z.enum(['semicolon', 'comma']).optional(),
  decimal: z.enum(['point', 'comma']).optional(),
});

const ChecklistItem = z.object({ text: z.string().min(1).max(200), done: z.boolean() }).strip();

/** A job's checklist as saved: the steps (at most 50); who ticked a step and when is the service's to set. */
export const ChecklistBody = z.object({ items: z.array(ChecklistItem).max(50) }).strict();

/** `service:type:id` of the record a comment thread belongs to. */
export const RecordRef = z.string().regex(/^[a-z]+:[a-z-]+:[0-9a-f-]{36}$/);

export const CommentsQuery = z.object({
  record: RecordRef,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** The commands of a triage item and what each takes (conversation-service decides the rest). */
export const TRIAGE_COMMANDS = [
  'assign',
  'wait',
  'snooze',
  'done',
  'file',
  'priority',
  'to-task',
] as const;
export const TriageCommandParams = z.object({
  id: Uuid,
  command: z.enum(TRIAGE_COMMANDS),
});
export const TriageCommandBody = z.record(z.unknown());

/** The commands of a conversation thread (AF13): the caller's own read marker. */
export const ThreadCommandParams = z.object({
  id: Uuid,
  command: z.enum(['read', 'unread']),
});

/** `PUT /inbox/settings`: the hours a first reply may take, null for none. */
export const InboxSettingsBody = z
  .object({ firstReplyHours: z.number().int().min(1).max(720).nullable() })
  .strict();

export const CommentBody = z
  .object({
    record: RecordRef,
    body: z.string().min(1).max(5000),
    mentions: z.array(Uuid).max(20).optional(),
  })
  .strict();

const Money = z.string().regex(/^-?\d+(\.\d{1,2})?$/);

/** `{memberId}/{week}` of a weekly timesheet and the member's step on it. */
export const TimesheetParams = z.object({
  memberId: Uuid,
  week: z.string().regex(/^\d{4}-W\d{2}$/),
});
export const TimesheetActionParams = TimesheetParams.extend({
  action: z.enum(['submit', 'approve', 'sendback']),
});

/** The risk questions of an AML file; the rating follows from them in compliance-service. */
export const AmlAnswersBody = z
  .object({
    country: z.string().regex(/^[A-Z]{2}$/),
    cash: z.enum(['yes', 'no']),
    pep: z.enum(['yes', 'no']),
    owners: z.enum(['simple', 'complex']),
  })
  .strict();

export const AmlCheckParams = z.object({
  id: Uuid,
  key: z.enum(['id', 'reg', 'ubo', 'funds', 'pep', 'rating']),
});

export const AmlCheckBody = z
  .object({
    done: z.boolean(),
    evidenceDate: IsoDate.optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export const AmlOwnerBody = z
  .object({
    name: z.string().min(1).max(200),
    identifier: z.string().max(40).optional(),
    birthDate: IsoDate.optional(),
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    sharePercent: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/),
    control: z.enum(['shares', 'voting', 'other']).optional(),
  })
  .strict();

/** A firm file attached to an AML file as evidence (compliance.yaml `AmlDocumentRef`); V23 marks it confidential. */
export const AmlDocumentBody = z
  .object({
    documentId: Uuid,
    kind: z.enum([
      'id_card',
      'register_extract',
      'ownership_declaration',
      'funds_evidence',
      'other',
    ]),
    /** AF33: the day an identity document expires (`id_card` only; compliance-service refuses it on other kinds). */
    expiresOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export const AmlDocumentParams = z.object({ id: Uuid, documentId: Uuid });

/** A partner keeps an AML file longer: a later end or a later start (compliance-service checks which date it needs). */
export const AmlRetentionBody = z
  .object({
    reason: z.enum(['longer_term', 'calendar_year']),
    keepUntil: IsoDate.optional(),
    countFrom: IsoDate.optional(),
  })
  .strict();

/** A partner's hold on an AML file: a neutral code, no free text. */
export const AmlHoldBody = z.object({ reason: z.enum(['firm_decision', 'legal_claim']) }).strict();

/** V23: why a firm file is confidential; `aml_evidence` is set by attaching it to an AML file. */
export const ConfidentialBody = z
  .object({ reason: z.enum(['firm', 'aml_evidence']).optional() })
  .strict();

/** A payment received outside the portal; `reference` is a bank reference, never card data. */
export const PaymentBody = z
  .object({
    amount: Money,
    paidOn: IsoDate,
    method: z.enum(['bank_transfer', 'cash', 'card', 'other']),
    reference: z.string().max(100).optional(),
  })
  .strict();

/** A party on a firm's invoice or note (V50); the service checks the formats and answers field codes. */
const InvoiceParty = z
  .object({
    name: z.string().max(200),
    address: z.string().max(300),
    identificationNumber: z.string().max(30),
    vatNumber: z.string().max(15),
    individual: z.boolean(),
  })
  .partial()
  .strict();

const DecimalAmount = z.string().regex(/^-?\d+(\.\d{1,2})?$/);
const IsoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const NoteReason = z.string().min(1).max(500);

/** `POST /invoices/{id}/credit-notes` (V50): an amount, named lines, or neither (all that is left). */
export const CreditNoteBody = z
  .object({
    reason: NoteReason,
    amount: z
      .object({ amount: DecimalAmount, currency: z.string().regex(/^[A-Z]{3}$/) })
      .strict()
      .optional(),
    lines: z
      .array(z.object({ lineId: Uuid, net: DecimalAmount.optional() }).strict())
      .min(1)
      .max(100)
      .optional(),
    taxEventDate: IsoDay.optional(),
    recipient: InvoiceParty.optional(),
  })
  .strict();

/** `POST /invoices/{id}/debit-notes` (V50): hand-written lines for an increase, and why. */
export const DebitNoteBody = z
  .object({
    reason: NoteReason,
    lines: z
      .array(
        z
          .object({
            description: z.string().min(1).max(200),
            quantity: z.string().regex(/^\d{1,6}(\.\d{1,3})?$/),
            unitPrice: DecimalAmount,
            vatRate: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/),
            noVatReason: z.string().max(200).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    dueDate: IsoDay.optional(),
    taxEventDate: IsoDay.optional(),
    recipient: InvoiceParty.optional(),
  })
  .strict();

/** The firm's billing settings (AF40, V50): fields left out keep their value; `seriesStarted` is the service's. */
export const BillingSettingsBody = z
  .object({
    paymentTermDays: z.number().int().min(0).max(120),
    pauseOnOverdue: z.boolean(),
    overdueDays: z.number().int().min(0).max(365),
    firstInvoiceNumber: z.number().int().min(1).max(9_999_999_999),
    debitNoticeDays: z.number().int().min(1).max(30),
    /** V50: replaces all the firm's details for invoices. */
    issuer: InvoiceParty,
    vatRegistered: z.boolean(),
    noVatReason: z.string().max(200),
  })
  .partial()
  .strict();

/** The client group that holds the firm's own bank statements (AF41d); null stops matching new statements. */
export const StatementMatchingSettingsBody = z.object({ ownClientId: Uuid.nullable() }).strict();

/** `?document=` (required) and `?status=` of the matches of one statement (AF41d). */
export const StatementMatchesQuery = z
  .object({
    document: Uuid,
    status: z.enum(['proposed', 'ambiguous', 'confirmed', 'rejected']).optional(),
  })
  .strict();

/** `?status=` of the firm's imported statements (AF41d). */
export const StatementImportsQuery = z
  .object({ status: z.enum(['pending', 'proposed']).optional() })
  .strict();

/** Confirming a match: an ambiguous one names one of its candidates (billing-service checks which). */
export const StatementMatchConfirmBody = z.object({ invoiceId: Uuid.optional() }).strict();

const QuietHours = z
  .object({
    enabled: z.boolean(),
    start: z
      .string()
      .regex(/^[0-2]\d:[0-5]\d$/)
      .optional(),
    end: z
      .string()
      .regex(/^[0-2]\d:[0-5]\d$/)
      .optional(),
  })
  .strict();

/** One switch of the grid: `enabled`, or `reset: true` (back to the firm's or the catalogue's default); never both missing. */
const SettingChange = z
  .object({
    eventKey: z.string().min(1).max(80),
    channel: z.string().min(1).max(20),
    enabled: z.boolean().optional(),
    reset: z.boolean().optional(),
  })
  .strict()
  .refine((s) => s.enabled !== undefined || s.reset === true);

const DigestChange = z
  .object({ enabled: z.boolean(), hour: z.number().int().min(0).max(23).optional() })
  .strict()
  .refine((d) => !d.enabled || d.hour !== undefined);

/** The member's own notification settings: language, quiet hours, daily digest and the event x channel switches. */
export const PreferencesBody = z
  .object({
    locale: z.enum(['bg', 'en']).optional(),
    quietHours: QuietHours.optional(),
    digest: DigestChange.optional(),
    settings: z.array(SettingChange).max(200).optional(),
  })
  .strict();

/** The firm's defaults for the grid (AF20): the same switches, `reset` drops the firm's default. */
export const FirmDefaultsBody = z
  .object({ settings: z.array(SettingChange).max(200).optional() })
  .strict();

export const UrgentOnlyBody = z.object({ enabled: z.boolean() }).strict();

/** Mute a client group or a conversation by id (AF20); no name or text is ever sent. */
export const MuteBody = z
  .object({
    kind: z.enum(['client', 'thread']),
    sourceId: z.string().uuid(),
    until: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export const MuteParams = z.object({
  kind: z.enum(['client', 'thread']),
  sourceId: z.string().uuid(),
});

export const DeviceBody = z
  .object({ token: z.string().min(1).max(300), platform: z.enum(['ios', 'android', 'web']) })
  .strict();

export const InboxQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).optional() });

/** The firm access log (partners): paged like the person's own log. */
export const AccessLogQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  /** AF28: only the records about this client group ("who opened which client"). */
  clientId: z.string().uuid().optional(),
  /** AF04: the log's own filters, answered by audit-service over the whole log. */
  actorId: z.string().min(1).max(100).optional(),
  permission: z.string().min(1).max(100).optional(),
  result: z.enum(['allow', 'deny']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

export const PenaltyQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  /** The jurisdiction of the rule pack (CY05); BG until the registry's default jurisdiction (CY17). */
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .transform((c) => c.toUpperCase())
    .default('BG'),
});

/** AF41: `?delimiter=` of a bookkeeping CSV (document-service default: comma). */
const CsvDelimiter = z.enum(['comma', 'semicolon']);
export const StatementExportQuery = z.object({ delimiter: CsvDelimiter.optional() });

/** AF41: the documents index of one client, narrowed by entity or folder year. */
export const FilesIndexQuery = z.object({
  client: Uuid,
  entity: Uuid.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  delimiter: CsvDelimiter.optional(),
});

const Amount = z.string().regex(/^\d{1,15}(\.\d{1,2})?$/);

/** AF41: the facts of a SAF-T readiness check; the service decides the rest (nothing is stored). */
export const SaftReadinessBody = z
  .object({
    clientId: Uuid,
    entityId: Uuid.optional(),
    sizeClass: z.enum(['micro', 'small', 'medium', 'large']),
    vatRegistered: z.boolean().optional(),
    netSalesRevenue: Amount.optional(),
    taxesAndContributions: Amount.optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    asOf: IsoDate.optional(),
  })
  .strict();

const AccountCode = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9./-]{0,31}$/);

/** AF41: the client group and optional entity a mapping or a journal import belongs to. */
export const JournalScopeQuery = z.object({ client: Uuid, entity: Uuid.optional() });

/** AF41: one page of the imports of a client (keyset cursor, at most 100). */
export const JournalListQuery = JournalScopeQuery.extend({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** AF41: one page of an import's lines (at most 500). */
export const JournalLinesQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export const JournalImportParams = z.object({ importId: Uuid });

/** AF41: the rows of an account mapping; document-service checks the codes and duplicates (400 with its codes). */
export const AccountMappingBody = z
  .object({
    rows: z
      .array(
        z
          .object({
            sourceAccount: AccountCode,
            targetAccount: AccountCode,
            label: z.string().max(100).nullable().optional(),
          })
          .strict(),
      )
      .max(2000),
  })
  .strict();
