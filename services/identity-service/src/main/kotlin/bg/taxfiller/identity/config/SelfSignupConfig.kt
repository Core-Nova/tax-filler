package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.EmailCommandChannel
import bg.taxfiller.identity.event.NotifyFirmJoinNotifier
import bg.taxfiller.identity.event.OutboxSelfSignupEventRecorder
import bg.taxfiller.identity.event.SelfSignupEventRecorder
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.PasswordResetRepository
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.identity.repository.SignupOriginRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.identity.service.FirmJoinNotifier
import bg.taxfiller.identity.service.FirmSelfJoinService
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.identity.service.SelfSignupReadService
import bg.taxfiller.identity.service.SelfSignupService
import bg.taxfiller.identity.service.SignupOrigins
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.dao.DataAccessException
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import java.time.Clock

/**
 * Wiring of the sign-up from a firm's public page (AF56, flag `portal.self_signup`): the event and the join e-mail through
 * the identity outbox, the origin steps of a sign-up, the join of a signed-in person and practice-service's read.
 */
@Configuration
class SelfSignupConfig {
    @Bean
    fun selfSignupEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): SelfSignupEventRecorder = OutboxSelfSignupEventRecorder(outbox, json, clock)

    @Bean
    fun firmJoinNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): FirmJoinNotifier = NotifyFirmJoinNotifier(channel, props)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun signupOrigins(
        origins: SignupOriginRepository,
        cipher: SecretCipher,
        events: SelfSignupEventRecorder,
        joinMail: FirmJoinNotifier,
        hits: PasswordResetRepository,
        flags: FeatureFlags,
        clock: Clock,
    ): SignupOrigins = SelfSignupService(origins, cipher, events, joinMail, hits, flags, clock)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun firmSelfJoinService(
        origins: SignupOriginRepository,
        users: UserRepository,
        memberships: MembershipRepository,
        contacts: PortalContactRepository,
        events: SelfSignupEventRecorder,
        flags: FeatureFlags,
        clock: Clock,
    ): FirmSelfJoinService = FirmSelfJoinService(origins, users, memberships, contacts, events, flags, clock)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun selfSignupReadService(
        origins: SignupOriginRepository,
        users: UserRepository,
        cipher: SecretCipher,
        flags: FeatureFlags,
        props: IdentityProperties,
        clock: Clock,
    ): SelfSignupReadService = SelfSignupReadService(origins, users, cipher, flags, props, clock)
}

/** AF56: forgets, on a timer in every replica, the sign-ups nobody took up within the read window (an idempotent update). */
class SelfSignupSweepJob(
    private val reads: SelfSignupReadService,
) {
    private val log = LoggerFactory.getLogger(SelfSignupSweepJob::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.self-signup.sweep-interval:PT1H}", initialDelayString = "PT2M")
    fun tick() {
        try {
            reads.forgetUnclaimed()
        } catch (e: DataAccessException) {
            log.warn("self sign-up sweep failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.self-signup", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class SelfSignupSweepConfig {
    @Bean
    fun selfSignupSweepJob(reads: SelfSignupReadService): SelfSignupSweepJob = SelfSignupSweepJob(reads)
}
