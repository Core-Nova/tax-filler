/**
 * GENERATED from contracts/openapi/conversation.yaml by scripts/generate.mjs. Do not edit:
 * change the contract and run `pnpm --filter @taxfiller/api-types generate`.
 */

export interface paths {
    "/v1/mailboxes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List shared and personal mailboxes
         * @description Every mailbox of the firm that feeds Triage. Listing needs `mail.read`; changing one needs `firm.manage`.
         */
        get: operations["listMailboxes"];
        put?: never;
        /**
         * Create a mailbox
         * @description Connects a mailbox. The service makes the per-mailbox inbound address and its secret token; the token is shown once in `inboundAddress` of the created record and never again.
         *     A new mailbox starts in `setup`.
         */
        post: operations["createMailbox"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mailboxes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a mailbox */
        get: operations["getMailbox"];
        put?: never;
        post?: never;
        /**
         * Delete a mailbox
         * @description Disconnects the mailbox and revokes its token. Triage items already created stay. Not allowed while the mailbox is the sender of a scheduled e-mail (409 `delete_not_allowed`).
         */
        delete: operations["deleteMailbox"];
        options?: never;
        head?: never;
        /**
         * Edit a mailbox
         * @description Change the owner or the method. The address itself cannot change once the mailbox is live.
         */
        patch: operations["updateMailbox"];
        trace?: never;
    };
    "/v1/mailboxes/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a mailbox to another status
         * @description `setup` to `testing` sends the test e-mail; the first inbound message moves it to `live` (automatic). `live` and `paused` switch both ways.
         */
        post: operations["transitionMailbox"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mailboxes/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * History of a mailbox
         * @description Lines name the changed fields; message bodies and subjects are never repeated.
         */
        get: operations["getMailboxHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List triage items (inbound e-mail waiting for the firm)
         * @description Items from every mailbox the caller may read, oldest unassigned first unless `sort` says otherwise. Items are created by the inbound webhook and by the BFF when a portal contact tells the firm about a change; there is no create operation.
         *     Subjects and senders are sealed at rest, so `q` is a sender's e-mail address, matched exactly (through a keyed index), never a subject.
         */
        get: operations["listTriageItems"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a triage item */
        get: operations["getTriageItem"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * History of a triage item
         * @description Lines name the changed fields; message bodies and subjects are never repeated.
         */
        get: operations["getTriageItemHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/bulk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run one action on many triage items (inbound e-mail waiting for the firm)
         * @description Actions: `assign`, `snooze`, `done`, `priority` (same `input` as the single commands). Partial success is reported per id.
         */
        post: operations["bulkTriageItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/assign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Assign to a member
         * @description Moves `new`, `assigned` or `snoozed` to `assigned`. Assigning to oneself is the "Assign to me" button.
         */
        post: operations["assignTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/wait": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Wait on the client
         * @description Moves `new` or `assigned` to `waiting` (AF37, flag `firm.inbox_tools`; 404 while it is off): the ball is in the client's court and no first-reply clock runs. Assign, snooze or done move it on; a client's chat message in the item's thread takes it back to `assigned` (or `new`).
         */
        post: operations["waitTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/snooze": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hide until a time
         * @description Moves to `snoozed`; at `until` the item returns to `assigned` (or `new` when it had no assignee). When the assignee is away that day (Europe/Sofia), it wakes with their active cover instead, and `data.coveredFor` names the assignee who was away (AF05).
         */
        post: operations["snoozeTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * File the e-mail to a client
         * @description Tags the message thread (and its messages) to a client group and entity; later mail in the thread arrives filed. A client group the caller may not see is 400 `validation_failed` on `input.clientId`. With `saveAttachments` the attachments are sent to document-service as uploads in "To sort" (event, no body; not built yet: the references are kept). Does not close the item; the next step is `done` or `to-task`.
         */
        post: operations["fileTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/priority": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark the item urgent or normal
         * @description Sets `priority` (AX08: the triage list shows urgent items first in the client; a new item is `normal`). Any status.
         */
        post: operations["prioritiseTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/to-task": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Make the e-mail a task
         * @description Asks work-service (command `work.create_task`) for a task linked to the item and records its id in `data.taskId` at once (the id is chosen here). The command carries ids, codes and the due date only: the `title` stays on the item, sealed (`data.taskTitle`), and the task holds a reference back (`sourceRef` `conversation:triage-item:{id}`, title `Task from a record`); the client shows the item's `taskTitle` (or subject) for it. The e-mail is not copied into the task. The assignee is `assigneeId`, else the item's, else the caller; only an assignee taken from the item, other than the caller, gives way to their cover when away (AF05). The item becomes `done` with resolution `task`; a done item is 409 `transition_not_allowed`.
         */
        post: operations["triageItemToTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/triage-items/{id}/done": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Close the item
         * @description Moves to `done` with a `resolution`. A closed item is reopened with `assign`.
         */
        post: operations["doneTriageItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/threads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List conversation threads per client group
         * @description Threads grouped by client group, each tagged with the entities it is about, latest message first. `q` is a whole subject, matched (case ignored) through a keyed index: subjects are sealed at rest, so there is no partial match, and message bodies are never searched. `sort` also takes `lastMessageAt`. Threads are created by inbound mail, by the first outbound e-mail and by the first chat message; there is no create operation.
         */
        get: operations["listThreads"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/threads/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a thread */
        get: operations["getThread"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Edit a thread
         * @description Change the entity tags or the subject. Moving a thread to another client group is `file` on its triage item.
         */
        patch: operations["updateThread"];
        trace?: never;
    };
    "/v1/threads/{id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a thread read for the caller
         * @description Flag `firm.thread_states` (404 while off). Sets the caller's own read marker to now: every message so far is read for them, and for no other member. Safe to repeat.
         */
        post: operations["markThreadRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/threads/{id}/unread": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a thread unread for the caller
         * @description Flag `firm.thread_states` (404 while off). Takes the caller's read marker away: every incoming message of the thread counts as unread for them again. Safe to repeat.
         */
        post: operations["markThreadUnread"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/threads/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a thread to another status
         * @description `open` and `archived` switch both ways.
         */
        post: operations["transitionThread"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/threads/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * History of a thread
         * @description Lines name the changed fields; message bodies and subjects are never repeated.
         */
        get: operations["getThreadHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/messages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List the messages of a thread
         * @description Oldest first, the messages of `thread`, or the chat of client group `client` (its open chat thread; an empty page
         *     before the first message). Name one of the two (else 400 `validation_failed` on `thread`). A thread the caller
         *     may not see is 404. Bodies are personal data: they are returned here and nowhere else (not in events, logs or
         *     history). Client chat and e-mail share the thread; `channel` tells them apart.
         */
        get: operations["listMessages"];
        put?: never;
        /**
         * Send a client chat message
         * @description A chat message in a thread (`threadId`), or in the chat thread of client group `clientId` (made on first use);
         *     one of the two. A firm member writes to the client (the message is `sent`); a client's portal contact (token
         *     `ws_roles: [contact]`) writes to the firm in their own client's chat (the message is `received`, counts as
         *     unread for the firm and raises `conversation.message.received.v1` with channel `chat`). A thread that is not
         *     filed to a client group takes no chat (400 `no_client` on `threadId`); a thread or client the caller may not
         *     see is 400 `not_found` on the field. A message to an archived thread reopens it. E-mail goes through
         *     `/v1/mail`, not here.
         */
        post: operations["sendChatMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/messages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read one message */
        get: operations["getMessage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/messages/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a message read or unread
         * @description Only `received` and `read` switch; sent messages do not change. Messages are never edited or deleted here: they go with the client file.
         */
        post: operations["transitionMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List firm e-mails to clients
         * @description The firm's own correspondence. Reading needs `mail.read`, writing and sending need `mail.send`. `q` is a whole subject (case ignored), matched through a keyed index: subjects are sealed, so there is no partial match. `assignee` is the author. Newest first by default.
         */
        get: operations["listMail"];
        put?: never;
        /**
         * Create an e-mail
         * @description Creates a draft. With `templateId` (a live template, else 400 `not_found` / `not_live`) a `subject` or `body` left out comes from the template with `{{client}}` and `{{entity}}` filled from practice-service (the caller's token forwarded); every other placeholder stays for the author, and a mail with a placeholder left is not sent (`placeholder_left`). The client group is decided with `mail.send` (a hidden restricted one is 400 `not_found` on `clientId`); a reply's `threadId` is a thread of the same client group (`not_thread_client`). Nothing is sent until `send`.
         */
        post: operations["createMail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read an e-mail */
        get: operations["getMail"];
        put?: never;
        post?: never;
        /**
         * Delete an e-mail
         * @description Deletes a draft or cancels a scheduled e-mail. A sent e-mail cannot be deleted (409 `record_locked`, `mail_sent`).
         */
        delete: operations["deleteMail"];
        options?: never;
        head?: never;
        /**
         * Edit an e-mail
         * @description Edit a draft or scheduled e-mail; `clientId` and `templateId` never change (`immutable`). After sending the record is locked (409 `record_locked`, lock reason `mail_sent`).
         */
        patch: operations["updateMail"];
        trace?: never;
    };
    "/v1/mail/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move an e-mail to another status
         * @description For the states the provider reports, also while locked: `sent` to `opened` (`open`), `sent` or `opened` to `replied` (`reply`) or `bounced` (`bounce`), and `bounced` back to `sent` (`resend`, which sends the mail again). Provider events do not drive them yet. Sending a draft is `send`. A mail in `send_check` (claimed for sending, outcome not recorded) is settled by a member: `confirm_sent` (it went out) or `confirm_not_sent` (back to `draft`; 409 `send_in_progress` while the hand-over may still be running, 409 `send_accepted` once the mail server took it).
         */
        post: operations["transitionMail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * History of an e-mail
         * @description Lines name the changed fields; message bodies and subjects are never repeated.
         */
        get: operations["getMailHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail/{id}/send": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Send an e-mail now or at a time
         * @description Moves `draft` (or `scheduled`) to `sent`, or to `scheduled` when `sendAt` is set (later than now, else 400 `not_in_future` on `sendAt`; a scheduled mail is sent by the service when its time comes, as the system, and goes back to `draft` with the reason as the history note when it can no longer go out). The service sends through the firm's own mailbox of `data.mailboxId`: this is the approved exception to the rule that notification-service sends all e-mail. A mail goes out only with a live mailbox and no placeholder left (400 naming `mailboxId` `required` / `not_found` / `not_live`, or `subject` / `body` `placeholder_left`); when the mail server refuses, the mail stays as it was (503 `mail_unavailable`). The mail is claimed (status `send_check`, committed) before it is handed to the mail server, so a failure after the server accepted it never sends it twice: a mail in `send_check` is not sent again by `send` or by the sweep (409 `send_needs_check`; a repeated `send` only finishes a mail the server accepted) until a member settles it with `confirm_sent` or `confirm_not_sent` (see the transitions). The record is locked with `mail_sent` once sent; a reply (`threadId`) also lands in its thread as a `sent` e-mail message.
         */
        post: operations["sendMail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List message templates and snippets
         * @description Every member reads templates (`firm.read`) because every member writes e-mail; only `firm.manage` changes them. A snippet is a short reusable text; a template is a whole message with a subject. `q` matches part of the name; sorted by name by default.
         */
        get: operations["listTemplates"];
        put?: never;
        /**
         * Create a template or snippet
         * @description Creates a draft template or snippet. Placeholders are `{{client}}`, `{{entity}}`, `{{deadline}}` and similar names; the server lists them in `variables`. A snippet has no subject (400 `not_allowed`). The body holds no client data, so templates are not sealed.
         */
        post: operations["createTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read a template or snippet */
        get: operations["getTemplate"];
        put?: never;
        post?: never;
        /**
         * Delete a template or snippet
         * @description Deletes a draft. A published template is archived instead (409 `delete_not_allowed`, reason `published`).
         */
        delete: operations["deleteTemplate"];
        options?: never;
        head?: never;
        /**
         * Edit a template or snippet
         * @description Edit text or category. A published template stays editable; mail already made from it is unchanged.
         */
        patch: operations["updateTemplate"];
        trace?: never;
    };
    "/v1/templates/{id}/transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move a template or snippet to another status
         * @description `draft` to `live` publishes to the firm; `live` and `archived` switch both ways.
         */
        post: operations["transitionTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/templates/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * History of a template or snippet
         * @description Lines name the changed fields; message bodies and subjects are never repeated.
         */
        get: operations["getTemplateHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/inbox/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's inbox settings
         * @description The hours a first reply to a new item may take (AF37, flag `firm.inbox_tools`). 404 while the flag is off, which is how the app learns the inbox tools are off.
         */
        get: operations["getInboxSettings"];
        /**
         * Set the first-reply time
         * @description Sets `firstReplyHours` (1 to 720) or clears it with null. Overdue is computed when an item is read: its creation time plus these hours, while it is `new` or `assigned` with no reply of a member in its thread. Snoozed, waiting and done items are never overdue.
         */
        put: operations["putInboxSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The firm's e-mail address and domain
         * @description AF14, flag `firm.mail` (404 while it is off, which is how the app learns it is off). `configured` is false until a
         *     partner sets the address. `address` (`<localPart>@<our mail domain>`) is where clients and the firm's forwarding
         *     send mail; `fromAddress` is what replies go out from (the custom domain's once it is `verified`). `records` are the
         *     DNS records the firm adds at its domain's provider: SPF (TXT), DKIM (a CNAME to our signing host: the provider
         *     keeps the key, never this service) and DMARC (TXT), each with what the last check found.
         */
        get: operations["getFirmMailSettings"];
        /**
         * Set the firm's e-mail address and domain
         * @description Sets the local part (unique across firms: 409 `duplicate`), the sender name (the firm's), the mailbox incoming mail
         *     lands in (400 `mailboxId` `not_found` when not the firm's) and optionally a custom domain with its local part. A
         *     new or changed domain (or local part) is `pending` with a new DKIM selector until `verify` finds its records.
         */
        put: operations["putFirmMailSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/mail-settings/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Check the custom domain's DNS records
         * @description Looks up the SPF, DKIM and DMARC records of the custom domain and keeps the result: `verified` when all three are
         *     found, else `failed` (the firm fixes them and checks again). 400 `customDomain` `required` without a domain; 404
         *     before the address is set.
         */
        post: operations["verifyFirmMailDomain"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/comments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The comment thread of a record
         * @description Oldest first, for the record named by `record`, a reference such as `work:job:{id}`. Mentions are returned as member ids; the BFF resolves names.
         *     The service asks the owning service whether the caller may read that record (its own read route, with the
         *     caller's token) and answers 404 when not; 503 `record_owner_unavailable` when the owner cannot be asked.
         *     Deleted comments stay as lines with an empty `body` and `deletedAt`.
         */
        get: operations["listComments"];
        put?: never;
        /**
         * Comment on a record, mentioning colleagues
         * @description Every `@mention` must be an active member of the firm and, on a restricted client's record, one assigned to that client (else 400 `mention_not_allowed`, with the refused `mentions[i]` in `errors`). Each mentioned member other than the author is notified through the command `notify.requested` (event key `conversation.mention`, refs `commentId` and `record`; ids only) for notification-service. The comment text is personal data and stays out of events and logs. 404 when the caller cannot read the record.
         */
        post: operations["createComment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/comments/{id}": {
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
         * Delete own comment
         * @description The author, or a member with `firm.manage`, deletes it. The text is erased and a "comment deleted" line stays.
         */
        delete: operations["deleteComment"];
        options?: never;
        head?: never;
        /**
         * Edit own comment
         * @description Only the author edits a comment (others get 403 `permission_missing`); `record` does not change. `editedAt` is set. Members newly mentioned are notified as on create. A deleted comment is 404.
         */
        patch: operations["updateComment"];
        trace?: never;
    };
    "/v1/feedback/prompt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The rating the portal contact is asked for now
         * @description For a portal contact, behind the flag `firm.feedback` (off: 404). `pending` is the one unanswered request shown today:
         *     at most one prompt per contact per day (the same one when asked again the same day; none once it is answered or
         *     after the 14 days a request stays open). `recent` is the latest answer still open to change (7 days after it was
         *     first given). A request is made for each contact of the client group when a job is filed, and when a firm member
         *     writes in the client's chat (at most one unanswered reply request a day); never sent as e-mail.
         */
        get: operations["getFeedbackPrompt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/away": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Whether the client's lead is away today
         * @description Behind the flag `firm.absence_cover` (off for the firm: `away` is false). `away` is true while the lead of client
         *     group `client` (practice-service's assignment) has an absence running today (Europe/Sofia); `memberId` is the lead's
         *     account id, `until` the last day away and `coverId` who replies (absent when nobody covers). A portal contact
         *     reads it for their own client; a member with `mail.read`. Ids and a date only: the portal shows a first name when
         *     the client screens have one.
         */
        get: operations["getAway"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/chat/state": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The caller's unread count and "seen" time in a client's chat
         * @description Live chat (AF15), flag `firm.live_chat` (404 while off). The chat of client group `client` as the caller sees it:
         *     `threadId` (null before the first message), `unread` (the other side's messages after the caller's own read
         *     marker: a member counts the client's messages, a portal contact the firm's), `readByOtherAt` (when the other
         *     side last read the chat: any contact of the client for a member, any member for a contact; null when never) and
         *     `lastMessageAt`. Ids, a count and times only.
         */
        get: operations["getChatState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/chat/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark a client's chat read for the caller
         * @description Live chat (AF15), flag `firm.live_chat` (404 while off). Moves the caller's own read marker of the chat of client
         *     group `client` to now (a marker only moves forward; safe to repeat) and raises `conversation.chat.read.v1` (thread,
         *     client, the reader's side `member` or `contact`, the time) so the other side's screens show "seen". Before the
         *     first message there is nothing to read: the answer has `threadId` null and no event is raised. Writing a message
         *     also moves the writer's marker.
         */
        post: operations["markChatRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/hand-back": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * What the cover took of my inbox while I was away
         * @description Behind the flag `firm.absence_cover` (off for the firm: `summary` is null). For the caller's own latest absence that
         *     ended within 14 days: the triage items the cover took for them (`coveredFor` the caller: items woken by the sweep,
         *     a contact's chat message while they were away and mail in a thread filed to their client), as ids and counts only.
         *     `summary` is null when there was no such absence.
         */
        get: operations["getConversationHandBack"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/feedback/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Rate a filed job or a firm reply (1 to 5), or change the rating
         * @description Only the contact the request was made for (another is 404). The score may be changed, with the comment, for 7 days
         *     after it was first given (409 `feedback_closed` after). A new or changed score is announced as
         *     `conversation.feedback.rated.v1` (ids and the score, never the comment). The comment is sealed at rest.
         */
        put: operations["rateFeedback"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/inbound/raw": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Raw inbound e-mail from the mail relay (webhook)
         * @description AF14, flag `firm.mail`. The relay posts each message for a firm address as it arrived (RFC 5322). Before the body
         *     is read: its size (413 above the configured limit, 25 MiB by default) and the relay's signature over `X-Timestamp`,
         *     a dot and the raw body under the provider secret, with the time within five minutes (401 `invalid_signature`).
         *     The message is parsed with limits (parts, nesting; attachments past the count or size limit are skipped and
         *     counted) and routed by its recipients: a reply address `<slug>+r-<token>@<domain>` names the firm and thread,
         *     `<slug>@<domain>` the firm, a verified custom domain its firm (404 when none, or when the firm's `firm.mail` or
         *     `firm.conversation` is off). A repeat Message-ID answers 202 and creates nothing. The thread is the one its
         *     `In-Reply-To` or `References` were seen in, else the reply address's, else a new one, whose sender is matched to
         *     a client contact (practice-service): a match files it, an unknown sender makes an unfiled triage item.
         *     Attachments go to document-service's firm files first where that route is configured (503
         *     `attachments_unavailable` when it is down: send again; nothing is filed twice) and only their ids, types and
         *     sizes are kept; until document-service takes e-mail attachments (a later item) they are kept as type and size
         *     only, marked `not_filed`. The body is never logged.
         */
        post: operations["receiveRawInboundMail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/inbound/delivery-events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Delivery events of sent firm e-mail from the mail provider (webhook)
         * @description AX08, flag `firm.mail`. The provider reports what became of the firm's sent mail, in our own provider-neutral
         *     shape (`DeliveryEventBatch`; a vendor's format is mapped to it by its adapter). Authenticated exactly like the
         *     inbound webhook but under its own secret (`CONVERSATION_DELIVERY_SECRET`): before the body is read, its size (413
         *     above the configured limit, 64 KiB by default), the HMAC-SHA256 over `X-Timestamp`, a dot and the raw body, and
         *     the time within five minutes (401 `invalid_signature`). Each event finds its mail by `messageId`, the id the mail
         *     sender answered at send time (SMTP: the `Message-ID` `<mail id@domain>`); an unknown id, a firm with `firm.mail`
         *     off, a repeated `eventId` and an event the precedence rule ignores all answer 202 and change nothing, so the
         *     answer never tells whether an id exists. `delivered` stamps `deliveredAt` (never on a bounced mail); `opened`,
         *     `bounced` and an inbound reply move the mail only by its state machine (sent → opened, sent/opened → bounced or
         *     replied), so a late event never undoes a later state. Only the status, the time and the bounce class are kept,
         *     never a diagnostic text. A `hard` bounce makes a `new` triage item naming the mail (`mailId`); nothing is resent.
         *     `opened` is taken only where the environment allows it (`CONVERSATION_DELIVERY_ACCEPT_OPENED`); the service adds
         *     no tracking to outgoing mail. Nothing of an event is logged.
         */
        post: operations["receiveDeliveryEvents"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/inbound/{mailboxToken}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Inbound e-mail from the mail provider (webhook)
         * @description The provider posts each message sent to a mailbox's inbound address. Before anything of the body is read: its
         *     size (413 above the configured limit, 1 MiB by default), the provider's signature (an HMAC-SHA256 under the
         *     provider secret from the service's configuration, over `X-Timestamp`, a dot and the raw body, so the time
         *     cannot be replayed with another body) and the time (more than five minutes off is refused); both are 401
         *     `invalid_signature`. Then the path token identifies the mailbox (404 when unknown or revoked, or when the
         *     firm's `firm.conversation` is off). A repeat of the same `messageId` answers 202 and creates nothing; so does
         *     any message to a `paused` mailbox. A good message creates or extends a thread (by `inReplyTo`), stores the
         *     body, subject and addresses sealed (AES-GCM) and creates a triage item (`new`); the first message of a
         *     `setup` or `testing` mailbox makes it `live`. The events `message.received` and `triage.item_created` carry
         *     ids only. Attachments are kept as the provider's references (document-service takes them later). The body is
         *     never logged.
         */
        post: operations["receiveInboundMail"];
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
        /** Which build is running (public) */
        get: operations["version"];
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
         * @description Every record type of this service with its statuses (the one a record starts in first; `terminal` when no move leaves it) and its moves as the service enforces them: the state machine of `/transitions` and the moves the service makes itself (a client's answer, a payment, an event), the latter with `automatic` naming what makes them. Read from the code, the same for every firm; any member of the active firm may read it. The BFF's Workflows page reads it instead of keeping its own list.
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
             * @example job
             */
            type: string;
            /** @example waiting */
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
            /** @example approve */
            key: string;
            from: string[];
            to: string;
            /**
             * @description The catalogue key the move needs
             * @example job.review
             */
            permission: string;
            /** @description The input fields the move asks for */
            input: string[];
            /**
             * @description Set when only the service makes the move, naming what makes it (an event key, a sweep, a received item); a member is never offered it
             * @example billing.firm_invoice.issued.v1
             */
            automatic?: string;
        };
        VersionInfo: {
            /** @example practice-service */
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
        LockReason: "invoice_issued" | "proposal_sent" | "proposal_signed" | "job_filed" | "mail_sent" | "timesheet_submitted" | "client_former" | "file_booked";
        /** @description A 409 */
        ConflictProblem: components["schemas"]["Problem"] & {
            /** @enum {string} */
            code?: "record_changed" | "record_locked" | "transition_not_allowed" | "delete_not_allowed" | "duplicate" | "send_needs_check" | "send_in_progress" | "send_accepted";
            lockReason?: components["schemas"]["LockReason"];
            /** @description Why a delete is not allowed (`has_invoices`, `has_filed_jobs`, ...) */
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
        BulkRequest: {
            ids: string[];
            /** @description An action key (`assign`, `approve`, `archive`) */
            action: string;
            input?: {
                [key: string]: unknown;
            };
        };
        BulkResult: {
            results: {
                /** Format: uuid */
                id: string;
                ok: boolean;
                /** @description The error code when not ok */
                code?: string;
            }[];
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
        /**
         * @description Reference to a record of any service: `<service>:<type>:<uuid>`
         * @example work:job:7f0c1d2e-3a4b-4c5d-8e6f-0a1b2c3d4e5f
         */
        RecordRef: string;
        /** @description AF14: the firm address and its optional custom domain. Lower case. */
        FirmMailSettingsInput: {
            /** @example example-firm */
            localPart: string;
            /**
             * @description The firm's name as the sender; never a person's
             * @example Example Firm
             */
            displayName: string;
            /**
             * Format: uuid
             * @description The mailbox incoming mail lands in
             */
            mailboxId?: string | null;
            /** @example example.test */
            customDomain?: string | null;
            /** @example office */
            customLocalPart?: string | null;
        };
        DomainRecord: {
            /** @enum {string} */
            purpose: "spf" | "dkim" | "dmarc";
            /** @enum {string} */
            type: "TXT" | "CNAME";
            name: string;
            value: string;
            /** @description What the last check found; null before any check */
            found: boolean | null;
        };
        FirmMailSettings: {
            configured: boolean;
            localPart?: string | null;
            displayName?: string | null;
            /** @description Where mail to the firm goes: `<localPart>@<our mail domain>` */
            address?: string | null;
            /** @description What replies go out from: the custom domain's once verified */
            fromAddress?: string | null;
            /** Format: uuid */
            mailboxId?: string | null;
            customDomain?: string | null;
            customLocalPart?: string | null;
            /** @enum {string} */
            domainStatus: "none" | "pending" | "verified" | "failed";
            records: components["schemas"]["DomainRecord"][];
            /** Format: date-time */
            checkedAt?: string | null;
            /** Format: date-time */
            verifiedAt?: string | null;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        /** @description A file held by document-service (the bytes never pass through this service) */
        AttachmentRef: {
            /** Format: uuid */
            documentId: string;
            /** @example application/pdf */
            mimeType?: string;
            sizeBytes?: number;
        };
        MailboxData: {
            /**
             * Format: email
             * @example office@example.test
             */
            address: string;
            /** @enum {string} */
            kind: "shared" | "personal";
            /**
             * Format: uuid
             * @description Member who owns a personal mailbox, or looks after a shared one
             */
            ownerId?: string;
            /**
             * @description How mail arrives; forwarding uses the inbound address
             * @enum {string}
             */
            method: "forwarding" | "microsoft365";
            /** @description Per-mailbox inbound address (`in+<token>@<inbound domain>`); read-only; its secret token is shown once, in the response to create, and masked afterwards (a retry of the create answers the masked address) */
            inboundAddress?: string;
            /** Format: date-time */
            lastReceivedAt?: string;
        };
        TriageItemData: {
            /** Format: uuid */
            mailboxId?: string;
            /** Format: uuid */
            threadId?: string;
            /** Format: uuid */
            messageId?: string;
            /**
             * Format: email
             * @example anna@example.test
             */
            fromAddress?: string;
            /** @description Personal data, sealed at rest; the inbound subject as received */
            subject?: string;
            /** Format: date-time */
            receivedAt?: string;
            attachmentCount?: number;
            /** Format: uuid */
            clientId?: string | null;
            /** Format: uuid */
            entityId?: string | null;
            /** Format: uuid */
            assigneeId?: string | null;
            /**
             * Format: uuid
             * @description Account id of the member who was away when the system gave the item to their cover (AF05). Set by the service only, and kept when the item is reassigned later; left out when nobody was covered
             */
            readonly coveredFor?: string;
            /** Format: date-time */
            snoozedUntil?: string | null;
            /**
             * Format: date-time
             * @description When a member first answered the item's thread (AF37); set by the service
             */
            readonly firstReplyAt?: string;
            /**
             * Format: date-time
             * @description Computed when read: creation time plus the firm's first-reply hours; left out while the inbox tools are off or no time is set
             */
            readonly firstReplyDueAt?: string;
            /** @description Computed when read: past `firstReplyDueAt` with no reply, while `new` or `assigned` */
            readonly overdue?: boolean;
            /** @enum {string|null} */
            resolution?: "replied" | "task" | "filed" | "archived" | null;
            /**
             * Format: uuid
             * @description The work-service task made by `to-task`
             */
            taskId?: string | null;
            /** @description Personal data, sealed at rest: the title given to `to-task`; the task itself holds a reference back (`sourceRef`), never this text */
            taskTitle?: string | null;
            /**
             * @description Set by `priority` (AX08); `normal` for a new item
             * @enum {string}
             */
            priority?: "normal" | "urgent";
            /**
             * Format: uuid
             * @description AX08: the firm e-mail that bounced hard; the item asks a member to correct the address and resend (nothing is resent by itself). Set by the service only
             */
            readonly mailId?: string;
        };
        AssignInput: {
            /** Format: uuid */
            assigneeId: string;
        };
        SnoozeInput: {
            /** Format: date-time */
            until: string;
        };
        FileInput: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string;
            /** @default false */
            saveAttachments: boolean;
        };
        PriorityInput: {
            /** @enum {string} */
            priority: "normal" | "urgent";
        };
        ToTaskInput: {
            title?: string;
            /** Format: uuid */
            assigneeId?: string;
            /** Format: date */
            due?: string;
        };
        DoneInput: {
            /** @enum {string} */
            resolution: "replied" | "task" | "filed" | "archived";
        };
        ThreadData: {
            /** Format: uuid */
            clientId?: string | null;
            entityIds?: string[];
            /** @description Personal data, sealed at rest; an e-mail thread starts with the inbound subject as received */
            subject?: string;
            /** @enum {string} */
            channel?: "email" | "chat";
            messageCount?: number;
            /** Format: date-time */
            lastMessageAt?: string;
            unreadCount?: number;
            /** @description Attachments filed without a client that could not yet be moved to the thread client (AF14a); filing the thread again retries. Read-only, absent when none. */
            attachmentsPending?: number;
            /**
             * @description Flag `firm.thread_states` (AF13). Who wrote last: `in` the client or an outside sender, `out` the firm. Read-only.
             * @enum {string}
             */
            lastDirection?: "in" | "out";
            /**
             * Format: date-time
             * @description Flag `firm.thread_states`. When the unanswered run of the client began; absent once the firm answered. Read-only.
             */
            waitingSince?: string;
            /**
             * @description Flag `firm.thread_states`, computed when read. `us`: the firm owes the next answer; `client`: the client does. Absent on an archived thread. Read-only.
             * @enum {string}
             */
            waiting?: "us" | "client";
            /**
             * Format: date-time
             * @description Flag `firm.thread_states`. `waitingSince` plus the firm first-reply hours (AF37), while `waiting` is `us`. Read-only.
             */
            replyDueAt?: string;
            /** @description Flag `firm.thread_states`. `replyDueAt` has passed. Read-only. */
            overdue?: boolean;
            /** @description Flag `firm.thread_states`. Incoming messages after the caller own read marker. Read-only. */
            unreadForMe?: number;
        };
        MessageData: {
            /**
             * Format: uuid
             * @description The thread; on a new chat message, this or `clientId`
             */
            threadId?: string;
            /**
             * Format: uuid
             * @description Write-only: on a new chat message instead of `threadId`, the client group whose chat thread it goes to (made on first use)
             */
            clientId?: string;
            /**
             * @description Read-only
             * @enum {string}
             */
            direction?: "in" | "out";
            /**
             * @description Read-only
             * @enum {string}
             */
            channel?: "email" | "chat";
            /**
             * @description Read-only
             * @enum {string}
             */
            authorKind?: "member" | "contact" | "external";
            /** @description Member or contact id; read-only */
            authorId?: string;
            /** @description Personal data; never in events or logs */
            body: string;
            attachments?: components["schemas"]["AttachmentRef"][];
            /**
             * Format: date-time
             * @description Read-only
             */
            sentAt?: string;
            /**
             * @description AF58, flag `portal.return_documents` (off: ignored on write, never returned): the record a chat message asks about ("Ask about this"), `<service>:<kind>:<uuid>`. Only the format and the kind are checked (allow-list: `work:request_item`); a malformed or unknown kind is 400 `validation_failed` on `about`. Not in events.
             * @example work:request_item:3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b
             */
            about?: string;
        };
        /** @description Recipients, subject and body are personal data: sealed at rest, never in events, logs or history lines. `subject` and `body` are required unless a `templateId` gives them. */
        MailData: {
            /** Format: uuid */
            clientId: string;
            /** Format: uuid */
            entityId?: string | null;
            /**
             * Format: uuid
             * @description Set when this is a reply
             */
            threadId?: string | null;
            /**
             * Format: uuid
             * @description The firm mailbox it is sent from
             */
            mailboxId?: string;
            /** Format: uuid */
            templateId?: string | null;
            to: string[];
            cc?: string[];
            subject?: string;
            /** @description Personal data; never in events or logs */
            body?: string;
            /** @description Kept as references; not attached to the sent mail yet (fetching the bytes from document-service is a later item) */
            attachments?: components["schemas"]["AttachmentRef"][];
            /** @description Member who wrote it (account id); read-only */
            authorId?: string;
            /**
             * Format: date-time
             * @description When a scheduled mail goes out; read-only, set by `send`
             */
            sendAt?: string | null;
            /**
             * Format: date-time
             * @description Read-only
             */
            sentAt?: string | null;
            /**
             * Format: date-time
             * @description AX08: when the provider reported it delivered (flag `firm.mail`); cleared by `resend`
             */
            readonly deliveredAt?: string;
            /**
             * Format: date-time
             * @description AX08: when the provider reported it opened, where the environment takes opens; cleared by `resend`
             */
            readonly openedAt?: string;
            /**
             * Format: date-time
             * @description AX08: when the provider reported the bounce; cleared by `resend`
             */
            readonly bouncedAt?: string;
            /**
             * @description AX08: the coarse class of the bounce, never the provider diagnostic text; cleared by `resend`
             * @enum {string}
             */
            readonly bounceClass?: "hard" | "soft" | "blocked";
        };
        SendInput: {
            /**
             * Format: date-time
             * @description Later than now; leave out to send now
             */
            sendAt?: string;
        };
        TemplateData: {
            /** @enum {string} */
            kind: "template" | "snippet";
            /**
             * @description Open list: mail, request, nra-letter, proposal, invoice
             * @example mail
             */
            category?: string;
            /** @example Document reminder */
            name: string;
            /** @description Templates only */
            subject?: string;
            /** @example Hello {{client}}, please send {{documents}} by {{deadline}}. */
            body: string;
            /** @enum {string} */
            language?: "bg" | "en";
            /** @description The placeholders of subject and body, in order of first use; read-only */
            variables?: string[];
        };
        CommentInput: {
            record?: components["schemas"]["RecordRef"];
            /** @description Personal data; never in events or logs */
            body: string;
            /** @description Member ids mentioned in the text */
            mentions?: string[];
        };
        Comment: {
            /** Format: uuid */
            id: string;
            record: components["schemas"]["RecordRef"];
            /** Format: uuid */
            authorId: string;
            body: string;
            mentions: string[];
            /** @description The comment's version (`ETag` and `If-Match` of edit and delete) */
            version?: number;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            editedAt?: string | null;
            /**
             * Format: date-time
             * @description Set when the comment was deleted; its `body` is then empty
             */
            deletedAt?: string | null;
        };
        CommentPage: {
            items: components["schemas"]["Comment"][];
            nextCursor: string | null;
        };
        /** @description AX08: provider delivery events in our own provider-neutral shape (a vendor adapter maps its format to it). Ids, codes and times only */
        DeliveryEventBatch: {
            events: components["schemas"]["DeliveryEvent"][];
        };
        DeliveryEvent: {
            /** @description The provider id of the event; a repeat changes nothing */
            eventId: string;
            /** @description The id the mail sender answered when the mail was sent (SMTP: its `Message-ID`) */
            messageId: string;
            /** @enum {string} */
            type: "delivered" | "bounced" | "opened";
            /** Format: date-time */
            occurredAt: string;
            /**
             * @description Required for `bounced`: `hard` the address takes no mail, `soft` a passing failure, `blocked` refused by policy. No diagnostic text is taken
             * @enum {string}
             */
            bounceClass?: "hard" | "soft" | "blocked";
        };
        /** @description The provider's parsed message (field names are mapped by the provider adapter) */
        InboundMail: {
            /** @description The provider's id; makes the call idempotent */
            messageId: string;
            inReplyTo?: string;
            /**
             * Format: email
             * @example sender@example.test
             */
            from: string;
            to: string[];
            subject?: string;
            text?: string;
            /** Format: date-time */
            receivedAt: string;
            attachments?: {
                /** @description Where the provider holds the bytes for a short time */
                contentRef: string;
                mimeType?: string;
                sizeBytes?: number;
            }[];
        };
        /** @description A mailbox record */
        Mailbox: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["MailboxData"];
            status?: {
                /** @enum {unknown} */
                key?: "setup" | "testing" | "live" | "paused";
            };
        };
        /** @description A triage item record */
        TriageItem: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["TriageItemData"];
            status?: {
                /** @enum {unknown} */
                key?: "new" | "assigned" | "waiting" | "snoozed" | "done";
            };
        };
        InboxSettings: {
            /** @description Hours a first reply may take; null: no first-reply time */
            firstReplyHours: number | null;
        };
        /** @description A thread record */
        Thread: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["ThreadData"];
            status?: {
                /** @enum {unknown} */
                key?: "open" | "archived";
            };
        };
        FeedbackInput: {
            score: number;
            /** @description Optional; personal data, sealed at rest and never in an event */
            comment?: string;
        };
        /** @description One request for a rating and its answer (AF43) */
        Feedback: {
            /** Format: uuid */
            id: string;
            /**
             * @description A filed job, or a firm member's reply in the client chat
             * @enum {string}
             */
            kind: "job" | "message";
            /**
             * Format: uuid
             * @description The job or the message
             */
            subjectId: string;
            /** Format: uuid */
            clientId: string;
            /** Format: date-time */
            requestedAt: string;
            /** @description Absent until rated */
            score?: number;
            /** @description The contact's own comment, when there is one */
            comment?: string;
            /**
             * Format: date-time
             * @description Seven days after the first rating; absent until rated
             */
            changeableUntil?: string;
        };
        /** @description The caller's view of a client's chat (AF15). Ids, a count and times only. */
        ChatState: {
            /**
             * Format: uuid
             * @description The client's open chat thread; null before the first message
             */
            threadId: string | null;
            /** @description The other side's messages after the caller's own read marker */
            unread: number;
            /**
             * Format: date-time
             * @description When the other side last read the chat
             */
            readByOtherAt: string | null;
            /** Format: date-time */
            lastMessageAt: string | null;
        };
        AwayNotice: {
            away: boolean;
            /**
             * Format: uuid
             * @description The lead's account id
             */
            memberId?: string;
            /**
             * Format: uuid
             * @description Who replies while the lead is away
             */
            coverId?: string;
            /**
             * Format: date
             * @description The last day away
             */
            until?: string;
        };
        ConversationHandBack: {
            /** Format: date */
            from: string;
            /** Format: date */
            to: string;
            /** Format: uuid */
            coverId: string | null;
            triageItemIds: string[];
            threadIds: string[];
            itemsDone: number;
            itemsOpen: number;
        };
        ConversationHandBackResponse: {
            summary: components["schemas"]["ConversationHandBack"] | null;
        };
        FeedbackPrompt: {
            pending: components["schemas"]["Feedback"] | null;
            recent: components["schemas"]["Feedback"] | null;
        };
        /** @description A message record */
        Message: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["MessageData"];
            status?: {
                /** @enum {unknown} */
                key?: "received" | "read" | "sent";
            };
        };
        /** @description A firm e-mail record */
        Mail: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["MailData"];
            status?: {
                /** @enum {unknown} */
                key?: "draft" | "scheduled" | "send_check" | "sent" | "opened" | "replied" | "bounced";
            };
        };
        /** @description A template or snippet record */
        Template: components["schemas"]["RecordEnvelope"] & {
            data?: components["schemas"]["TemplateData"];
            status?: {
                /** @enum {unknown} */
                key?: "draft" | "live" | "archived";
            };
        };
    };
    responses: {
        /** @description `mail_unavailable`: the mail server did not take the e-mail, nothing changed; or `audit_unavailable` (contracts/events/audit.md). Try again shortly */
        MailUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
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
         *     `delete_not_allowed` (with `reason`), `duplicate`, `send_needs_check`, `send_in_progress` or `send_accepted` (the e-mail's claimed send, see `sendMail`)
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
    listMailboxes: {
        parameters: {
            query?: {
                /** @description Status key (`setup`, `testing`, `live`, `paused`) */
                status?: string;
                /** @description shared or personal */
                kind?: string;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of shared and personal mailboxes, with `counts` per status on the first page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createMailbox: {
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
                "application/json": components["schemas"]["MailboxData"];
            };
        };
        responses: {
            /** @description The new a mailbox */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mailbox"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getMailbox: {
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
            /** @description The a mailbox */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mailbox"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteMailbox: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateMailbox: {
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
                "application/merge-patch+json": components["schemas"]["MailboxData"];
            };
        };
        responses: {
            /** @description The a mailbox after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mailbox"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionMailbox: {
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
            /** @description The a mailbox after the move */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mailbox"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getMailboxHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of history lines */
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
            503: components["responses"]["MailUnavailable"];
        };
    };
    listTriageItems: {
        parameters: {
            query?: {
                /** @description Status key (`new`, `assigned`, `waiting`, `snoozed`, `done`; `waiting` only with the firm inbox tools, AF37) */
                status?: string;
                /** @description Member id */
                assignee?: string;
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
                entity?: string;
                /** @description Mailbox id */
                mailbox?: string;
                /** @description Account id of a member who was away: the items the system gave to their cover instead (`data.coveredFor`), so the returning member sees what was handled */
                coveredFor?: string;
                /** @description `true`: only new or assigned items with no first reply past the firm's first-reply time (AF37, flag `firm.inbox_tools`; an empty page while it is off or no time is set) */
                overdue?: boolean;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of triage items (inbound e-mail waiting for the firm), with `counts` per status on the first page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getTriageItem: {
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
            /** @description The a triage item */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getTriageItemHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of history lines */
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
            503: components["responses"]["MailUnavailable"];
        };
    };
    bulkTriageItems: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BulkRequest"];
            };
        };
        responses: {
            /** @description A result per id (partial success is normal) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BulkResult"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    assignTriageItem: {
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
                "application/json": components["schemas"]["AssignInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    waitTriageItem: {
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
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            428: components["responses"]["Problem"];
        };
    };
    snoozeTriageItem: {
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
                "application/json": components["schemas"]["SnoozeInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    fileTriageItem: {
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
                "application/json": components["schemas"]["FileInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    prioritiseTriageItem: {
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
                "application/json": components["schemas"]["PriorityInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    triageItemToTask: {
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
                "application/json": components["schemas"]["ToTaskInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    doneTriageItem: {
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
                "application/json": components["schemas"]["DoneInput"];
            };
        };
        responses: {
            /** @description The triage item after the command */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TriageItem"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    listThreads: {
        parameters: {
            query?: {
                /** @description Status key (`open`, `archived`) */
                status?: string;
                /** @description Client group id */
                client?: string;
                /** @description Entity id the thread is tagged with */
                entity?: string;
                /** @description email or chat */
                channel?: string;
                /** @description Flag `firm.thread_states` (404 while off). `us`: the client wrote last and the firm owes the answer; `client`: the firm wrote last. Open threads only. */
                waiting?: "us" | "client";
                /** @description Flag `firm.thread_states`. Only threads with an incoming message the caller has not read (their own marker). */
                unread?: boolean;
                /** @description Flag `firm.thread_states`. Only open threads the client has waited on past the firm's first-reply hours. */
                overdue?: boolean;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of conversation threads per client group, with `counts` per status on the first page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getThread: {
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
            /** @description The a thread */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Thread"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    updateThread: {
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
                "application/merge-patch+json": components["schemas"]["ThreadData"];
            };
        };
        responses: {
            /** @description The a thread after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Thread"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    markThreadRead: {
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
            /** @description The thread, with `unreadForMe` now 0 */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Thread"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    markThreadUnread: {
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
            /** @description The thread, with `unreadForMe` counting its incoming messages */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Thread"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    transitionThread: {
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
            /** @description The a thread after the move */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Thread"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getThreadHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of history lines */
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
            503: components["responses"]["MailUnavailable"];
        };
    };
    listMessages: {
        parameters: {
            query?: {
                /** @description Thread id */
                thread?: string;
                /** @description Client group id (its chat thread) */
                client?: string;
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of messages */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    sendChatMessage: {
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
                "application/json": components["schemas"]["MessageData"];
            };
        };
        responses: {
            /** @description The new message */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getMessage: {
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
            /** @description The message */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    transitionMessage: {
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
            /** @description The message after the move */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Message"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    listMail: {
        parameters: {
            query?: {
                /** @description Status key (`draft`, `scheduled`, `send_check`, `sent`, `opened`, `replied`, `bounced`) */
                status?: string;
                /** @description Client group id */
                client?: string;
                /** @description Entity id */
                entity?: string;
                /** @description Member id of the author */
                assignee?: string;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of firm e-mails to clients, with `counts` per status on the first page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    createMail: {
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
                "application/json": components["schemas"]["MailData"];
            };
        };
        responses: {
            /** @description The new an e-mail */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getMail: {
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
            /** @description The an e-mail */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mail"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    deleteMail: {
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
            503: components["responses"]["MailUnavailable"];
        };
    };
    updateMail: {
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
                "application/merge-patch+json": components["schemas"]["MailData"];
            };
        };
        responses: {
            /** @description The an e-mail after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    transitionMail: {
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
            /** @description The an e-mail after the move */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    getMailHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of history lines */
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
    sendMail: {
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
                "application/json": components["schemas"]["SendInput"];
            };
        };
        responses: {
            /** @description The e-mail after sending */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Mail"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["MailUnavailable"];
        };
    };
    listTemplates: {
        parameters: {
            query?: {
                /** @description Status key (`draft`, `live`, `archived`) */
                status?: string;
                /** @description template or snippet */
                kind?: string;
                /** @description Category such as `mail`, `request`, `nra-letter` */
                category?: string;
                /** @description Free text, matched against names and numbers (PostgreSQL full text with trigram) */
                q?: components["parameters"]["Query"];
                /** @description A field name, `-` in front for descending (`-due`) */
                sort?: components["parameters"]["Sort"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of message templates and snippets, with `counts` per status on the first page */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecordPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createTemplate: {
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
                "application/json": components["schemas"]["TemplateData"];
            };
        };
        responses: {
            /** @description The new a template or snippet */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTemplate: {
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
            /** @description The a template or snippet */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteTemplate: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateTemplate: {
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
                "application/merge-patch+json": components["schemas"]["TemplateData"];
            };
        };
        responses: {
            /** @description The a template or snippet after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    transitionTemplate: {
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
            /** @description The a template or snippet after the move */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Template"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getTemplateHistory: {
        parameters: {
            query?: {
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path: {
                id: components["parameters"]["RecordId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of history lines */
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
    getInboxSettings: {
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
                    "application/json": components["schemas"]["InboxSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    putInboxSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InboxSettings"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InboxSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    getFirmMailSettings: {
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
                    "application/json": components["schemas"]["FirmMailSettings"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    putFirmMailSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FirmMailSettingsInput"];
            };
        };
        responses: {
            /** @description The settings after the change */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmMailSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Problem"];
        };
    };
    verifyFirmMailDomain: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The settings with the check's result */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FirmMailSettings"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    listComments: {
        parameters: {
            query: {
                /** @description Record reference, service:type:id */
                record: components["schemas"]["RecordRef"];
                /** @description The `nextCursor` of the previous page (opaque) */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of comments */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CommentPage"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    createComment: {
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
                "application/json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description The new comment */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Comment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    deleteComment: {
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
            503: components["responses"]["AuditUnavailable"];
        };
    };
    updateComment: {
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
                "application/merge-patch+json": components["schemas"]["CommentInput"];
            };
        };
        responses: {
            /** @description The comment after the change */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Comment"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getFeedbackPrompt: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The prompt (both members may be null) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FeedbackPrompt"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getAway: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The notice */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AwayNotice"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getChatState: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's view of the chat */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    markChatRead: {
        parameters: {
            query: {
                /** @description Client group id */
                client: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The caller's view of the chat after the marker moved (`unread` 0) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChatState"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    getConversationHandBack: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The summary or null */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConversationHandBackResponse"];
                };
            };
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    rateFeedback: {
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
                "application/json": components["schemas"]["FeedbackInput"];
            };
        };
        responses: {
            /** @description The request with its answer */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Feedback"];
                };
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            503: components["responses"]["AuditUnavailable"];
        };
    };
    receiveRawInboundMail: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the provider secret, hex */
                "X-Signature": string;
                /** @description Relay time of sending (RFC 3339) */
                "X-Timestamp": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "message/rfc822": string;
            };
        };
        responses: {
            /** @description Accepted (or already received) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            404: components["responses"]["NotFound"];
            413: components["responses"]["Problem"];
            503: components["responses"]["Problem"];
        };
    };
    receiveDeliveryEvents: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the delivery secret, hex */
                "X-Signature": string;
                /** @description Provider time of sending (RFC 3339) */
                "X-Timestamp": string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DeliveryEventBatch"];
            };
        };
        responses: {
            /** @description Accepted: applied, a repeat, ignored by precedence, or naming a message not known here */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Problem"];
            401: components["responses"]["Problem"];
            413: components["responses"]["Problem"];
        };
    };
    receiveInboundMail: {
        parameters: {
            query?: never;
            header: {
                /** @description HMAC-SHA256 of `X-Timestamp`, a dot and the raw body under the provider secret, hex */
                "X-Signature": string;
                /** @description Provider time of sending (RFC 3339) */
                "X-Timestamp": string;
            };
            path: {
                /** @description Secret per-mailbox token from the inbound address */
                mailboxToken: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InboundMail"];
            };
        };
        responses: {
            /** @description Accepted (or already received) */
            202: {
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
}
