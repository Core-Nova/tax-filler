/**
 * GENERATED from contracts/openapi/billing.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/invoices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List invoices, credit notes and debit notes
         * @description Invoices of the firm that the caller may see, newest first by default. `counts` holds invoices per status for the filter chips. `q` matches the start of an invoice number. `sort`: `createdAt`, `updatedAt`, `status`, `number`, `issueDate`, `dueDate`, `period`.
         */
        get: operations["listInvoices"];
        put?: never;
        /**
         * Make a draft invoice for a client group
         * @description Creates a `draft` with its lines. A line names an engagement (`engagementId`: without `unitPrice` the fee and service are read from practice-service with the caller's token; an engagement the caller may not read is 400 `not_found` on the line, practice-service unreachable is 503 `practice_unavailable`), an extra work record of the same client group that is `open` and on no other draft or issued invoice (`extraWorkId`: description and amount come from it unless the line gives them), or is written by hand (`description`, `unitPrice`). `jobId` names the filed job the line bills. A line in another currency than the period's is 400 `wrong_currency`; a VAT rate the service does not offer is 400 `unknown_rate`. A client group the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one invoice or credit note */
        get: operations["getInvoice"];
        put?: never;
        post?: never;
        /**
         * Delete a draft invoice
         * @description Only a `draft` (it has no number yet, so no gap is left); anything else is 409 `delete_not_allowed` with `reason` `not_draft`. Its extra work stays `open`.
         */
        delete: operations["deleteInvoice"];
        options?: never;
        head?: never;
        /**
         * Edit a draft invoice
         * @description Merge patch of the draft: `entityId`, `period`, `lines` (the whole list), `dueDate`, `taxEventDate` and `note` change here; the client group never does (400 `immutable`) and the service's own fields are ignored. Lines are checked as on create. An issued or credited invoice is 409 `record_locked` (`invoice_issued`): credit it instead.
         */
        patch: operations["updateInvoice"];
        trace?: never;
    };
    "/v1/invoices/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Issue or credit an invoice
         * @description `to` is one of the invoice's `actions`: `issued` (`issue`: needs at least one line, else 422 `no_lines`; `input.taxEventDate` (`YYYY-MM-DD`) and `input.recipient` (`InvoiceParty`) state what the draft does not; refusals: 422 `issuer_details_missing` or `recipient_details_missing` (`missing` names the fields), 422 `tax_event_date_required` (the billed period is over and no date is stated), 400 `in_future` or `too_early` (more than 12 months before the billed period) on `taxEventDate`, 422 `no_vat_reason_required` or `vat_not_registered` (`lines`: positions from 0); more than 5 days after the tax event the invoice is issued with `issued_late` in `warnings`; numbers, dates and locks the invoice; its extra work becomes `billed`; publishes `billing.firm_invoice.issued.v1`) or `credited` (`credit`, needs `invoice.credit` and `input.reason`; also from `paid`; `input.recipient` when the invoice carries none: makes the credit note of all that is not credited yet, numbered in the same series and issued at once, sets `creditedBy`, puts the invoice's extra work back to `open` and publishes `billing.firm_invoice.credited.v1`). A credit note itself is never credited (409 `transition_not_allowed`). A member without `invoice.credit` gets 403 `permission_missing` on `credit`.
         */
        post: operations["transitionInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/credit-notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Issue a credit note, in full or in part
         * @description A credit note to an issued, part paid, overdue or paid invoice or debit note (anything else is 409 `transition_not_allowed`), numbered in the firm's series and issued at once; several per invoice. How much: `amount` with VAT (spread over the lines in their order; 400 `lines_required` when they have several VAT rates), or `lines` (each the net to credit, all that is left of the line when left out), or neither for all that is not credited yet; both are 400 `one_of`. Amounts are in the invoice's currency (400 `wrong_currency`); more than what is left is 422 `credit_too_high` (`creditable`, with VAT), also for requests sent at once. When nothing is left the invoice becomes `credited` as with the transition; else it keeps its status, or becomes `paid` when its payments cover the rest. What was paid above the rest can be refunded (`refunds`). Extra work of a line credited to its end by `lines` is `open` again. The note states `reason` and the invoice's number and date. 422 `issuer_details_missing`, `recipient_details_missing` as when issuing (state `recipient` for an invoice that carries none). Answers the note; a retry with the same `Idempotency-Key` answers the first one.
         */
        post: operations["creditInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/debit-notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Issue a debit note for an increase
         * @description A debit note to an issued, part paid, overdue or paid invoice (409 `transition_not_allowed` for anything else, a note included), numbered in the firm's series and issued at once. Its lines are written by hand (`engagementId`, `extraWorkId` and `jobId` are 400 `not_allowed`), in the invoice's currency, above zero together (400 `not_positive`), with the VAT rules of an invoice's lines. The note is owed on its own: it has its due date, payments, reminders and overdue state, and can be credited; the invoice only names it (`debitNoteIds`). Answers the note; a retry with the same `Idempotency-Key` answers the first one.
         */
        post: operations["debitInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one invoice */
        get: operations["listInvoiceHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record a payment received outside the portal
         * @description Records a bank transfer, cash or other payment of an issued, part paid or overdue invoice (anything else is 409 `transition_not_allowed`). `amount` is above zero, in the invoice's currency (400 `wrong_currency`) and at most what is still open after its credit notes (422 `overpayment`); `paidOn` is not in the future. `paid` grows by the amount; the invoice becomes `paid` when the payments reach its total (publishes `billing.firm_invoice.paid.v1`), else `partial` (an overdue invoice stays `overdue`). The history line names the payer's member and the field `paid`, never the amount. A retry with the same `Idempotency-Key` records nothing new and answers the invoice as it is now.
         */
        post: operations["recordInvoicePayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/remind": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send the client a payment reminder
         * @description Asks notification-service (`notify.requested`, event key `billing.invoice.reminder`, refs `invoiceId` and `clientId`) to remind the client group's portal contacts of an issued, part paid or overdue invoice (anything else is 409 `transition_not_allowed`); a history line `system` with the note `reminder` names who asked. A client group without portal contacts gets nothing; the answer is 202 either way.
         *
         *     One invoice is reminded of at most once in the minimum interval (24 hours by default) and at most 5 times in any rolling 30 days (`taxfiller.billing.reminders`; a reminder sent by the system would count the same). A refused reminder is 429 `reminder_rate_limited` and sends and records nothing; `nextAllowedAt` says when a reminder is allowed again. Two requests at once send one reminder.
         */
        post: operations["remindInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoices/{id}/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The refunds of an invoice's provider payments (AX10)
         * @description Every refund asked for on the invoice, newest first, with where it stands (`pending`, `succeeded`, `failed` with the provider's `failureCode`, or `provider_unavailable`). Amounts in the invoice's currency; the provider's reference only, never card data. Another firm's invoice, a restricted client's the caller is not assigned to, or an unknown one: 404.
         */
        get: operations["listInvoiceRefunds"];
        put?: never;
        /**
         * Pay (part of) a provider payment back through the payment provider (AX10)
         * @description A partner pays back money the invoice no longer needs, through the payment provider that took it, by the means the payer used: every payment of a credited invoice (for example one that arrived after the credit), else what the invoice's payments add up to above its total less its credit notes (a checkout paid after the invoice was paid, or a credit note in part to a paid invoice). Per payment at most what it was less its earlier refunds (pending and succeeded ones count, failed ones do not); above either limit is 422 `refund_too_high` with `refundable`, the most that may go back. Only a payment the provider took (`source` `provider`); a payment recorded by hand is 422 `not_provider_payment` (pay it back by hand). `amount` is above zero, in the invoice's currency (400 `wrong_currency`); a payment of another invoice is 400 `not_found` on `paymentId`. The invoice's `paid` and status never change.
         *
         *     The refund is recorded `pending`, the provider is asked with the `Idempotency-Key`, and the outcome is written (`succeeded`, or `failed` with the provider's code) with a `system` history line on the invoice (`refund`, or `refund_failed:<code>`). The provider unreachable fails it with `provider_unavailable` and answers 503. The same key again answers the first refund; another payment or amount under it is 409 `idempotency_key_reused`.
         */
        post: operations["refundInvoicePayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List payments
         * @description Payments of the firm the caller may see, newest first: recorded by hand or reported by the payment provider. Payments of a restricted client the caller is not assigned to are left out.
         */
        get: operations["listPayments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/invoice-totals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Totals of named invoices
         * @description The total after its credit notes and the currency of each named issued, part paid, paid, overdue or credited invoice, credit note or debit note, and what was paid (`paid`) and credited (`credited`) on it so far (same currency, zero until there is a payment or a credit note), for insights-service's revenue and aging reports (it sends the caller's token, so this permission and the client restriction apply). An invoice that does not exist, is a draft or belongs to a restricted client the caller is not assigned to is left out. Totals keep their own currency, never converted or added. At most 200 ids (400 `too_many` on `ids`).
         */
        get: operations["listInvoiceTotals"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/record-kinds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The lifecycles of the record types this service owns (AF52)
         * @description Every record type of this service (invoice, extra work) with its statuses (the one a record starts in first; `terminal` when no move leaves it) and its moves as the service enforces them: the state machine of `/transitions`, with `automatic` naming what makes a move only the system makes (a payment taken, the overdue sweep, an invoice issued or credited). Read from the code, the same for every firm; any member of the active firm may read it. The BFF's Workflows page reads it instead of keeping its own list.
         */
        get: operations["listRecordKinds"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/invoices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Invoices of the contact's client group
         * @description For a portal contact (`ws_roles: [contact]`): the issued, part paid, overdue, paid and credited invoices and the credit notes of the client groups they have portal access to (decided per client group with `portal.read`), and of those groups' entities their access names (all when it names none); drafts never. Newest first; `actions` are empty and `links` point at `/v1/portal/invoices/{id}`. A firm member is 403 `permission_missing`.
         */
        get: operations["portalListInvoices"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/invoices/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One invoice as the portal contact sees it
         * @description As in the list; a draft, an invoice of another client group or of an entity the access does not name is 404.
         */
        get: operations["portalGetInvoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/invoices/{id}/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start paying an invoice online
         * @description Needs the access right `pay`. Opens a checkout with the payment provider (`PaymentProvider`; the fake provider in development) for what is still open on an issued, part paid or overdue invoice and returns its page; an open checkout of the same invoice and amount from the last 30 minutes is returned again. Card data never reaches the service. The invoice turns paid through the provider's webhook. A paid or credited invoice or a credit note is 409 `transition_not_allowed`; a draft, or an invoice the contact may not see, is 404; the provider unreachable is 503 `provider_unavailable`. A member without the contact relationship is 403.
         */
        post: operations["portalCheckoutInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/invoices/{id}/charges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pay an invoice with a saved card (AF40)
         * @description Flag `billing.saved_methods` (off: 404). Needs the access right `pay` on the invoice's client group. An off-session charge through the payment provider for what is still open on an issued, part paid or overdue invoice, with the client group's active saved card (another group's, a removed one or a direct-debit mandate: 422 `method_not_usable`). The `Idempotency-Key` (required) is the provider's idempotency key too: a repeat answers the same attempt; the same key for another invoice or method is 422 `idempotency_key_reused`. One open attempt per invoice (409 `payment_in_progress`; an attempt waiting for the customer's step is open). The answer is the attempt after the provider's first answer (OP14): `pending` (the invoice changes only when the provider's signed notice `charge.succeeded` or `charge.failed` arrives at the webhook), `failed` at once when the provider declines (`failureReason`, the invoice unchanged, a history line `payment_failed:<reason>` and the portal contacts notified, as for a failed notice), or `requires_action` with `actionUrl`, the provider's page where the customer finishes the payment (3-D Secure); its outcome then comes through the webhook (`authentication_failed` when the step is not finished). A repeat with the same key answers the attempt as it now stands. A paid or credited invoice is 409 `transition_not_allowed`; the provider unreachable fails the attempt with `provider_unavailable` and answers 503 `provider_unavailable`. Card data never reaches the service.
         */
        post: operations["portalChargeInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/invoices/{id}/attempts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Payments of an invoice with saved methods and how they went (AF40)
         * @description Charges and direct-debit collections of the invoice, newest first (at most 20): `scheduled` (a collection pre-notified for `collectOn`), `pending`, `requires_action` (OP14: the customer's step at the provider, with `actionUrl`), `succeeded`, `failed` (with `failureReason`; the invoice stays unpaid) or `cancelled` (the mandate was removed, or the invoice was paid or credited meanwhile). Visible as the invoice is.
         */
        get: operations["portalListPaymentAttempts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/payment-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The saved payment methods of the contact's client groups (AF40)
         * @description Flags `billing.saved_methods` (cards) and `billing.direct_debit` (mandates); both off: 404. The active methods of the client groups the contact has portal access to (decided per group with `portal.read`), newest first, one of each kind per group, and `offered`, the kinds the firm offers. Display hints only (brand, last four digits, expiry, the mandate reference): never a card number, an IBAN or the provider's token. A firm member is 403 `permission_missing`.
         */
        get: operations["portalListPaymentMethods"];
        put?: never;
        /**
         * Start saving a card or a direct-debit mandate on the provider's page (AF40)
         * @description The kind's flag off: 404. Needs the access right `pay` on the client group (no access to the group: 404; a member: 403). Opens the payment provider's hosted page (PCI SAQ-A: card numbers and IBANs are typed there, never here) and answers the `pending` method with that page. The method turns `active` when the provider's signed notice `setup.succeeded` arrives (a mandate needs its reference) and replaces the group's older method of that kind (its scheduled collections are cancelled); `setup.failed` removes it. The provider unreachable is 503 `provider_unavailable`.
         */
        post: operations["portalSavePaymentMethod"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portal/payment-methods/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove a saved method (AF40)
         * @description Needs the access right `pay` on the method's client group. The provider's token is forgotten (and the provider told), the method's scheduled collections are cancelled (`method_removed`). A removed or unknown method, or one of a group the contact has no access to, is 404.
         */
        delete: operations["portalRemovePaymentMethod"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/webhooks/payments/{provider}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A payment provider reports a payment, a saved method or a charge's outcome
         * @description Reached through the gateway route `/webhooks/payments/*`; no token. In this order, before anything of the body is read: its size (413 above 64 KiB), the provider (404 when the service has no such provider), the signature (hex HMAC-SHA256 under the provider's secret from the service's configuration over `X-Timestamp`, a dot and the raw body) and the time (more than five minutes off): both 401 `invalid_signature`; an empty secret refuses everything. Then the body is read by the provider's adapter (400 `validation_failed`; the fake provider's shapes are `{eventId, type, checkoutId, amount: Money, paidAt}` for a checkout, `{eventId, type, setupId, method: {token, last4, brand?, expMonth?, expYear?, mandateReference?}}` for a saved method's setup and `{eventId, type, chargeId, at, failureCode?}` for a charge or collection, AF40; the `sandbox` provider, OP14, uses the same shapes and posts its own notices signed with the same secret), the checkout, method or attempt it names is found with no firm bound (404 when unknown, or when its firm's `firm.billing` is off; a setup also when its kind's flag is off) and, in that firm's transaction, a provider event id seen before changes nothing. `payment.succeeded` records a payment (`source` `provider`, `method` `card`) and moves the invoice as a recorded payment does; an invoice that is no longer payable keeps its status and the payment is kept for the firm to refund. `setup.succeeded` makes a pending method active (400 when a mandate has no reference), `setup.failed` removes it. `charge.succeeded` records the payment of a pending or `requires_action` attempt (`method` `card`, or `direct_debit` for a collection); `charge.failed` fails it with the reason (`card_declined`, `insufficient_funds`, `expired_method`, `mandate_revoked`, `authentication_failed`, else `other`), leaves the invoice unpaid, writes a `system` history line `payment_failed:<reason>` and notifies the portal contacts (`billing.invoice.payment_failed`); a revoked mandate is removed. Other event types are taken and ignored. 204 for a repeat too.
         */
        post: operations["paymentProviderWebhook"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sandbox/checkout/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The sandbox provider's test checkout page (development only, V31)
         * @description Served only with the sandbox provider and `taxfiller.billing.payments.sandbox-pages=true` (development and browser tests; never in production, and the gateway never routes it): what a provider's hosted checkout page is, for the sandbox's checkouts (`sandbox-checkout-url` points here). Shows the amount and reference of checkout `id` and offers a test "Pay" and "Cancel" (`data-testid` `sandbox-pay`, `sandbox-cancel`, `sandbox-amount`). No card data is asked for. A checkout the sandbox does not know (or forgot after a restart) is 404.
         */
        get: operations["sandboxCheckoutPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sandbox/checkout/{id}/pay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Pay a sandbox checkout (development only, V31)
         * @description The test "Pay" of the sandbox's checkout page: the sandbox's signed `payment.succeeded` notice is delivered to the payment webhook at once (so the purchase or invoice is paid by the time the payer is back), then 303 to the checkout's return address with `payment=paid` (204 when it names none). Same conditions as `sandboxCheckoutPage`.
         */
        post: operations["sandboxCheckoutPay"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/sandbox/checkout/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Leave a sandbox checkout without paying (development only, V31)
         * @description The test "Cancel" of the sandbox's checkout page: nothing is recorded; 303 to the checkout's return address with `payment=cancelled` (204 when it names none). Same conditions as `sandboxCheckoutPage`.
         */
        post: operations["sandboxCheckoutCancel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's billing settings
         * @description The firm's settings, or the defaults while it has saved none (`paymentTermDays` from the service's configuration, 14; `pauseOnOverdue` false; `overdueDays` 0; `firstInvoiceNumber` 1; `debitNoticeDays` 14). `seriesStarted` says whether a number was given already.
         */
        get: operations["getBillingSettings"];
        /**
         * Change the firm's billing settings
         * @description Fields left out keep their value; `seriesStarted` is ignored. `firstInvoiceNumber` changes only until the firm's first number was given (422 `series_started`) `[verify]`. `issuer` replaces all the firm's details; an empty `noVatReason` clears it. Issued documents keep the details they were issued with. A new `paymentTermDays` applies to invoices issued afterwards; `pauseOnOverdue` to invoices that become overdue afterwards.
         */
        put: operations["setBillingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/slots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The workspace's client slots for a season
         * @description AC08, flag `accountant.slots` (off: 404). `used` is the number of clients (taxpayers) with a case in the season that
         *     was not freed, `limit` the slots bought (`slot_entitlement`; 0 without a row), read from the tables. A client takes
         *     a slot with their first case of the season in the workspace, whatever the country (the season is the tax year);
         *     a case deleted before it was prepared gives it back unless another case of the client holds it. `held` is present
         *     only when `taxpayerId` is given. The caller is a person in person in their own workspace (`ws` without `ws_roles`,
         *     accountant tier; membership confirmed by identity-service) or staff; anyone else gets 404 `workspace_not_found`
         *     (or 403 `tier_required` on a personal account).
         */
        get: operations["getWorkspaceSlots"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/slots/{season}/facts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The cached slot counter for the decision `slotAvailable`
         * @description The facts another service passes to the decision function as `slots` (`used`, `limit`, `held`; contracts/permissions
         *     README, "Workspaces and custody") before it creates a case. Served from a counter cached per workspace and season
         *     for a short time (`taxfiller.billing.slots.counter-ttl-seconds`, 30) and dropped when a case event or a staff change
         *     alters it, so it may lag by that time on another replica; `GET .../slots` reads the tables. `held` is present only
         *     when `taxpayerId` is given (a client who holds a slot takes no new one). The caller passes the token it received
         *     (a service holds no `slots.read` of its own). Access: as `GET /v1/workspaces/{id}/slots`, and also the custodian
         *     token of a managed taxpayer (AC05/AC06, forwarded by filing-service when the custodian opens a case) for its own
         *     `taxpayerId` and its own `ws`: another workspace in the token is 403 `workspace_mismatch`, no `taxpayerId` or
         *     another taxpayer 404 `workspace_not_found`. Decided in the service; every decision leaves an `audit.decision.v1`
         *     record, and a custodian's lost record refuses with 503.
         */
        get: operations["getWorkspaceSlotFacts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/workspaces/{id}/slots/{season}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set how many client slots a workspace has for a season (staff)
         * @description Replaces the number bought (0 allowed; 2000 to 2100 for the season, `count` at most 100000). Staff only
         *     (`ADMIN`, second factor, the admin client); every decision leaves an `audit.decision.v1` record and the row keeps
         *     who changed it last. Lowering below `used` is allowed: no client loses a slot, no new one is taken until room is made.
         */
        put: operations["setWorkspaceSlotEntitlement"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The paid plans on offer now (V31)
         * @description The plans of the configured catalogue (`taxfiller.billing.plans.catalogue`, checked at start-up) whose currency is
         *     the currency of this year (Europe/Sofia calendar, `currency-since`), by key: the price (decimal), the term the
         *     price covers and the version of the plan's terms the checkout shows; since V42 also what the plan is (`type`), its
         *     name, content, VAT statement and end in both languages, and who sells it (`trader`): what must stand by the order
         *     button (ЗЗП чл. 47, ал. 1, чл. 49, ал. 2 `[verify]`). The service does not start with a plan that lacks any of
         *     them. The price is the final one with VAT. Empty while no plan is configured (no plan is
         *     priced until the owner sets one). What the checkout screen shows before `POST /v1/plan-purchases`, which takes
         *     the price from this catalogue, never from the caller. Flag `billing.withdrawal` (off: 404).
         */
        get: operations["listPlans"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plans/{key}/terms/{version}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The plan's own terms at the named version (V42)
         * @description Plain text, in one language, of a plan on offer at the version it is sold under now (`PlanOffer.termsVersion`); any
         *     other plan or version is 404. A buyer has the terms they accepted in the stored confirmation of the purchase
         *     (`getPlanConfirmation`), whatever is sold later. Flag `billing.withdrawal` (off: 404).
         */
        get: operations["getPlanTerms"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/users/me/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's paid plan purchases, for "export my data" (M14, V49)
         * @description Every purchase of the account, newest first (not only the newest 100), each as in `GET /v1/plan-purchases` with its
         *     early start, payment, withdrawal or ending and refund. The caller's token `sub` is the only filter; never who among
         *     staff settled a refund. Behind no flag, neither `billing.withdrawal` nor `firm.billing`: stored purchases belong in
         *     the export also while the plan screens are off. `Cache-Control: no-store`. Only the count is logged.
         */
        get: operations["exportMyPlanPurchases"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases/closing-check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What still runs or is owed, before the account is deleted (V42)
         * @description For the account screen to show before `DELETE /v1/users/me`: every purchase that may still be withdrawn from or
         *     ended, with what each would pay back now, and every refund still waiting to be paid. No items when nothing does.
         *     Deleting the account does not lose an owed refund: billing-service ends running contracts itself and keeps what
         *     paying the refund needs. Flag `billing.withdrawal` (off: 404).
         */
        get: operations["checkPlansBeforeClosing"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases/{id}/confirmation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The confirmation of the contract, as stored when it was made (V42)
         * @description The complete confirmation (ЗЗП чл. 49, ал. 8 `[verify]`) as plain text: the trader, what the plan includes, the final
         *     price with VAT, the term, the right of withdrawal with the model form, the exact words of the two consents and the
         *     plan's terms. Written with the purchase and never changed; the confirmation e-mail names it. To show and to save as
         *     `fileName`. 404 for another account's purchase and for one made before confirmations were stored. Flag
         *     `billing.withdrawal` (off: 404).
         */
        get: operations["getPlanConfirmation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases/{id}/termination": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * End the contract of a paid plan (V42)
         * @description Ends the contract now, apart from the right of withdrawal and without deleting the account; no body and no reason.
         *     The refund `[assumption]`, the owner decides the rule: a plan for a term pays back the unused days of its term, half
         *     up to cents (all of it before the service starts); a one-return plan the whole price while its return is not
         *     prepared and nothing afterwards; within the withdrawal period never less than a withdrawal would; nothing of a
         *     price not paid yet. It is paid back as a withdrawal's refund is (`ending.refundStatus`). Ending again answers the
         *     first ending. Withdrawn from before: 409 `plan_withdrawn`; another account's purchase: 404. Publishes
         *     `billing.plan.ended.v1`, from which notification-service confirms it by e-mail. Flag `billing.withdrawal` (off: 404).
         */
        post: operations["endPlanContract"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's paid plan purchases and their right of withdrawal (V14)
         * @description The account's purchases (the token `sub`), newest first, at most 100. `canWithdraw` is true while the purchase is
         *     `active`, the withdrawal period has not ended (`withdrawalEndsAt`) and full performance after an early start has
         *     not ended the right (V31, `performedAt`): the client then shows the function "Withdraw from the contract here".
         *     Flag `billing.withdrawal` (off: 404; targeting key the account).
         */
        get: operations["listPlanPurchases"];
        put?: never;
        /**
         * Buy a paid plan, with or without an early start (V14)
         * @description Records the contract for a plan on offer now (`GET /v1/plans`; an unknown key, or a plan priced in another
         *     currency than this year's, is 400 `unknown_plan`) at the catalogue's price, currency and term: the caller never
         *     sets a price. `termsVersion` (V31, optional) is the version of the plan's terms the person was shown; when it is
         *     not the plan's current one the purchase is 409 `plan_terms_changed` (show the new terms). The plan's terms
         *     version is recorded with the purchase. ЗЗП чл. 50, 55, 57 `[verify]`:
         *     `expressRequest` is the person's express request that the service start within the withdrawal period and
         *     `withdrawalAcknowledgement` their acknowledgement of what that means for the right of withdrawal; each names the
         *     version of the text the person ticked (a version the service does not know is 400 `unknown_version`), and the
         *     service records each with the time it received it. Both or neither: one alone is 400 `required` on the other.
         *     Neither is the default and is law-neutral: the service starts when the withdrawal period ends
         *     (`serviceStartsAt` = `withdrawalEndsAt`) and a withdrawal refunds the whole price. With both it starts at once.
         *     The period ends at the end of the 14th day `[verify]` (configured) after the day the contract was made,
         *     Europe/Sofia. Publishes `billing.plan.purchased.v1` (ids, versions and times; notification-service confirms the
         *     contract and the early start on a durable medium). No money is taken by this call: while a payment provider takes
         *     plan payments (V31) the purchase is `payment.status` `due` and is paid on the provider's page
         *     (`checkoutPlanPurchase`); with none configured the purchase carries no `payment`. The same `Idempotency-Key`
         *     again answers the first purchase. Flag `billing.withdrawal` (off: 404).
         */
        post: operations["purchasePlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases/{id}/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start paying for a paid plan online (V31)
         * @description While a payment provider takes plan payments (`taxfiller.billing.plans.payment-provider`; the sandbox provider in development) a new purchase is `payment.status` `due`. This opens a checkout with that provider for the purchase's price (the catalogue's, as recorded with the purchase) and returns its hosted page; card data is typed only there and never reaches the service. An open checkout of the purchase from the last 30 minutes is returned again. The provider's signed webhook notice marks the purchase `paid` (`payment.paidAt`). Nothing due (paid already, withdrawn, or bought while no payment was taken) is 409 `payment_not_due`; no provider configured, another account's or an unknown purchase is 404; the provider unreachable is 503 `provider_unavailable`. A payment that arrives after the person withdrew is paid back in full at once through the same provider. Flag `billing.withdrawal` (off: 404).
         */
        post: operations["checkoutPlanPurchase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plan-purchases/{id}/withdrawal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Withdraw from the contract (the online withdrawal statement, V14)
         * @description The function to withdraw from the contract (ЗЗП чл. 52а `[verify]`): the account holder confirms the withdrawal
         *     statement, naming the version of its text (unknown: 400 `unknown_version`) and giving their name (`consumerName`;
         *     missing: 400 `required`). Within the period the purchase becomes
         *     `withdrawn` and `withdrawal` records the version, the time received and the refund: the whole price without an
         *     early start; with one, the price less the part of the plan's term served until the statement arrived (ЗЗП чл. 55,
         *     ал. 5 `[verify]`), rounded half up to cents. After the period: 409 `withdrawal_period_over`. After an early start,
         *     once the service was performed in full (V42: the end of the term for a plan for a term, the named return prepared
         *     for a one-return plan, which until then pays back the whole price) the right has
         *     ended (ЗЗП чл. 57, т. 1 `[verify]`): 409 `withdrawal_right_ended`; without an early start full performance does
         *     not end it. Sending it again answers the purchase as withdrawn the first time (nothing is recorded twice).
         *     Another account's purchase: 404. Publishes `billing.plan.withdrawn.v1`, from which notification-service confirms
         *     receipt on a durable medium (e-mail with the statement, the date and the time). A refund above 0 goes to the refund provider (V31): a price paid through a
         *     payment provider is paid back through it at once (`refundStatus` `paid` with `refundPaidAt`; refused: `failed`;
         *     the provider unreachable: `owed`); anything else is recorded as `owed` and paid back by hand within 14 days. A
         *     purchase withdrawn while its payment is still `due` refunds nothing (nothing was paid).
         *     Flag `billing.withdrawal` (off: 404).
         */
        post: operations["withdrawFromPlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/accounts/{accountId}/plan-purchases/{id}/performance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a person's paid plan performed in full (filing-service only, V37)
         * @description The service that delivers what the plan covers marks it performed in full now (ЗЗП чл. 57, т. 1 `[verify]`,
         *     engineering reading, not legal advice). Only a client-credentials token with the scope `plan-performance:write`
         *     (aud billing-service; filing-service's client) is answered; a person's token and any other scope get 403, a token
         *     for another service 401. With the express request and the acknowledgement on the purchase (an early start) this
         *     ends the right of withdrawal (`withdrawalRightEnded`); without them nothing about the right changes. Marking it
         *     again answers the first mark (who and when stay as first recorded). A withdrawn purchase is 409 `plan_withdrawn`,
         *     an ended one 409 `plan_ended`, and a plan for a term 409 `plan_ends_with_term` (V42: only the end of its term
         *     performs it);
         *     another account's purchase, or an unknown one, is 404. Ids and times only, no price. Not routed by the gateway.
         *     Flag `billing.withdrawal` (off: 404; targeting key the account in the path).
         */
        post: operations["markPlanPerformed"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/internal/accounts/{accountId}/plan-purchases/performance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark the paid plans that cover a prepared return performed in full (filing-service only, V40)
         * @description filing-service says that a return of the account was prepared (its tax year, country and when); billing marks
         *     every active purchase of that account that covers it performed in full now, as `markPlanPerformed` does
         *     (ЗЗП чл. 57, т. 1 `[verify]`, engineering reading, not legal advice). Since V42 only a one-return plan bought for
         *     this very `taxYear` and `country`, no later than `preparedAt`, covers the return; a plan for a term is performed only
         *     when its term ends, so no return marks it. No purchase is
         *     the normal case: 200 with no items. A withdrawn purchase is never marked; purchases of another account are never
         *     read or marked. Sending it again answers each first mark. Same token rules as `markPlanPerformed` (scope
         *     `plan-performance:write`, aud billing-service). Ids and times only, no price. Not routed by the gateway.
         *     Flag `billing.withdrawal` (off: 404; targeting key the account in the path).
         */
        post: operations["markPlansPerformedForReturn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accounts/{accountId}/plan-purchases/{id}/refund-payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that a withdrawal's refund was paid back by hand (staff, V37)
         * @description While refunds are recorded as `owed` (the manual refund provider), staff record that the refund of a withdrawn
         *     purchase was paid back (ЗЗП чл. 54 `[verify]`: within 14 days, by the means used), with the payment's
         *     `reference` (letters, digits and `.-_`, at most 64; anything else is 400 `invalid`). Staff only (`plans.refunds`,
         *     `ADMIN`, second factor, the admin client); every decision leaves an `audit.decision.v1` record, and the purchase
         *     keeps who recorded it (`act.sub`, else `sub`) and when. Recording it again answers the refund as first recorded.
         *     A purchase with no refund waiting (not withdrawn, or nothing to pay back) is 409 `no_refund_owed`; another
         *     account's or an unknown purchase is 404. Flag `billing.withdrawal` (off: 404; targeting key the account in the path).
         */
        post: operations["recordPlanRefundPaid"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/accounts/{accountId}/plan-purchases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One account's paid plans with their refund, for staff (V40)
         * @description What staff read before recording a refund paid by hand (`recordPlanRefundPaid`): the purchases of the account in
         *     the path, newest first, each with its price, status, dates and, once withdrawn, the refund and where paying it
         *     back stands. Ids, the plan key, amounts with their currency, dates and statuses only (no text versions, no names,
         *     no payment details beyond the reference staff recorded). The account is bound for row-level security as for the
         *     payment record. An account with no purchase (or unknown) is an empty page. Paged with `cursor` and `limit`
         *     (at most 100). Staff only (`plans.refunds`, `ADMIN`, second factor, the admin client); every read leaves an
         *     `audit.decision.v1` record. Flag `billing.withdrawal` (off: 404; targeting key the account in the path).
         */
        get: operations["listAccountPlanPurchasesForStaff"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/admin/plan-refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Every account's refunds still waiting to be paid back by hand, for staff (V40)
         * @description The work list for `recordPlanRefundPaid`: withdrawn purchases of any account whose refund is `owed` or `failed`
         *     (a refund recorded before V31 without a status counts as owed), the oldest withdrawal first, in the same shape
         *     as `listAccountPlanPurchasesForStaff`. With no account bound, the read opens only a read-only row-level policy
         *     that shows these purchases and nothing else. Paged with `cursor` and `limit` (at most 100); a refund paid
         *     meanwhile leaves the list, so a later page may skip a row. Staff only (`plans.refunds`, `ADMIN`); every read
         *     leaves an `audit.decision.v1` record. Flag `billing.withdrawal` (off: 404; it names no account, so the
         *     targeting key is the caller).
         */
        get: operations["listPlanRefundsWaiting"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-matching/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which client group holds the firm's own bank statements (AF41c)
         * @description `ownClientId` is the client group (in practice-service) under which the firm files its own bank statements in document-service; only statements imported there are matched against the firm's invoices. Null until a manager names one: nothing is matched. Behind the flag `billing.statement_matching` (off: 404).
         */
        get: operations["getStatementMatchingSettings"];
        /**
         * Name the client group that holds the firm's own bank statements (AF41c)
         * @description Sets `ownClientId` (null stops matching new statements; statements recorded before keep their proposals). Statements imported before the change are not taken again.
         */
        put: operations["setStatementMatchingSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's own bank statements imported in document-service (AF41c)
         * @description Statements of the firm's own account (`document.statement_imported` of the client group in the settings), newest first, at most 100: `pending` until a partner asks for proposals, then `proposed`. Ids, format and counts only; the lines stay in document-service.
         */
        get: operations["listStatementImports"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-imports/{documentId}/proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Propose matches between a statement's credit lines and the firm's open invoices (AF41c)
         * @description Reads the statement from document-service (`GET /v1/files/{fileId}/statement`) with the caller's token, so document-service decides with its own rules (not readable: 404), and the names of the candidate invoices' client groups and entities from practice-service the same way (a name practice does not give is left out). A credit line (amount above zero) matches an issued, part paid or overdue invoice the caller may see when its amount equals what is still open on the invoice in the same currency (no conversion) and the invoice's number (a run of digits equal to it, leading zeros ignored, at least 3 significant digits) or its client group's or entity's name (whole words, case and punctuation ignored) is in the line's reference or counterparty name. A number match wins over a name match; two or more invoices with the same evidence give an `ambiguous` proposal with the `candidates` and no invoice picked. Debit lines and lines without evidence give none. Only positions, amounts and dates of the lines are kept, never a reference, a name or an account. The first call stores the proposals and makes the import `proposed`; later calls answer the stored ones.
         */
        post: operations["proposeStatementMatches"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-matches": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The proposed, confirmed and rejected matches of one statement (AF41c)
         * @description In statement and entry order. A match whose invoice or candidates belong to a restricted client the caller is not assigned to is left out.
         */
        get: operations["listStatementMatches"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-matches/{id}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Confirm a match, which records the payment (AF41c)
         * @description Records the line as a bank transfer of the invoice through the same path as `POST /v1/invoices/{id}/payments` (its amount and currency, `paidOn` the booking date, the same checks: 409 `transition_not_allowed` when the invoice no longer takes payments, 422 `overpayment`), with an idempotency key made from the match, and marks the match `confirmed`. An `ambiguous` match needs `invoiceId`, one of its `candidates` (else 400 `validation_failed` on `invoiceId`, code `not_candidate`); a `proposed` one takes its own invoice (another `invoiceId` is the same 400). Confirming a confirmed match again answers it unchanged and records nothing; a rejected one is 409 `transition_not_allowed`.
         */
        post: operations["confirmStatementMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/statement-matches/{id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Reject a proposed match (AF41c)
         * @description A `proposed` or `ambiguous` match becomes `rejected`; nothing is recorded. Rejecting a rejected match answers it unchanged; a confirmed one is 409 `transition_not_allowed` (credit the invoice or record a correction instead).
         */
        post: operations["rejectStatementMatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extra-work": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List extra work
         * @description Extra work of the firm that the caller may see, newest first by default; `counts` per status. `q` matches words of the description. `sort`: `createdAt`, `updatedAt`, `status`, `workDate`.
         */
        get: operations["listExtraWork"];
        put?: never;
        /**
         * Record billable extra work
         * @description Creates `open` extra work for a client group. `amount` is in the currency of `workDate`'s year (400 `wrong_currency`). A client group the caller may not see is 400 `not_found` on `clientId`.
         */
        post: operations["createExtraWork"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extra-work/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one extra work record */
        get: operations["getExtraWork"];
        put?: never;
        post?: never;
        /**
         * Delete extra work recorded by mistake
         * @description Only `open` work that no draft carries; anything else is 409 `delete_not_allowed` with `reason` `not_open` or `on_invoice`. Work that will not be billed is written off instead, so the history keeps it.
         */
        delete: operations["deleteExtraWork"];
        options?: never;
        head?: never;
        /**
         * Edit extra work
         * @description Merge patch of `entityId`, `description`, `workDate`, `hours`, `amount` and `note`; the client group never changes (400 `immutable`). Billed work is 409 `record_locked` (`invoice_issued`). A draft that already carries it keeps the amount it was given.
         */
        patch: operations["updateExtraWork"];
        trace?: never;
    };
    "/v1/extra-work/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Write off extra work, or take it back
         * @description `to` is one of the record's `actions`: `written_off` (`writeoff`, optional `input.reason`, kept as the history note; work a draft carries is 409 `transition_not_allowed`) or `open` (`reopen` written-off work). `billed` and back come from issuing and crediting invoices only.
         */
        post: operations["transitionExtraWork"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/extra-work/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** History of one extra work record */
        get: operations["listExtraWorkHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/actuator/health/liveness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Spring Boot health (public, as are `/actuator/health/**` and `/actuator/info`) */
        get: operations["healthLive"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/version": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which build is running (public)
         * @description Build identity for the admin System page: `version` and `commit` come from `TAXFILLER_VERSION` and
         *     `TAXFILLER_COMMIT`, `builtAt` from `TAXFILLER_BUILT_AT`; unset values are `dev` and `unknown`. No token.
         */
        get: operations["version"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        RecordKindsPage: {
            kinds: components["schemas"]["RecordKindLifecycle"][];
        };
        /** @description One record type's lifecycle (AF52) */
        RecordKindLifecycle: {
            /**
             * @description The record `type` on the wire
             * @example invoice
             */
            type: string;
            /** @example draft */
            initialStatus: string;
            /** @description The initial status first, then the others in the machine's order */
            statuses: components["schemas"]["LifecycleStatus"][];
            transitions: components["schemas"]["LifecycleTransition"][];
        };
        LifecycleStatus: {
            key: string;
            /** @enum {string} */
            tone: "neutral" | "info" | "success" | "warning" | "danger";
            /** @description No move leaves this status */
            terminal: boolean;
        };
        LifecycleTransition: {
            /** @example credit */
            key: string;
            from: string[];
            to: string;
            /**
             * @description The catalogue key the move needs
             * @example invoice.credit
             */
            permission: string;
            /** @description The input fields the move asks for */
            input: string[];
            /**
             * @description Set when only the service makes the move, naming what makes it (an event key, a sweep, a payment); a member is never offered it
             * @example overdue_sweep
             */
            automatic?: string;
        };
        VersionInfo: {
            /** @example billing-service */
            service: string;
            /**
             * @description `dev` when not set
             * @example 1.0.0
             */
            version: string;
            /**
             * @description `unknown` when not set
             * @example abc1234
             */
            commit: string;
            /**
             * @description `unknown` when not set
             * @example 2026-12-01T10:00:00Z
             */
            builtAt: string;
        };
        /**
         * @description Why the request was refused: the closed list `denyReasons` of contracts/permissions/catalogue.yaml
         *     (`pnpm contracts:check` keeps this enum equal to it). `not_found` is answered 404; every other reason is a
         *     403 with the reason as `code`. `reviewer_must_differ` comes from a state machine guard, not the permission check.
         * @enum {string}
         */
        DenyReason: "not_found" | "permission_missing" | "owner_in_person_required" | "second_factor_required" | "grant_expired" | "grant_year_mismatch" | "staff_role_required" | "staff_client_required" | "break_glass_required" | "case_locked" | "member_inactive" | "partner_only" | "reviewer_must_differ" | "accountant_not_verified" | "grant_country_mismatch" | "slot_limit_reached" | "jurisdiction_not_open" | "tier_required" | "workspace_mismatch" | "filer_not_authorised";
        /** @description A 403 from the permission check or a guard */
        DenyProblem: components["schemas"]["Problem"] & {
            code?: components["schemas"]["DenyReason"];
        };
        /**
         * @description Why a record no longer changes. Open list; the client shows an unknown code with a generic text.
         * @enum {string}
         */
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked" | "aml_submitted" | "aml_approved" | "aml_rejected";
        /** @description A 429 from the reminder route; no personal data */
        ReminderRateLimitedProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "reminder_rate_limited";
            /**
             * Format: date-time
             * @description When a reminder of this invoice is allowed again
             */
            nextAllowedAt: string;
            /** @description The same as a wait in whole seconds, rounded up */
            retryAfterSeconds: number;
            /**
             * @description Too soon after the last reminder, or the cap in the rolling period is reached
             * @enum {string}
             */
            reason: "interval" | "cap";
        };
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`not_draft`, `not_open`, `on_invoice`) */
            reason?: string;
            /** @description With `record_changed` */
            currentVersion?: number;
        };
        /** @description The record's state. `key` is an open enum per record type; `label` comes from the BFF copy catalogue (services send the key only and leave `label` out). */
        Status: {
            /** @example review */
            key: string;
            /** @example In review */
            label?: string;
            /** @enum {string} */
            tone: "neutral" | "info" | "success" | "warning" | "danger";
        };
        /** @description Something this caller may do to the record now. The server decides; the client never hard-codes guards. */
        Action: {
            /** @example approve */
            key: string;
            /** @description Added by the BFF */
            label?: string;
            /** @enum {string} */
            kind: "transition" | "edit" | "delete" | "command";
            /** @description Target status key of a transition */
            to?: string;
            /** @description Fields the action asks for (`comment`, `nraNumber`, `filedAt`) */
            input?: string[];
        };
        Lock: {
            reason: components["schemas"]["LockReason"];
            /** Format: date-time */
            since?: string;
        } | null;
        /**
         * @description Every firm record has this shape (libs/records). `data` holds the record's own fields (the `*Data` schema
         *     of its type); `version` goes back in `If-Match`; `links` are relative paths.
         */
        RecordEnvelope: {
            /** Format: uuid */
            id: string;
            /** @example job */
            type: string;
            version: number;
            /** Format: uuid */
            firmId: string;
            data: Record<string, unknown>;
            status: components["schemas"]["Status"];
            actions: components["schemas"]["Action"][];
            lock: components["schemas"]["Lock"];
            links?: {
                [key: string]: string;
            };
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            updatedAt?: string;
        };
        RecordPage: {
            items: components["schemas"]["RecordEnvelope"][];
            nextCursor: string | null;
            /** @description Records per status key for the filter chips (first page only) */
            counts?: {
                [key: string]: number;
            };
        };
        TransitionRequest: {
            /** @description Target status key (one of the record's `actions`) */
            to: string;
            /** @description The fields the action asks for */
            input?: {
                [key: string]: unknown;
            };
        };
        HistoryPage: {
            items: components["schemas"]["HistoryLine"][];
            nextCursor: string | null;
        };
        /** @description One change. Field values are not repeated here when they hold personal data; `changes` names the fields. */
        HistoryLine: {
            /** Format: date-time */
            at: string;
            /** @description Member id, contact id or `system` */
            actorId: string;
            /** @enum {string} */
            kind: "created" | "edited" | "transition" | "deleted" | "restored" | "comment" | "system";
            /** @description Status key before a transition */
            from?: string;
            /** @description Status key after a transition */
            to?: string;
            changes?: string[];
            note?: string;
        };
        /** @description A decimal amount as a string, with its currency (an invoice: the one of its issue date, BGN up to 2025, EUR from 2026) */
        Money: {
            /** @example 120.00 */
            amount: string;
            /** @enum {string} */
            currency: "BGN" | "EUR";
        };
        Problem: {
            type: string;
            title: string;
            status: number;
            /** @description Stable machine-readable code */
            code: string;
            detail?: string;
            requestId?: string;
            errors?: {
                field: string;
                code: string;
            }[];
        };
        /** @description A party as written on a document (ЗДДС чл. 114, ал. 1, т. 4 and 5 `[verify]`); fixed once the document is issued. To issue, `name`, `address` and `identificationNumber` are needed (a private individual needs no number), and the firm's `vatNumber` when it is registered */
        InvoiceParty: {
            name?: string;
            address?: string;
            /** @description The company or other registration number */
            identificationNumber?: string;
            /** @description With the country prefix */
            vatNumber?: string;
            /** @description The client is a private individual; has no meaning for the firm itself */
            individual?: boolean;
        };
        /** @description The line's figures in the currency of `original.currency`, before the conversion */
        LineOriginal: {
            unitPrice?: string;
            net?: string;
            vat?: string;
            total?: string;
        };
        /** @description The document's figures before it was put in the currency of its issue date */
        InvoiceOriginal: {
            /**
             * @description The former currency
             * @example BGN
             */
            currency?: string;
            /**
             * @description Units of the former currency for one unit of the new one
             * @example 1.95583
             */
            rate?: string;
            net?: string;
            vat?: string;
            total?: string;
        };
        /** @description The invoice a note changes (for a credit note to a debit note, the invoice the debit note changes) */
        InvoiceReference: {
            /** Format: uuid */
            invoiceId?: string;
            number?: string;
            /** Format: date */
            issueDate?: string;
        };
        /** @description What credit notes took of one line so far, in the document's currency */
        CreditedLine: {
            /** Format: uuid */
            lineId?: string;
            net?: string;
            vat?: string;
        };
        CreditLineInput: {
            /**
             * Format: uuid
             * @description The invoice's line
             */
            lineId: string;
            /** @description How much of its net to credit, with the sign of the line; all that is left when left out */
            net?: string;
        };
        CreditNoteInput: {
            /** @description Written on the note */
            reason: string;
            /** @description With VAT, in the invoice's currency; not together with `lines` */
            amount?: components["schemas"]["Money"];
            lines?: components["schemas"]["CreditLineInput"][];
            /**
             * Format: date
             * @description The day the change came about; today when left out, not before the invoice's tax event
             */
            taxEventDate?: string;
            /** @description The client; the one on the invoice when left out */
            recipient?: components["schemas"]["InvoiceParty"];
        };
        DebitNoteInput: {
            /** @description Written on the note */
            reason: string;
            lines: components["schemas"]["InvoiceLine"][];
            /**
             * Format: date
             * @description The firm's payment term from today when left out
             */
            dueDate?: string;
            /**
             * Format: date
             * @description The day the change came about; today when left out, not before the invoice's tax event
             */
            taxEventDate?: string;
            /** @description The client; the one on the invoice when left out */
            recipient?: components["schemas"]["InvoiceParty"];
        };
        /** @description One line. On create and edit the caller sends `description`, `quantity`, `unitPrice`, `vatRate` and at most one of `engagementId` and `extraWorkId`, plus `jobId`; the service fills `id`, `serviceKey`, `net`, `vat` and `total` (amounts in the invoice's currency, negative on a credit note). */
        InvoiceLine: {
            /** Format: uuid */
            id?: string;
            /** @example VAT return, November */
            description?: string;
            /**
             * @description Default 1
             * @example 1
             */
            quantity?: string;
            /**
             * @description At most 2 decimals when sent; a line converted to the currency of the issue date may have more, so that quantity x unit price is still its `net`
             * @example 120.00
             */
            unitPrice?: string;
            /**
             * @description Percent, one of the service's configured rates; default the configured default `[verify]`. A firm not registered for VAT: 0 by default, and any other rate is 400 `vat_not_registered`
             * @example 20
             */
            vatRate?: string;
            /** @description The ground for no VAT; needed on a line at 0 before the invoice is issued (the firm's own from the settings when it is not registered), dropped from a line with VAT */
            noVatReason?: string;
            /**
             * Format: uuid
             * @description The engagement (practice-service) whose fee this line bills
             */
            engagementId?: string;
            /**
             * Format: uuid
             * @description The extra work this line bills
             */
            extraWorkId?: string;
            /**
             * Format: uuid
             * @description The filed job (work-service) this line bills; work-service moves it to `invoiced` when the invoice is issued
             */
            jobId?: string;
            /** @description The engagement's service, set by the service */
            serviceKey?: string;
            /** @description Quantity x unit price */
            net?: string;
            vat?: string;
            total?: string;
            /** @description Set by the service on a converted line */
            original?: components["schemas"]["LineOriginal"];
            /**
             * Format: uuid
             * @description On a credit note: the line it takes back; set by the service
             */
            creditedLineId?: string;
        };
        InvoiceCreate: {
            /**
             * Format: uuid
             * @description The client group
             */
            clientId: string;
            /**
             * Format: uuid
             * @description The entity billed (practice-service)
             */
            entityId?: string;
            /**
             * @description The month billed
             * @example 2026-11
             */
            period: string;
            lines: components["schemas"]["InvoiceLine"][];
            /** Format: date */
            dueDate?: string;
            /**
             * Format: date
             * @description Date of the tax event `[verify]`; when left out, asked for on issue once the billed period is over, else the issue date
             */
            taxEventDate?: string;
            recipient?: components["schemas"]["InvoiceParty"];
            note?: string;
        };
        InvoiceData: {
            /**
             * @description Set by the service
             * @enum {string}
             */
            kind?: "invoice" | "credit_note" | "debit_note";
            /**
             * Format: uuid
             * @description The client group (read only after creation)
             */
            clientId?: string;
            /** Format: uuid */
            entityId?: string;
            period?: string;
            /**
             * @description Set by the service: the currency of the issue date's year (a draft: of the day it was opened)
             * @enum {string}
             */
            currency?: "BGN" | "EUR";
            lines?: components["schemas"]["InvoiceLine"][];
            net?: components["schemas"]["Money"];
            vat?: components["schemas"]["Money"];
            total?: components["schemas"]["Money"];
            /**
             * @description The firm's next number, given on issue `[verify]`
             * @example 0000000001
             */
            number?: string;
            /**
             * Format: date
             * @description Set on issue
             */
            issueDate?: string;
            /** Format: date */
            taxEventDate?: string;
            /** Format: date */
            dueDate?: string;
            /** @description Member id, set on issue */
            issuedBy?: string;
            /**
             * Format: uuid
             * @description On a credit note: the invoice it credits
             */
            creditOf?: string;
            /**
             * Format: uuid
             * @description On an invoice credited in full: the credit note that finished it
             */
            creditedBy?: string;
            creditReason?: string;
            /** @description What its payments add up to; set by the service once issued */
            paid?: components["schemas"]["Money"];
            /**
             * Format: date
             * @description The date of the payment (or credit note in part) that made it `paid`; set by the service
             */
            paidOn?: string;
            note?: string;
            /** @description The firm as it was on the issue date; set by the service */
            issuer?: components["schemas"]["InvoiceParty"];
            recipient?: components["schemas"]["InvoiceParty"];
            /** @description Set by the service on a converted document */
            original?: components["schemas"]["InvoiceOriginal"];
            /** @description Set on issue, for the firm only: `issued_late` (more than 5 days after the tax event); an open list */
            warnings?: string[];
            /** @description What its credit notes add up to, in its own currency; set by the service. `total` less `credited` less `paid` is open */
            credited?: components["schemas"]["Money"];
            /** @description For the firm only; set by the service */
            creditedLines?: components["schemas"]["CreditedLine"][];
            creditNoteIds?: string[];
            debitNoteIds?: string[];
            /**
             * Format: uuid
             * @description On a debit note: the invoice it increases
             */
            debitOf?: string;
            /** @description On a note */
            invoiceRef?: components["schemas"]["InvoiceReference"];
            /** @description On a note: why it was issued (a credit note has it in `creditReason` too) */
            noteReason?: string;
        };
        Invoice: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["InvoiceData"];
            status?: {
                /** @enum {unknown} */
                key?: "draft" | "issued" | "partial" | "paid" | "overdue" | "credited";
            };
        };
        InvoicePage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["Invoice"][];
        };
        ExtraWorkData: {
            /**
             * Format: uuid
             * @description The client group (read only after creation)
             */
            clientId: string;
            /** Format: uuid */
            entityId?: string;
            /** @example Support during a tax audit */
            description: string;
            /** Format: date */
            workDate: string;
            /** @example 6.5 */
            hours?: string;
            amount: components["schemas"]["Money"];
            /**
             * Format: uuid
             * @description The issued invoice that billed it; set by the service
             */
            invoiceId?: string;
            note?: string;
        };
        ExtraWork: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ExtraWorkData"];
            status?: {
                /** @enum {unknown} */
                key?: "open" | "billed" | "written_off";
            };
        };
        ExtraWorkPage: components["schemas"]["RecordPage"] & {
            items?: components["schemas"]["ExtraWork"][];
        };
        PaymentInput: {
            /** @description Above zero */
            amount: components["schemas"]["Money"];
            /**
             * Format: date
             * @description Not in the future
             */
            paidOn: string;
            /** @enum {string} */
            method: "bank_transfer" | "cash" | "card" | "other";
            /** @description The bank reference, never card data */
            reference?: string;
        };
        Payment: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            invoiceId: string;
            /** Format: uuid */
            clientId: string;
            amount: components["schemas"]["Money"];
            /** Format: date */
            paidOn: string;
            /**
             * @description `direct_debit` only from a collection (AF40)
             * @enum {string}
             */
            method: "bank_transfer" | "cash" | "card" | "direct_debit" | "other";
            /** @enum {string} */
            source: "manual" | "provider";
            /** @description The bank reference, or the provider's payment reference */
            reference?: string;
            /** @description Member id, or `system` for the provider */
            recordedBy?: string;
            /** Format: date-time */
            createdAt?: string;
        };
        PaymentRefundInput: {
            /**
             * Format: uuid
             * @description A payment of the invoice that the provider took (`source` `provider`)
             */
            paymentId: string;
            amount: components["schemas"]["Money"];
        };
        /** @description A refund of (part of) a provider payment and where it stands (AX10); the provider's reference only, never card data */
        PaymentRefund: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            invoiceId: string;
            /** Format: uuid */
            paymentId: string;
            amount: components["schemas"]["Money"];
            /**
             * @description `pending`, `succeeded` or `failed` (an open enum)
             * @example succeeded
             */
            status: string;
            /**
             * @description With `failed`: the provider's code (a plain code, else `other`) or `provider_unavailable`
             * @example provider_unavailable
             */
            failureCode?: string;
            /** @description The provider's reference of the refund */
            providerRef?: string;
            /** @description The member who asked for it */
            requestedBy: string;
            /** Format: date-time */
            createdAt: string;
            /**
             * Format: date-time
             * @description When the provider's answer was written
             */
            settledAt?: string;
        };
        PaymentRefundList: {
            items: components["schemas"]["PaymentRefund"][];
        };
        PaymentPage: {
            items: components["schemas"]["Payment"][];
            nextCursor: string | null;
        };
        InvoiceTotalList: {
            items: components["schemas"]["InvoiceTotal"][];
        };
        InvoiceTotal: {
            /** Format: uuid */
            invoiceId: string;
            /** @description The total after its credit notes; a debit note is asked for by its own id */
            total: components["schemas"]["Money"];
            /** @description Credited so far, in the currency of the total; zero without a credit note */
            credited?: components["schemas"]["Money"];
            /** @description Paid so far, in the currency of the total; zero until a payment is recorded */
            paid?: components["schemas"]["Money"];
        };
        CheckoutLink: {
            amount?: components["schemas"]["Money"];
            /**
             * Format: uri
             * @description Payment provider page: the invoice turns paid through the provider webhook
             */
            checkoutUrl: string;
        };
        /** @description A saved card or direct-debit mandate of a client group (AF40); display hints only, never a card number, an IBAN or the provider's token */
        SavedMethod: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            kind: "card" | "direct_debit";
            /** @enum {string} */
            status: "pending" | "active" | "removed";
            /**
             * @description A card's brand
             * @enum {string}
             */
            brand?: "visa" | "mastercard" | "amex" | "other";
            /** @description The card's or the account's last four digits */
            last4?: string;
            expMonth?: number;
            expYear?: number;
            /** @description A direct-debit mandate's reference */
            mandateReference?: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            activatedAt?: string;
        };
        SavedMethodList: {
            items: components["schemas"]["SavedMethod"][];
            /** @description The kinds the firm offers (by flag) */
            offered: ("card" | "direct_debit")[];
        };
        SavedMethodInput: {
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            kind: "card" | "direct_debit";
        };
        SavedMethodSetup: {
            method: components["schemas"]["SavedMethod"];
            /**
             * Format: uri
             * @description The payment provider's page where the card or the account is entered
             */
            setupUrl: string;
        };
        ChargeInput: {
            /**
             * Format: uuid
             * @description The client group's active saved card
             */
            paymentMethodId: string;
        };
        /** @description A payment of an invoice with a saved method (AF40) */
        PaymentAttempt: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            invoiceId: string;
            /** Format: uuid */
            paymentMethodId: string;
            /** @enum {string} */
            kind: "charge" | "collection";
            /** @enum {string} */
            status: "scheduled" | "pending" | "requires_action" | "succeeded" | "failed" | "cancelled";
            amount: components["schemas"]["Money"];
            /**
             * Format: date
             * @description A collection's day
             */
            collectOn?: string;
            /** @enum {string} */
            failureReason?: "card_declined" | "insufficient_funds" | "expired_method" | "mandate_revoked" | "authentication_failed" | "provider_unavailable" | "method_removed" | "other";
            /**
             * Format: uri
             * @description OP14: the payment provider's page where the customer finishes the payment (3-D Secure); only while `requires_action`
             */
            actionUrl?: string;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            updatedAt: string;
        };
        PaymentAttemptList: {
            items: components["schemas"]["PaymentAttempt"][];
        };
        WorkspaceSlots: {
            /** @description The tax year */
            season: number;
            /** @description Clients holding a slot this season */
            used: number;
            /** @description Slots bought for this season */
            limit: number;
            /** @description Whether the asked taxpayer already holds a slot (only with `taxpayerId`) */
            held?: boolean;
        };
        SlotEntitlement: {
            count: number;
        };
        /** @description The version of the text the person ticked; the service records the time it received it */
        TextConsent: {
            /** @example 2026-12 */
            textVersion: string;
        };
        /**
         * @description `expressRequest` is the express request that the service start within the withdrawal period;
         *     `withdrawalAcknowledgement` the acknowledgement that the right of withdrawal ends once the service is performed
         *     in full and that a withdrawal before then pays for what was served. Both or neither.
         */
        PlanPurchaseInput: {
            /** @description A plan of the configured catalogue */
            planKey: string;
            expressRequest?: components["schemas"]["TextConsent"];
            withdrawalAcknowledgement?: components["schemas"]["TextConsent"];
            /**
             * @description The version of the plan's terms the person was shown (`PlanOffer.termsVersion`); another one than the plan's is 409 `plan_terms_changed`
             * @example 2026-12
             */
            termsVersion?: string;
            /**
             * @description V42: with a `one_return` plan the tax year of the return (400 `required` without it); with a plan for a term 400 `not_allowed`
             * @example 2026
             */
            taxYear?: number;
            /**
             * @description V42: with `taxYear`, the country of the return (ISO 3166-1 alpha-2)
             * @example BG
             */
            country?: string;
        };
        PlanWithdrawalInput: {
            /**
             * @description The version of the withdrawal statement text the person confirmed
             * @example 2027-01
             */
            statementVersion: string;
            /**
             * @description The name the person gives in the statement (ЗЗП чл. 52а, ал. 3, т. 1): letters, spaces, dots, apostrophes and hyphens. Every statement version taken today needs it (400 `required` or `invalid` on the field); optional here so that an older app gets `unknown_version`. Kept with the purchase and repeated in the receipt e-mail
             * @example Проба Примерна
             */
            consumerName?: string;
        };
        /** @description The express request and the acknowledgement as recorded */
        PlanEarlyStart: {
            requestVersion: string;
            /** Format: date-time */
            requestedAt: string;
            acknowledgementVersion: string;
            /** Format: date-time */
            acknowledgedAt: string;
        };
        /** @description The withdrawal statement as received, the refund it gives and where paying it back stands */
        PlanWithdrawal: {
            statementVersion: string;
            /** Format: date-time */
            receivedAt: string;
            refund: components["schemas"]["Money"];
            /**
             * @description `owed`, `paid` or `failed` (an open enum); absent when nothing comes back
             * @example owed
             */
            refundStatus?: string;
            /**
             * Format: date-time
             * @description When the refund was paid back (with `refundStatus` `paid`)
             */
            refundPaidAt?: string;
        };
        PlanPurchase: {
            /** Format: uuid */
            id: string;
            planKey: string;
            price: components["schemas"]["Money"];
            /**
             * @description `active`, `withdrawn` or `ended` (V42; an open enum)
             * @example active
             */
            status: string;
            /**
             * Format: date-time
             * @description When the contract was made
             */
            concludedAt: string;
            /**
             * Format: date-time
             * @description The withdrawal period ends at this instant (exclusive) `[verify]`
             */
            withdrawalEndsAt: string;
            /**
             * Format: date-time
             * @description At once with an early start, else when the withdrawal period ends
             */
            serviceStartsAt: string;
            /** @description Active, within the withdrawal period now and the right not ended by full performance after an early start */
            canWithdraw: boolean;
            earlyStart?: components["schemas"]["PlanEarlyStart"];
            withdrawal?: components["schemas"]["PlanWithdrawal"];
            /** @description The version of the plan's terms the purchase was made under (absent on purchases before V31) */
            termsVersion?: string;
            /**
             * Format: date-time
             * @description When the service was performed in full (the term ended, or the return of a one-return plan was prepared), once that moment has come; with an early start the right of withdrawal ended then `[verify]`
             */
            performedAt?: string;
            payment?: components["schemas"]["PlanPayment"];
            /**
             * @description V42: `term` or `one_return` (an open enum); purchases before V42 read as `term`
             * @example term
             */
            type?: string;
            /**
             * @description V42: the tax year of the return a one-return plan covers
             * @example 2026
             */
            taxYear?: number;
            /**
             * @description V42: the country of that return
             * @example BG
             */
            country?: string;
            /** @description V42: active and not performed in full: the contract may be ended early (`endPlanContract`) */
            canEnd?: boolean;
            ending?: components["schemas"]["PlanEnding"];
        };
        /** @description The contract ended early (V42), the refund it gives and where paying it back stands */
        PlanEnding: {
            /** Format: date-time */
            endedAt: string;
            refund: components["schemas"]["Money"];
            /**
             * @description `owed`, `paid` or `failed` (an open enum); absent when nothing comes back
             * @example owed
             */
            refundStatus?: string;
            /**
             * Format: date-time
             * @description When the refund was paid back (with `refundStatus` `paid`)
             */
            refundPaidAt?: string;
        };
        /** @description A purchase that matters before the account is deleted (V42) */
        PlanClosingItem: {
            /** Format: uuid */
            id: string;
            planKey: string;
            /**
             * @description As on `PlanPurchase`
             * @example active
             */
            status: string;
            canWithdraw: boolean;
            canEnd: boolean;
            /** Format: date-time */
            withdrawalEndsAt: string;
            /** @description With `canWithdraw` */
            refundIfWithdrawn?: components["schemas"]["Money"];
            /** @description With `canEnd` */
            refundIfEnded?: components["schemas"]["Money"];
            /** @description A refund is owed and not paid back yet */
            refundWaiting: boolean;
        };
        PlanClosingCheck: {
            items: components["schemas"]["PlanClosingItem"][];
            /** @description Some plan may still be withdrawn from or ended */
            activePlans: boolean;
            /** @description Some refund is not paid back yet */
            refundWaiting: boolean;
        };
        PlanConfirmation: {
            /** Format: uuid */
            purchaseId: string;
            /** Format: date-time */
            createdAt: string;
            /** @example bg */
            language: string;
            /** @description A name to save it under */
            fileName: string;
            /** @description Plain text, lines ended with `\n` */
            text: string;
        };
        PlanTermsText: {
            planKey: string;
            /** @example 2026-12 */
            termsVersion: string;
            /** @example bg */
            language: string;
            /** @description Plain text */
            text: string;
        };
        /** @description The billing part of "export my data" (V49, contracts/events/export.md) */
        PlanExport: {
            planPurchases: components["schemas"]["PlanPurchase"][];
        };
        /** @description Where paying for the purchase through the payment provider stands (V31); absent when no payment is taken here */
        PlanPayment: {
            /**
             * @description `due` or `paid` (an open enum)
             * @example due
             */
            status: string;
            /**
             * Format: date-time
             * @description When the provider reported it paid (with `status` `paid`)
             */
            paidAt?: string;
        };
        PlanPurchaseList: {
            items: components["schemas"]["PlanPurchase"][];
        };
        /** @description A purchase marked performed in full by a service call (V37); ids and times only */
        PlanPerformance: {
            /** Format: uuid */
            id: string;
            /**
             * Format: date-time
             * @description When the service was performed in full (the first mark, or the term served if that came first)
             */
            performedAt: string;
            /** @description Whether full performance ended the right of withdrawal (only after an early start) `[verify]` */
            withdrawalRightEnded: boolean;
        };
        /** @description A return of the account was prepared (V40); ids and dates only */
        PreparedReturnInput: {
            /** @example 2026 */
            taxYear: number;
            /**
             * @description ISO 3166-1 alpha-2 country of the return
             * @example BG
             */
            country: string;
            /**
             * Format: date-time
             * @description When filing-service moved the return to prepared
             */
            preparedAt: string;
        };
        /** @description The purchases a prepared return marked performed in full (V40); empty when none covers it */
        PlanPerformanceList: {
            items: components["schemas"]["PlanPerformance"][];
        };
        PlanRefundPaymentInput: {
            /**
             * @description The bank's or provider's reference of the payment back (no free text)
             * @example TRF-2027-0001
             */
            reference: string;
        };
        /** @description A purchase as staff see it before recording a refund paid (V40); ids, amounts, dates and statuses only */
        StaffPlanPurchase: {
            /** Format: uuid */
            id: string;
            /**
             * Format: uuid
             * @description The account that bought the plan
             */
            accountId: string;
            planKey: string;
            price: components["schemas"]["Money"];
            /**
             * @description `active` or `withdrawn` (an open enum)
             * @example withdrawn
             */
            status: string;
            /**
             * Format: date-time
             * @description When the contract was made
             */
            concludedAt: string;
            /**
             * Format: date-time
             * @description When the withdrawal statement arrived (absent while active)
             */
            withdrawnAt?: string;
            /**
             * Format: date-time
             * @description V42: when the contract was ended early (`status` `ended`)
             */
            endedAt?: string;
            refund?: components["schemas"]["Money"];
            /**
             * @description `owed`, `paid` or `failed` (an open enum); absent when nothing comes back
             * @example owed
             */
            refundStatus?: string;
            /**
             * Format: date-time
             * @description When the refund was recorded paid (with `refundStatus` `paid`)
             */
            refundPaidAt?: string;
            /**
             * @description The payment reference staff recorded (with `refundStatus` `paid`)
             * @example TRF-2027-0001
             */
            refundReference?: string;
        };
        StaffPlanPurchasePage: {
            items: components["schemas"]["StaffPlanPurchase"][];
            nextCursor: string | null;
        };
        /** @description A paid plan on offer (V31), from the configured catalogue */
        PlanOffer: {
            /** @description The `planKey` to buy it with */
            key: string;
            price: components["schemas"]["Money"];
            /**
             * Format: int64
             * @description The term the price covers, in days
             */
            termDays: number;
            /**
             * @description The version of the plan's terms the checkout shows (sent back as `termsVersion` when buying)
             * @example 2026-12
             */
            termsVersion: string;
            /**
             * @description V42, always sent: `term` (performed in full when the term ends) or `one_return` (performed in full when the return named in the purchase is prepared; `taxYear` and `country` are then needed to buy); an open enum
             * @example term
             */
            type?: string;
            /** @description V42, always sent: false, no plan renews */
            renews?: boolean;
            /** @description V42, always sent: true, `price` is the final price */
            priceIncludesVat?: boolean;
            /** @description V42, always sent: what the buyer must be told, by language (`bg`, `en`) */
            texts?: {
                [key: string]: components["schemas"]["PlanOfferTexts"];
            };
        };
        PlanOfferTexts: {
            name: string;
            includes: string[];
            /** @description To show beside the price */
            vatStatement: string;
            /** @description When the plan ends and that it does not renew */
            termStatement: string;
        };
        /** @description Who sells the plans (V42), from configuration */
        PlanTrader: {
            name: string;
            address: string;
            registrationNumber: string;
            email: string;
            phone: string;
            /** @description Only when registered for VAT */
            vatNumber?: string;
        };
        PlanOfferList: {
            items: components["schemas"]["PlanOffer"][];
            /** @description V31: a purchase is then paid on the payment provider's page (`POST .../plan-purchases/{id}/checkout`); false while purchases are only recorded */
            takesPayment?: boolean;
            trader?: components["schemas"]["PlanTrader"];
        };
        BillingSettings: {
            /** @description Default days from issue to due */
            paymentTermDays?: number;
            /** @description New work of a client with an overdue invoice is paused in work-service until it is paid or credited */
            pauseOnOverdue?: boolean;
            /** @description Days past the due date before an unpaid invoice becomes `overdue` (status, event, notices and the pause) */
            overdueDays?: number;
            /**
             * Format: int64
             * @description The number the firm's first issued invoice gets (a firm moving from another system continues its series); fixed once a number was given `[verify]`
             */
            firstInvoiceNumber?: number;
            /** @description Whether the firm's series has given a number (set by the service) */
            readonly seriesStarted?: boolean;
            /** @description AF40: days between a direct-debit collection's pre-notification and the collection; a collection is never sooner than this from the day it is scheduled `[verify]` (SEPA: 14 unless agreed otherwise) */
            debitNoticeDays?: number;
            /** @description The firm's own details for its invoices; nothing is issued until they are stated */
            issuer?: components["schemas"]["InvoiceParty"];
            /** @description Whether the firm is registered for VAT; absent until stated, and nothing is issued before. Decides the default VAT rate and refuses VAT when false */
            vatRegistered?: boolean;
            /** @description The ground written on lines without VAT of a firm that is not registered, when a line names none */
            noVatReason?: string;
        };
        StatementMatchingSettings: {
            /**
             * Format: uuid
             * @description The client group under which the firm files its own bank statements; null: none is matched
             */
            ownClientId: string | null;
        };
        StatementImport: {
            /**
             * Format: uuid
             * @description The statement file in document-service
             */
            documentId: string;
            /** Format: uuid */
            clientId: string;
            /** @enum {string} */
            format: "camt.053" | "mt940";
            transactionCount: number;
            /** @enum {string} */
            status: "pending" | "proposed";
            /** Format: date-time */
            receivedAt: string;
            /** Format: date-time */
            proposedAt?: string | null;
            /** @description Member id of whoever asked for the proposals */
            proposedBy?: string | null;
        };
        StatementImportList: {
            items: components["schemas"]["StatementImport"][];
        };
        StatementMatch: {
            /** Format: uuid */
            id: string;
            /** Format: uuid */
            documentId: string;
            /** @description The statement's place in the file (1-based) */
            statement: number;
            /** @description The line's place in the statement (1-based) */
            entry: number;
            /** @description The credit line's amount and currency */
            amount: components["schemas"]["Money"];
            /**
             * Format: date
             * @description The line's booking date (the payment's `paidOn` when confirmed)
             */
            bookedOn: string;
            /** @enum {string} */
            status: "proposed" | "ambiguous" | "confirmed" | "rejected";
            /**
             * @description What else besides the amount matched
             * @enum {string|null}
             */
            basis?: "number" | "client_name" | null;
            /**
             * Format: uuid
             * @description The proposed invoice, or the one confirmed; null while ambiguous
             */
            invoiceId?: string | null;
            /** @description The invoices with the same evidence (one for `proposed`) */
            candidates: string[];
            /** @description Member id of whoever confirmed or rejected it */
            decidedBy?: string | null;
            /** Format: date-time */
            decidedAt?: string | null;
            /** Format: date-time */
            createdAt: string;
        };
        StatementMatchList: {
            items: components["schemas"]["StatementMatch"][];
        };
        StatementMatchConfirm: {
            /**
             * Format: uuid
             * @description Required for an ambiguous match (one of its candidates)
             */
            invoiceId?: string;
        };
    };
    responses: {
        /** @description `audit_unavailable`: the record of this access decision could not be written; the request is refused, try again shortly (contracts/events/audit.md) */
        AuditUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Refused by the permission check or a state machine guard; `code` is a deny reason (`DenyReason`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["DenyProblem"];
            };
        };
        /** @description `not_found`: no such record, or the caller may not know it exists (another firm, a restricted client) */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /**
         * @description `record_changed` (stale `If-Match`), `record_locked` (with `lockReason`), `transition_not_allowed`,
         *     `delete_not_allowed` (with `reason`) or `duplicate`
         */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["ConflictProblem"];
            };
        };
        /** @description Error (problem details with a stable `code`) */
        Problem: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        RecordId: string;
        /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
        IfMatch: string;
        /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
        IdempotencyKey: string;
        /** @description The `nextCursor` of the previous page (opaque) */
        Cursor: string;
        Limit: number;
        /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
        Query: string;
        /** @description A field name, `-` in front for descending (`-due`) */
        Sort: string;
    };
    requestBodies: never;
    headers: {
        /** @description The record `version`, quoted */
        ETag: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listInvoices: {
        parameters: {
            query?: {
                status?: "draft" | "issued" | "partial" | "paid" | "overdue" | "credited";
                /** @description Client group id */
                client?: string;
                kind?: "invoice" | "credit_note" | "debit_note";
                period?: string;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of invoices */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvoicePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvoiceCreate"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getInvoice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice with its lines and totals */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["InvoiceData"];
            };
        };
        responses: {
            /** @description The updated draft */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The invoice in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    creditInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreditNoteInput"];
            };
        };
        responses: {
            /** @description The note */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    debitInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DebitNoteInput"];
            };
        };
        responses: {
            /** @description The note */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listInvoiceHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    recordInvoicePayment: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaymentInput"];
            };
        };
        responses: {
            /** @description The invoice with the payment */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    remindInvoice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Reminder requested */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            /** @description `reminder_rate_limited`: this invoice was reminded of too recently (`reason` `interval`) or too often (`reason` `cap`) */
            429: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["ReminderRateLimitedProblem"];
                };
            };
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listInvoiceRefunds: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The refunds */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentRefundList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    refundInvoicePayment: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaymentRefundInput"];
            };
        };
        responses: {
            /** @description The refund and where it stands */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentRefund"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPayments: {
        parameters: {
            query?: {
                /** @description Client group id */
                client?: string;
                invoice?: string;
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of payments */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listInvoiceTotals: {
        parameters: {
            query?: {
                /** @description Invoice ids, comma separated or repeated */
                ids?: string[];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The totals found */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvoiceTotalList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listRecordKinds: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The record kinds */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordKindsPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
        };
    };
    portalListInvoices: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of invoices */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvoicePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalGetInvoice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalCheckoutInvoice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where to pay */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalChargeInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChargeInput"];
            };
        };
        responses: {
            /** @description The attempt after the provider's first answer (pending, requires_action or failed) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentAttempt"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListPaymentAttempts: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The attempts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentAttemptList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalListPaymentMethods: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The methods */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SavedMethodList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalSavePaymentMethod: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SavedMethodInput"];
            };
        };
        responses: {
            /** @description The pending method and the provider's page */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SavedMethodSetup"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    portalRemovePaymentMethod: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    paymentProviderWebhook: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the provider secret, hex */
                "X-Signature": string;
                /** @description Provider time of sending (RFC 3339) */
                "X-Timestamp": string;
            };
            path: {
                provider: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description Taken (or seen before) */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
        };
    };
    sandboxCheckoutPage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    sandboxCheckoutPay: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Paid; the checkout names no return address */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Paid; back to the return address with `payment=paid` */
            303: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["NotFound"];
        };
    };
    sandboxCheckoutCancel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Left; the checkout names no return address */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Back to the return address with `payment=cancelled` */
            303: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["NotFound"];
        };
    };
    getBillingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BillingSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setBillingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BillingSettings"];
            };
        };
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BillingSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getWorkspaceSlots: {
        parameters: {
            query: {
                /** @description The tax year */
                season: number;
                taxpayerId?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The slots */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSlots"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getWorkspaceSlotFacts: {
        parameters: {
            query?: {
                taxpayerId?: string;
            };
            header?: never;
            path: {
                id: string;
                season: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The facts */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSlots"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setWorkspaceSlotEntitlement: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                season: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SlotEntitlement"];
            };
        };
        responses: {
            /** @description The slots after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSlots"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPlans: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The plans on offer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanOfferList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPlanTerms: {
        parameters: {
            query?: {
                /** @description Bulgarian when left out */
                language?: "bg" | "en";
            };
            header?: never;
            path: {
                key: string;
                version: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The terms */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanTermsText"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    exportMyPlanPurchases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchases (an empty list when there are none) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanExport"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    checkPlansBeforeClosing: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchases that matter */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanClosingCheck"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getPlanConfirmation: {
        parameters: {
            query?: {
                /** @description Bulgarian when left out */
                language?: "bg" | "en";
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The confirmation */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanConfirmation"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    endPlanContract: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchase, ended */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPlanPurchases: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchases */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchaseList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    purchasePlan: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlanPurchaseInput"];
            };
        };
        responses: {
            /** @description The purchase */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    checkoutPlanPurchase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where to pay */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutLink"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    withdrawFromPlan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlanWithdrawalInput"];
            };
        };
        responses: {
            /** @description The purchase, withdrawn */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markPlanPerformed: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The account that bought the plan */
                accountId: string;
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The purchase as performed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPerformance"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
        };
    };
    markPlansPerformedForReturn: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The account whose return was prepared */
                accountId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PreparedReturnInput"];
            };
        };
        responses: {
            /** @description The purchases the return marked performed (none is the normal case) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPerformanceList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
        };
    };
    recordPlanRefundPaid: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The account that bought the plan */
                accountId: string;
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlanRefundPaymentInput"];
            };
        };
        responses: {
            /** @description The purchase, its refund paid */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanPurchase"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listAccountPlanPurchasesForStaff: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                /** @description The account that bought the plans */
                accountId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of the account's purchases */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StaffPlanPurchasePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listPlanRefundsWaiting: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of refunds waiting */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StaffPlanPurchasePage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getStatementMatchingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchingSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    setStatementMatchingSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StatementMatchingSettings"];
            };
        };
        responses: {
            /** @description The settings */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchingSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listStatementImports: {
        parameters: {
            query?: {
                status?: "pending" | "proposed";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The imports */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementImportList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    proposeStatementMatches: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The statement file in document-service */
                documentId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The proposals of the statement */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchList"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["Problem"];
        };
    };
    listStatementMatches: {
        parameters: {
            query: {
                /** @description The statement file */
                document: string;
                status?: "proposed" | "ambiguous" | "confirmed" | "rejected";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The matches */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatchList"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    confirmStatementMatch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["StatementMatchConfirm"];
            };
        };
        responses: {
            /** @description The match, confirmed */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatch"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    rejectStatementMatch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The match, rejected */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatementMatch"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listExtraWork: {
        parameters: {
            query?: {
                status?: "open" | "billed" | "written_off";
                /** @description Client group id */
                client?: string;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of extra work */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtraWorkPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createExtraWork: {
        parameters: {
            query?: never;
            header: {
                /** @description A client-made UUID; a retry with the same key returns the first answer and creates nothing new. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExtraWorkData"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtraWork"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getExtraWork: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The extra work */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtraWork"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteExtraWork: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateExtraWork: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/merge-patch+json": components["schemas"]["ExtraWorkData"];
            };
        };
        responses: {
            /** @description The updated extra work */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtraWork"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            422: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionExtraWork: {
        parameters: {
            query?: never;
            header: {
                /** @description The record `version` the caller last read, quoted (`"7"`). A stale value is 409 `record_changed`. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TransitionRequest"];
            };
        };
        responses: {
            /** @description The extra work in its new status */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtraWork"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            412: components["responses"]["Problem"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    listExtraWorkHistory: {
        parameters: {
            query?: {
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of changes */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoryPage"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    healthLive: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Up */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Down */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    version: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The running build */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VersionInfo"];
                };
            };
        };
    };
}
