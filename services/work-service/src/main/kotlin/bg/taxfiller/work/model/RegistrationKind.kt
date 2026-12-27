package bg.taxfiller.work.model

import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition

/**
 * A registration or certificate of a client before the Registry Agency or the NRA (TX14): preparing → waiting_client (the
 * documents or signatures are with the client) → signed → filed (with the incoming number) → entered (or the certificate issued).
 * The officer may give instructions (their due date is kept) and the answer files it again; it may be refused, or
 * withdrawn before the decision, and a refused or withdrawn one is prepared anew. Filing and answering need `job.file`.
 */
object RegistrationKind : RecordKind {
    const val PREPARING = "preparing"
    const val WAITING_CLIENT = "waiting_client"
    const val SIGNED = "signed"
    const val FILED = "filed"
    const val INSTRUCTIONS = "instructions"
    const val ENTERED = "entered"
    const val REFUSED = "refused"
    const val WITHDRAWN = "withdrawn"

    const val KIND = "kind"
    const val TITLE = "title"
    const val ENTITY_ID = "entityId"
    const val EVENT_DATE = "eventDate"
    const val CHANNEL = "channel"
    const val DOCUMENTS = "documents"
    const val COMMENT = "comment"

    /** Filled by the server: from the kind's data file, and by the moves. */
    const val FORM = "form"
    const val AUTHORITY = "authority"
    const val DUE = "due"
    const val FEE = "fee"
    const val FEE_VERIFY = "feeVerify"
    const val SIGNED_ON = "signedOn"
    const val INCOMING_NUMBER = "incomingNumber"
    const val FILED_ON = "filedOn"
    const val EXPECTED_ON = "expectedOn"
    const val INSTRUCTIONS_DUE = "instructionsDue"
    const val ENTERED_ON = "enteredOn"
    const val ENTRY_NUMBER = "entryNumber"
    const val REFUSED_ON = "refusedOn"
    const val FOLLOW_UPS = "followUps"

    /** What the moves write; cleared when a refused or withdrawn one is prepared again. */
    val MOVE_FIELDS =
        setOf(SIGNED_ON, INCOMING_NUMBER, FILED_ON, EXPECTED_ON, INSTRUCTIONS_DUE, ENTERED_ON, ENTRY_NUMBER, REFUSED_ON)

    /** Before the application is with the authority: the term after the event still runs. */
    val BEFORE_FILING = setOf(PREPARING, WAITING_CLIENT, SIGNED)
    private val open = BEFORE_FILING + setOf(FILED, INSTRUCTIONS)

    override val type = "registration"
    override val table = RecordTables.REGISTRATION
    override val initialStatus = PREPARING
    override val writePermission = WorkPermissions.JOB_WRITE
    override val readOnlyFields = MOVE_FIELDS + setOf(FORM, AUTHORITY, DUE, FEE, FEE_VERIFY, FOLLOW_UPS)

    private val tones =
        mapOf(
            PREPARING to Tone.INFO,
            WAITING_CLIENT to Tone.WARNING,
            SIGNED to Tone.INFO,
            FILED to Tone.INFO,
            INSTRUCTIONS to Tone.DANGER,
            ENTERED to Tone.SUCCESS,
            REFUSED to Tone.DANGER,
            WITHDRAWN to Tone.NEUTRAL,
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("ask-client", setOf(PREPARING), WAITING_CLIENT, WorkPermissions.JOB_WRITE),
                Transition("back", setOf(WAITING_CLIENT, SIGNED), PREPARING, WorkPermissions.JOB_WRITE),
                Transition("sign", setOf(PREPARING, WAITING_CLIENT), SIGNED, WorkPermissions.JOB_WRITE, listOf(SIGNED_ON)),
                Transition("file", setOf(SIGNED), FILED, WorkPermissions.JOB_FILE, listOf(INCOMING_NUMBER, FILED_ON)),
                Transition("instruct", setOf(FILED), INSTRUCTIONS, WorkPermissions.JOB_WRITE, listOf(INSTRUCTIONS_DUE, COMMENT)),
                Transition("answer", setOf(INSTRUCTIONS), FILED, WorkPermissions.JOB_FILE, listOf(COMMENT)),
                Transition("enter", setOf(FILED), ENTERED, WorkPermissions.JOB_WRITE, listOf(ENTERED_ON, ENTRY_NUMBER)),
                Transition("refuse", setOf(FILED, INSTRUCTIONS), REFUSED, WorkPermissions.JOB_WRITE, listOf(REFUSED_ON, COMMENT)),
                Transition("withdraw", open, WITHDRAWN, WorkPermissions.JOB_WRITE, listOf(COMMENT)),
                Transition("prepare-again", setOf(REFUSED, WITHDRAWN), PREPARING, WorkPermissions.JOB_WRITE),
            ),
        )
}
