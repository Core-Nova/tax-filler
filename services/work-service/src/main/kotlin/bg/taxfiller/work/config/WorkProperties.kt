package bg.taxfiller.work.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.math.BigDecimal

private const val DEFAULT_HOURS_PER_DAY = 8L

/**
 * `taxfiller.work`: NATS, the consumers, the outbox relay, the flags this environment turns on, tax-engine, capacity
 * hours and the automation sweep.
 */
@ConfigurationProperties("taxfiller.work")
data class WorkProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity, practice, work commands); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    val outbox: Outbox = Outbox(),
    val flags: Flags = Flags(),
    /** tax-engine, for the rule packs' `deadlines` section (`/deadlines/generate`). */
    val engineUrl: String = "http://localhost:8083",
    /** The country of the firm product (ISO 3166-1 alpha-2): tax-engine's jurisdiction path (CY05) and the money calendar (CY06). */
    val country: String = "BG",
    /** First year of each currency of [country]'s money, from its packs' `pack.yaml` (CY06): `{1999: BGN, 2026: EUR}`. */
    val currencySince: Map<Int, String> = emptyMap(),
    val capacity: Capacity = Capacity(),
    val budget: Budget = Budget(),
    val automations: Automations = Automations(),
    val requestReminders: RequestReminders = RequestReminders(),
    val deadlineReminders: DeadlineReminders = DeadlineReminders(),
    /** filing-service, for a firm client's required documents (AF58, service call `work-filing-required-documents`). */
    val filingUrl: String = "http://localhost:8084",
    /** practice-service, for who may file for a job's entity (AF33, service call `work-practice-filers`). */
    val practiceUrl: String = "http://localhost:8091",
    /** work-service's own OAuth client in identity-service (P06): machine tokens for filing and tax-engine. */
    val serviceClient: ServiceClient = ServiceClient(),
    val returns: Returns = Returns(),
) {
    /** Blank [clientSecret]: no machine token, so the return's sync waits and a job made from an event has no due date. */
    data class ServiceClient(
        val tokenUrl: String = "http://localhost:8081/oauth2/token",
        val clientId: String = "taxfiller-work-service",
        val clientSecret: String = "",
    ) {
        override fun toString(): String = "ServiceClient($clientId)"
    }

    /**
     * The individual client's return (AF58, AF59): the catalogue service of a personal return job and the compliance
     * calendar rule of its due date (rule pack `deadlines.yaml`), the sync's debounce, sweep and retry, and the weekly
     * `work.request.missing` cadence of a return's request.
     */
    data class Returns(
        val serviceKey: String = "personal_return",
        val dueRule: String = "annual_personal_return",
        val syncDebounceSeconds: Long = 60,
        val syncIntervalMs: Long = 15000,
        val syncRetrySeconds: Long = 60,
        val syncRetryMaxSeconds: Long = 3600,
        val syncBatch: Int = 50,
        val missingEveryDays: Int = 7,
    )

    data class Capacity(
        /** Working hours a member has on each working day (Monday to Friday), before absences. */
        val hoursPerDay: BigDecimal = BigDecimal.valueOf(DEFAULT_HOURS_PER_DAY),
    )

    /** Budget alerts (AF36, flag `firm.reports`): the shares of a job's budget hours at which its preparer and reviewer are told. */
    data class Budget(
        val alertPercents: List<Int> = listOf(80, 100),
    )

    data class Automations(
        /** The sweep that fires automation runs waiting for their day; tests switch it off and call it. */
        val sweepEnabled: Boolean = true,
        val intervalMs: Long = 60000,
        val batchSize: Int = 100,
    )

    /** Scheduled reminders of open document requests (AF09): the days after sending, then the repeat, at most [max]. */
    data class RequestReminders(
        val days: List<Int> = listOf(3, 7),
        val repeatDays: Int = 7,
        val max: Int = 12,
        val intervalMs: Long = 900000,
    )

    /** Reminders of open deadlines (TX30): the days before the date, and how far back one that passed is still told about. */
    data class DeadlineReminders(
        val days: List<Int> = listOf(7, 1),
        val overdueDays: Int = 14,
        val intervalMs: Long = 900000,
    )

    data class Outbox(
        /** On by default; tests switch it off and run the relay themselves. */
        val relayEnabled: Boolean = true,
        val intervalMs: Long = 2000,
        val batchSize: Int = 50,
        val baseBackoffSeconds: Long = 5,
        val maxBackoffSeconds: Long = 900,
        val retentionDays: Long = 7,
    )

    data class Flags(
        /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}
