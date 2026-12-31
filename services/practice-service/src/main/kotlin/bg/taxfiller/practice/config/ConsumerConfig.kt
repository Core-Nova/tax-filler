package bg.taxfiller.practice.config

import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.StreamSpec
import bg.taxfiller.practice.event.ComplianceEventsListener
import bg.taxfiller.practice.event.MemberEventConsumers
import bg.taxfiller.practice.event.MemberEventsListener
import bg.taxfiller.practice.event.PortalJoinListener
import bg.taxfiller.practice.event.SelfSignupListener
import bg.taxfiller.practice.repository.AmlClearances
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.service.AmlClearanceService
import bg.taxfiller.practice.service.ClientActivation
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.MemberRoleSync
import bg.taxfiller.practice.service.MemberRoles
import bg.taxfiller.practice.service.MemberStatusService
import bg.taxfiller.practice.service.WaitingWork
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * identity's member events into the member projection, and compliance-service's AML approvals into the AML gate (the
 * listeners always exist; tests call them directly).
 */
@Configuration
class MemberEventsConfig {
    @Bean
    fun memberEventsListener(
        projection: AccessProjection,
        transactions: FirmTransactions,
        directory: MemberDirectory,
        sync: MemberRoleSync,
        json: ObjectMapper,
    ): MemberEventsListener = MemberEventsListener(MemberStatusService(projection, transactions, MemberRoles(directory, sync)), json)

    @Bean
    fun complianceEventsListener(
        clearances: AmlClearances,
        activation: ClientActivation,
        transactions: FirmTransactions,
        work: WaitingWork,
        json: ObjectMapper,
    ): ComplianceEventsListener = ComplianceEventsListener(AmlClearanceService(clearances, activation, transactions, work), json)
}

/**
 * The durable consumers (asyncapi: `practice-identity-member-joined`, `practice-identity-member-deactivated`,
 * `practice-identity-member-changed`,
 * `practice-identity-contact-joined`, `practice-identity-self-signup` (AF56), `practice-compliance-aml-approved`,
 * `practice-compliance-aml-clearance-ended` (V47)).
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.practice", name = ["consumers-enabled"], havingValue = "true", matchIfMissing = true)
class MemberConsumerConfig {
    @Bean
    fun memberEventConsumers(
        props: PracticeProperties,
        listener: MemberEventsListener,
        compliance: ComplianceEventsListener,
        portal: PortalJoinListener,
        signups: SelfSignupListener,
    ): MemberEventConsumers {
        val members = FirmEvents.streamSpec
        return MemberEventConsumers(
            listOf(
                runner(props, members, "practice-identity-member-joined", FirmEvents.MEMBER_JOINED, listener::onJoined),
                runner(props, members, "practice-identity-member-deactivated", FirmEvents.MEMBER_DEACTIVATED, listener::onDeactivated),
                runner(props, members, "practice-identity-member-changed", MemberEventsListener.MEMBER_CHANGED, listener::onChanged),
                runner(props, members, "practice-identity-contact-joined", FirmEvents.CONTACT_JOINED, portal::onJoined),
                runner(props, members, "practice-identity-self-signup", SelfSignupListener.SUBJECT, signups::onVerified),
                runner(
                    props,
                    ComplianceEvents.streamSpec,
                    "practice-compliance-aml-approved",
                    ComplianceEvents.AML_APPROVED,
                    compliance::onAmlApproved,
                ),
                runner(
                    props,
                    ComplianceEvents.streamSpec,
                    "practice-compliance-aml-clearance-ended",
                    ComplianceEvents.AML_CLEARANCE_ENDED,
                    compliance::onAmlClearanceEnded,
                ),
            ),
        )
    }

    private fun runner(
        props: PracticeProperties,
        stream: StreamSpec,
        durable: String,
        subject: String,
        handler: (Event) -> Unit,
    ): ConsumerRunner =
        ConsumerRunner(
            props.natsUrl,
            "practice-service-$durable",
            stream,
            ConsumerSettings(stream.name, durable, subject),
            handler,
        )
}
