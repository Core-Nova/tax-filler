package bg.taxfiller.identity.config

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("taxfiller.identity")
data class IdentityProperties(
    val issuer: String,
    val audience: String,
    val publicBaseUrl: String,
    /** Secure flag of the session cookie; null (the default) means: on exactly when [issuer] is https. */
    val cookieSecure: Boolean? = null,
    /** NATS server the email command is published to. */
    val natsUrl: String = "nats://localhost:4222",
    /** Language of the emails identity-service asks for; accounts have no language setting yet. */
    val defaultLocale: String = "bg",
    val accessTokenMinutes: Long = 10,
    val refreshTokenHours: Long = 12,
    /** A rotated refresh token presented again within this time is refused without ending the session (refresh race). */
    val refreshReuseGrace: java.time.Duration = java.time.Duration.ofSeconds(10),
    val clients: Clients,
    val mfa: Mfa = Mfa(),
    val signing: Signing = Signing(),
    val sessions: Sessions = Sessions(),
    val devSeed: DevSeed = DevSeed(),
    val passwordReset: PasswordReset = PasswordReset(),
    val delegation: Delegation = Delegation(),
    val breakGlass: BreakGlass = BreakGlass(),
    val firms: Firms = Firms(),
    val managedClients: ManagedClients = ManagedClients(),
    val approvalLinks: ApprovalLinks = ApprovalLinks(),
    val google: Google = Google(),
    val flags: Flags = Flags(),
    val consents: Consents = Consents(),
    val legalNotices: LegalNotices = LegalNotices(),
    val inactiveAccount: InactiveAccount = InactiveAccount(),
    val unconfirmedAccount: UnconfirmedAccount = UnconfirmedAccount(),
    val signupLimits: SignupLimits = SignupLimits(),
    val selfSignup: SelfSignup = SelfSignup(),
) {
    /**
     * AF56: practice-service may read a verified sign-up from a firm's page for [readWindow] after the verification (it
     * retries within it); after that the read is 410 `gone` and the sweep, every [sweepInterval], drops the sealed name
     * and the news tick of a sign-up nobody took up. [sweepEnabled] (tests: as they need) switches the timer itself.
     */
    data class SelfSignup(
        val readWindow: java.time.Duration = java.time.Duration.ofHours(72),
        val sweepInterval: java.time.Duration = java.time.Duration.ofHours(1),
        val sweepEnabled: Boolean = true,
    )

    /**
     * AF56 (flag `portal.self_signup`): sign-ups (`POST /v1/users`) per typed address and per client address in the
     * window. Over either limit the answer is the same 202 and nothing is made or sent. Keys are hashes; unknown
     * addresses count like known ones.
     */
    data class SignupLimits(
        val perAddressLimit: Int = 3,
        val perIpLimit: Int = 20,
        val windowMinutes: Long = 60,
    )

    /**
     * V17: the inactivity purge. An account unused for [periodDays] is deleted, after an e-mail [warningDays] before; at
     * most [batchSize] warnings and deletions per run, every `interval` (application.yml), only with the flag
     * `privacy.inactivity_purge` on. Both day counts are proposals for the owner [730 and 30]. `enabled` (application.yml,
     * tests: false) switches the timer itself.
     */
    data class InactiveAccount(
        val periodDays: Long = 730,
        val warningDays: Long = 30,
        val batchSize: Int = 100,
    )

    /**
     * V49: an account whose address is not confirmed within [periodDays] (proposal for the owner, 30) is deleted, at most
     * [batchSize] per run, only with the flag `privacy.unconfirmed_purge` on. `interval` and `enabled` (application.yml,
     * tests: false) belong to the timer.
     */
    data class UnconfirmedAccount(
        val periodDays: Long = 30,
        val batchSize: Int = 100,
    )

    /**
     * V07: the `terms_changed` e-mail goes [leadDays] days before a material new version of the terms or the privacy notice
     * applies; the job reads [batchSize] accounts per query, every `interval` (application.yml), with the flag
     * `email.terms_changed` on. `enabled` (application.yml, tests: false) switches the timer itself.
     */
    data class LegalNotices(
        val leadDays: Long = 14,
        val batchSize: Int = 200,
    )

    /**
     * Consent purposes (D15), keyed by purpose (`terms`, `privacy`): the legal [Purpose.document] whose version is in
     * force (V05: the version comes from docs/legal/versions.yaml, the same one GET /v1/legal/{document} serves), whether
     * the service needs it and whether it can be withdrawn without deleting the account. A sign-up records every required
     * purpose at its version; an account whose newest decision on a required purpose is not the current version is told
     * so (`requiresAcceptance`). Only the purposes the legal documents define belong here (docs/legal).
     */
    data class Consents(
        val purposes: Map<String, Purpose> =
            mapOf(
                "terms" to Purpose(document = "terms"),
                "privacy" to Purpose(document = "privacy"),
            ),
    )

    /** A purpose names either a legal [document] (its version is read from there) or, without one, its own [version]. */
    data class Purpose(
        val document: String? = null,
        val version: String? = null,
        val required: Boolean = true,
        val withdrawable: Boolean = false,
    )

    data class Clients(
        val bff: Client,
        val mobile: Client,
        /** The admin panel's own client: only staff roles may sign in through it. */
        val admin: Client,
        /** Machine client of the BFF (client credentials, scope flags:read only). */
        val bffService: Client,
        /** Machine client of notification-service (client credentials, scope contact-points:read only). */
        val notificationService: Client,
        /**
         * Machine client of filing-service (client credentials): deadlines:read (tax-engine's deadlines, P06),
         * plan-performance:write (billing-service, V37) and documents:rules (tax-engine's document rules, AF58), one per token.
         */
        val filingService: Client = Client("taxfiller-filing-service"),
        /** Machine client of conversation-service (AF14, client credentials, scope contacts:match only: practice-service's sender match). */
        val conversationService: Client = Client("taxfiller-conversation-service"),
        /** Machine client of document-service (client credentials, scope flags:read only: admin-service's flag snapshot). */
        val documentService: Client = Client("taxfiller-document-service"),
        /** Machine client of practice-service (AF56, client credentials, scope signups:read only: a self sign-up from a firm's page). */
        val practiceService: Client = Client("taxfiller-practice-service"),
        /**
         * Machine client of work-service (client credentials): documents:required (filing-service's document list, AF58) and
         * deadlines:read (tax-engine's deadlines for a job made from an event, AF59) and filers:read (practice-service's filers
         * of an entity before a job is filed, AF33), one per token.
         */
        val workService: Client = Client("taxfiller-work-service"),
    )

    data class Client(
        val id: String,
        val secret: String? = null,
        val redirectUris: List<String> = emptyList(),
    )

    /**
     * Second factor settings. [encryptionKey] protects TOTP secrets at rest; the default is for development only. P07:
     * [keys] (`IDENTITY_MFA_KEYS`, `kid:base64key,...`, 32 bytes each) with [activeKey] seal new values with a key id,
     * so the key can be rotated; the passphrase then only opens values written before (until the re-seal job moved them).
     */
    data class Mfa(
        val encryptionKey: String = "dev-mfa-encryption-key",
        val keys: String = "",
        val activeKey: String = "",
        val issuerLabel: String = "TaxFiller",
        val maxFailedAttempts: Int = 5,
        val lockMinutes: Long = 5,
    )

    /**
     * Token signing keys (D08). [kek] encrypts the private keys in the database: base64 of 32 bytes (`IDENTITY_SIGNING_KEK`);
     * the default is public and refused behind https. Timings: a key signs for [rotationPeriod], its successor is published
     * [activationDelay] before it signs, and the replaced key stays published for [retireAfter] (must exceed the access token
     * lifetime, and the 30 minutes an id token lives). [checkInterval] is how often every replica looks at the table, [cacheTtl] how long it
     * trusts what it read. P07: [keks] (`IDENTITY_SIGNING_KEKS`, `kid:base64key,...`) with [activeKek] wrap new keys
     * with a KEK id, so the KEK can be rotated; [kek] then only opens keys wrapped before (until the re-seal job re-wrapped them).
     */
    data class Signing(
        val kek: String = DEV_SIGNING_KEK,
        val keks: String = "",
        val activeKek: String = "",
        val rotationPeriod: java.time.Duration = java.time.Duration.ofDays(30),
        val activationDelay: java.time.Duration = java.time.Duration.ofHours(1),
        val retireAfter: java.time.Duration = java.time.Duration.ofHours(2),
        val checkInterval: java.time.Duration = java.time.Duration.ofMinutes(5),
        val cacheTtl: java.time.Duration = java.time.Duration.ofSeconds(60),
        val schedulerEnabled: Boolean = true,
    ) {
        companion object {
            /** Public development KEK (base64 of 32 bytes). */
            const val DEV_SIGNING_KEK = "aWRlbnRpdHktZGV2LXNpZ25pbmcta2VrLUlOU0VDVVI="
        }
    }

    /** Housekeeping of the authorization store: expired authorizations and rotated refresh tokens are deleted every [purgeInterval]. */
    data class Sessions(
        val purgeInterval: java.time.Duration = java.time.Duration.ofHours(1),
        val purgeEnabled: Boolean = true,
        /** G17: how long a sign-in or re-authentication counts as recent for changing sign-in methods or the second factor. */
        val recentSignIn: java.time.Duration = java.time.Duration.ofMinutes(5),
    )

    /** Password reset (D12): how long a link lives and how many requests one address and one client address may make per window. */
    data class PasswordReset(
        val tokenMinutes: Long = 30,
        val perAddressLimit: Int = 3,
        val perIpLimit: Int = 10,
        val windowMinutes: Long = 60,
    )

    /**
     * Delegation (PV10): an invitation code works for [invitationDays] and once; a grant ends at most [maxGrantMonths]
     * after it is created, at the end of the chosen day in [zone]; an exchanged token lives [exchangeTokenMinutes];
     * the expiry job marks ended grants every [expiryInterval] (tests switch it off with [expiryEnabled]). The mail
     * links to the web app's [acceptPath] on `publicBaseUrl`. A grant may name only [countries] (ISO 3166-1 alpha-2, the
     * jurisdictions this environment serves, AC05; `IDENTITY_GRANT_COUNTRIES`, default `BG`).
     */
    data class Delegation(
        val invitationDays: Long = 7,
        val maxGrantMonths: Long = 15,
        val exchangeTokenMinutes: Long = 5,
        val expiryInterval: java.time.Duration = java.time.Duration.ofMinutes(5),
        val expiryEnabled: Boolean = true,
        val zone: String = "Europe/Sofia",
        val acceptPath: String = "/accountant/invitations/accept",
        val countries: List<String> = listOf("BG"),
    )

    /**
     * Break-glass (PV13): a request waits at most [approvalHours] for a second admin, an approval is opened within
     * [openHours], and the read-only token lives [tokenMinutes]. The user's mail links to [activityPath] on `publicBaseUrl`.
     */
    data class BreakGlass(
        val approvalHours: Long = 24,
        val openHours: Long = 4,
        val tokenMinutes: Long = 30,
        val activityPath: String = "/data-access",
    )

    /**
     * Managed clients (AC06): a claim link works for [claimDays] and points to [claimPath] on `publicBaseUrl`. The grant a
     * claim gives the workspace covers the tax years from [grantPastYears] before this year to this year (the limitation
     * period of a return, so every year the workspace may have filed) and the longest grant (`delegation.max-grant-months`).
     */
    data class ManagedClients(
        val claimDays: Long = 7,
        val claimPath: String = "/claim",
        val grantPastYears: Int = 5,
    )

    /**
     * Client approval by one-time link (AC07): a link works for [days] and points to [path]`/<token>` on `publicBaseUrl`;
     * the code mailed when it opens works for [codeMinutes], at most one every [codeInterval] and [maxCodes] per link;
     * [maxFailures] wrong codes lock the link. The approval token is for [audience] only (filing-service), lives
     * [tokenMinutes] and is never accepted by another service (their audience is `audience`).
     */
    data class ApprovalLinks(
        val days: Long = 7,
        val path: String = "/approve",
        val codeMinutes: Long = 10,
        val codeInterval: java.time.Duration = java.time.Duration.ofSeconds(60),
        val maxCodes: Int = 5,
        val maxFailures: Int = 5,
        val tokenMinutes: Long = 15,
        val audience: String = "taxfiller-approval-link",
    )

    /**
     * Firm tenancy (AX04): an invitation to join a firm, or its client portal, works for [invitationDays]; the mail links
     * to [acceptPath] or [portalAcceptPath] on `publicBaseUrl`. [consumerEnabled]: follow practice-service's portal
     * accesses (tests switch it off).
     */
    data class Firms(
        val invitationDays: Long = 7,
        val acceptPath: String = "/firm/invitations/accept",
        val portalAcceptPath: String = "/portal/invitations/accept",
        val consumerEnabled: Boolean = true,
    )

    /**
     * Sign in with Google (GS04, ADR 0002): identity-service is an OpenID Connect client of [issuer]. Without [clientId]
     * the Google paths do not exist; with the flag on and an https issuer a blank [clientSecret] stops the start. The
     * discovery document is read on first use (not at start), with [connectTimeout] and [readTimeout] on every call to
     * the provider. An interim state (link waiting for the password, sign-up waiting for the terms) lives [pendingMinutes]
     * in the session; a link ticket from the account page [linkTicketMinutes]. [termsUrl] and [privacyUrl] are linked from
     * the sign-up page (blank: `publicBaseUrl` + `/terms`, `/privacy`).
     */
    data class Google(
        val issuer: String = "https://accounts.google.com",
        val clientId: String = "",
        val clientSecret: String = "",
        val pendingMinutes: Long = 10,
        val linkTicketMinutes: Long = 10,
        /** How long a fresh Google sign-in counts as proof for deleting an account without a password. */
        val reauthMinutes: Long = 5,
        val connectTimeout: java.time.Duration = java.time.Duration.ofSeconds(5),
        val readTimeout: java.time.Duration = java.time.Duration.ofSeconds(10),
        val termsUrl: String = "",
        val privacyUrl: String = "",
    ) {
        /** Never prints the secret. */
        override fun toString(): String = "Google(issuer=$issuer, clientId=${clientId.isNotBlank()})"
    }

    /** Flags switched on for everyone in this environment (keys of flags/registry.yaml), until identity reads admin-service's snapshot. */
    data class Flags(
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )

    /** Development-only staff accounts, see DevSeedRunner. Active only with profile dev or local. */
    data class DevSeed(
        val file: String = "dev-admins.env",
    )
}
