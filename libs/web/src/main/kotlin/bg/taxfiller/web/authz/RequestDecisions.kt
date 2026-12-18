package bg.taxfiller.web.authz

import bg.taxfiller.security.authz.DecisionInput
import org.springframework.web.context.request.RequestAttributes
import org.springframework.web.context.request.RequestContextHolder
import java.util.Collections

/**
 * The decisions already recorded during the current request (O02). An endpoint's `@Requires` and the service's own
 * check of the same permission on the same record by the same caller are one access, so the [PermissionGuard] writes
 * one decision record for them, not two. A different permission, record, caller or answer is a decision of its own.
 */
interface RequestDecisions {
    /** True when an identical decision was recorded (or left out by sampling) earlier in this request. */
    fun seen(input: DecisionInput): Boolean

    fun remember(input: DecisionInput)

    companion object {
        /** Remembers nothing: every decision is recorded (tests, code outside a request). */
        val NONE: RequestDecisions =
            object : RequestDecisions {
                override fun seen(input: DecisionInput): Boolean = false

                override fun remember(input: DecisionInput) = Unit
            }

        /** One identity per decision: caller, permission, the whole record as decided and the answer. */
        fun keyOf(input: DecisionInput): String = "${input.subject}|${input.permission.key}|${input.resource}|${input.decision}"
    }
}

/** Keeps the keys in a request attribute of the servlet request being served; outside a request nothing is kept. */
class ServletRequestDecisions : RequestDecisions {
    override fun seen(input: DecisionInput): Boolean = keys(create = false)?.contains(RequestDecisions.keyOf(input)) == true

    override fun remember(input: DecisionInput) {
        keys(create = true)?.add(RequestDecisions.keyOf(input))
    }

    private fun keys(create: Boolean): MutableSet<String>? {
        val attributes = RequestContextHolder.getRequestAttributes() ?: return null

        @Suppress("UNCHECKED_CAST")
        val existing = attributes.getAttribute(ATTRIBUTE, RequestAttributes.SCOPE_REQUEST) as MutableSet<String>?
        if (existing != null || !create) return existing
        val fresh = Collections.synchronizedSet(mutableSetOf<String>())
        attributes.setAttribute(ATTRIBUTE, fresh, RequestAttributes.SCOPE_REQUEST)
        return fresh
    }

    private companion object {
        const val ATTRIBUTE = "taxfiller.recordedDecisions"
    }
}
