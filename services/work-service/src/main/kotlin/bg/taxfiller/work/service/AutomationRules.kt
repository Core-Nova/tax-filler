package bg.taxfiller.work.service

import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.model.AutomationKind
import bg.taxfiller.work.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * The automation rule language, kept small on purpose (SKILL.md, "Automations"):
 *
 * - `trigger.event`: one of [TRIGGERS] (a work event key without `work.` and the version, or `proposal.signed`);
 *   `afterDays` waits that many days before the conditions are checked.
 * - `conditions`: every one must hold; `field` is a fact of the event (its ids and codes, e.g. `to`, `answer`, and when
 *   the event names a job, the job's current `jobStatus`), `op` is `eq`, `ne`, `gte`, `lte` (numbers, else text such
 *   as ISO dates) or `in` (a list). A fact the event lacks fails the condition.
 * - `action.command`: `notify.requested` (params `recipients` `job_members` or `client_contacts` with a portal `right`;
 *   the notice follows from them, [noticeKey], unless `eventKey` names another one of notification-service's catalogue) or
 *   `work.create_from_template` (params `serviceKey`, optional `templateId`, `period`).
 * - `repeatEveryDays`: after the command was issued, check again (and issue again) every that many days, until a
 *   condition fails or the rule is paused.
 */
class AutomationRules : RecordRules {
    override val type = AutomationKind.type

    override fun clientIdOf(draft: Draft): UUID? = null

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val event = data.path(TRIGGER).path(EVENT).asText()
        if (event !in TRIGGERS) throw ValidationFailedException("$TRIGGER.$EVENT", "unknown")
        data.path(CONDITIONS).forEachIndexed { index, condition -> checkCondition(index, condition) }
        val action = data.path(ACTION) as ObjectNode
        val params = action.path(PARAMS).takeIf { it.isObject } ?: data.objectNode()
        val checked =
            when (action.path(COMMAND).asText()) {
                NotifyContract.REQUESTED -> notifyParams(params)
                WorkEvents.CREATE_FROM_TEMPLATE -> templateParams(params)
                else -> throw ValidationFailedException("$ACTION.$COMMAND", "unknown")
            }
        action.set<JsonNode>(PARAMS, checked)
        return data
    }

    private fun checkCondition(
        index: Int,
        condition: JsonNode,
    ) {
        val value = condition.path(VALUE)
        val list = condition.path(OP).asText() == IN
        val fits = if (list) value.isArray && value.all { it.isValueNode } else value.isValueNode && !value.isNull
        if (!fits) throw ValidationFailedException("$CONDITIONS[$index].$VALUE", "invalid")
    }

    private fun notifyParams(params: JsonNode): ObjectNode {
        val out = (params as ObjectNode).objectNode()
        val given = params.path(EVENT_KEY).takeUnless { it.isMissingNode || it.isNull }?.let { text(params, EVENT_KEY, EVENT_KEY_PATTERN) }
        val recipients = text(params, RECIPIENTS, null)
        if (recipients !in RECIPIENT_KINDS) throw ValidationFailedException(param(RECIPIENTS), "unknown")
        out.put(EVENT_KEY, noticeKey(given, recipients))
        out.put(RECIPIENTS, recipients)
        if (recipients == CLIENT_CONTACTS) {
            val right = text(params, RIGHT, null)
            if (right !in PORTAL_RIGHTS) throw ValidationFailedException(param(RIGHT), "unknown")
            out.put(RIGHT, right)
        }
        return out
    }

    private fun templateParams(params: JsonNode): ObjectNode {
        val out = (params as ObjectNode).objectNode()
        out.put(SERVICE_KEY, text(params, SERVICE_KEY, SERVICE_KEY_PATTERN))
        params.path(TEMPLATE_ID).takeUnless { it.isMissingNode || it.isNull }?.let {
            val id =
                runCatching { UUID.fromString(it.asText()) }.getOrNull() ?: throw ValidationFailedException(param(TEMPLATE_ID), "invalid")
            out.put(TEMPLATE_ID, id.toString())
        }
        params.path(PERIOD).takeUnless { it.isMissingNode || it.isNull }?.let {
            if (!PERIOD_PATTERN.matches(it.asText())) throw ValidationFailedException(param(PERIOD), "invalid")
            out.put(PERIOD, it.asText())
        }
        return out
    }

    private fun text(
        params: JsonNode,
        name: String,
        pattern: Regex?,
    ): String {
        val value =
            params
                .path(name)
                .takeIf { it.isTextual }
                ?.asText()
                ?.trim()
        if (value.isNullOrEmpty()) throw ValidationFailedException(param(name), "required")
        if (pattern != null && !pattern.matches(value)) throw ValidationFailedException(param(name), "invalid")
        return value
    }

    private fun param(name: String) = "$ACTION.$PARAMS.$name"

    companion object {
        /** The events a rule may wait for. */
        val TRIGGERS =
            setOf(
                "job.status_changed",
                "job.assigned",
                "request.sent",
                "request.completed",
                "approval.requested",
                "approval.answered",
                "timesheet.submitted",
                "timesheet.approved",
                "deadline.due_soon",
                "deadline.missed",
                "proposal.signed",
            )

        const val TRIGGER = "trigger"
        const val EVENT = "event"
        const val AFTER_DAYS = "afterDays"
        const val CONDITIONS = "conditions"
        const val FIELD = "field"
        const val OP = "op"
        const val VALUE = "value"
        const val IN = "in"
        const val ACTION = "action"
        const val COMMAND = "command"
        const val PARAMS = "params"
        const val REPEAT_EVERY_DAYS = "repeatEveryDays"
        const val EVENT_KEY = "eventKey"
        const val RECIPIENTS = "recipients"
        const val RIGHT = "right"
        const val SERVICE_KEY = "serviceKey"
        const val TEMPLATE_ID = "templateId"
        const val PERIOD = "period"
        const val JOB_MEMBERS = "job_members"
        const val CLIENT_CONTACTS = "client_contacts"

        /** The notices of a rule in notification-service's catalogue: a key is for one audience only. */
        const val MEMBER_NOTICE = "work.automation"
        const val CONTACT_NOTICE = "work.automation_contact"

        /** The notice a rule sends: [given], or the one for [recipients] when it names none or only "a rule's notice". */
        fun noticeKey(
            given: String?,
            recipients: String,
        ): String =
            when {
                given != null && given != MEMBER_NOTICE && given != CONTACT_NOTICE -> given
                recipients == CLIENT_CONTACTS -> CONTACT_NOTICE
                else -> MEMBER_NOTICE
            }

        val RECIPIENT_KINDS = setOf(JOB_MEMBERS, CLIENT_CONTACTS)
        val PORTAL_RIGHTS = setOf("sign", "pay", "upload", "approve")
        private val EVENT_KEY_PATTERN = Regex("^[a-z][a-z0-9_.]{0,79}$")
        private val SERVICE_KEY_PATTERN = Regex("^[a-z][a-z0-9_-]{0,39}$")
        private val PERIOD_PATTERN = Regex("^[0-9]{4}(-(0[1-9]|1[0-2]|Q[1-4]|W[0-5][0-9]))?$")
    }
}
