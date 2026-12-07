package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.event.OutboxFirmEventRecorder
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.FirmContext
import bg.taxfiller.web.authz.FirmFacts
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.util.UUID

/** Wiring of firm tenancy (AX04): firm events through the outbox, and the membership facts for firm decisions. */
@Configuration
class FirmConfig {
    @Bean
    fun firmEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): FirmEventRecorder = OutboxFirmEventRecorder(outbox, json, clock)

    @Bean
    fun membershipFirmFacts(memberships: MembershipRepository): FirmFacts = MembershipFirmFacts(memberships)
}

/**
 * identity-service owns the memberships, so it needs no projection: a person who has no active membership of the
 * record's firm (deactivated, or never joined) is in `inactiveMembers`, and their still valid token is refused with
 * `member_inactive` at once.
 */
class MembershipFirmFacts(
    private val memberships: MembershipRepository,
) : FirmFacts {
    override fun of(
        subject: Subject,
        resource: Resource,
    ): FirmContext {
        val person = subject as? Subject.Person ?: return FirmContext()
        val user = runCatching { UUID.fromString(person.sub) }.getOrNull()
        val firm = resource.firm?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val active = user != null && firm != null && memberships.activeOf(user, firm) != null
        return if (active) FirmContext() else FirmContext(inactiveMembers = setOf(person.sub))
    }
}
