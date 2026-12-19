package bg.taxfiller.messaging

import io.kotest.matchers.shouldBe
import io.nats.client.Connection
import io.nats.client.JetStreamApiException
import io.nats.client.PullSubscribeOptions
import io.nats.client.PushSubscribeOptions
import io.nats.client.api.AckPolicy
import io.nats.client.api.ConsumerConfiguration
import io.nats.client.api.DeliverPolicy
import io.nats.client.impl.Headers
import io.nats.client.impl.NatsMessage
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.time.Duration
import java.time.ZonedDateTime
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * P06a: the generated NATS users against a real server, with the jnats calls the services make. Runs only with
 * `NATS_AUTH_CHECK_URL` (the throwaway server of `pnpm vm vm-nats-auth-check.sh start`, development passwords
 * `dev-nats-<user>` from infra/nats/nats.conf); anonymous clients there are the unrestricted user `dev`.
 */
@EnabledIfEnvironmentVariable(named = "NATS_AUTH_CHECK_URL", matches = "nats://.+")
class NatsPermissionsProbeTest {
    private val url = System.getenv("NATS_AUTH_CHECK_URL")
    private val tag = System.nanoTime().toString(36)

    private fun connect(user: String?): Connection =
        Bus.connect(url, "probe-${user ?: "dev"}", user?.let { NatsCredentials(it, "dev-nats-$it") } ?: NatsCredentials.NONE)

    private fun publishAsDev(
        subject: String,
        stream: StreamSpec,
    ) = connect(null).use { dev ->
        Bus.ensureStream(dev, stream.name, stream.subjects, stream.maxAge)
        dev.jetStream().publish(
            NatsMessage
                .builder()
                .subject(subject)
                .headers(Headers().add("Nats-Msg-Id", "$subject-$tag"))
                .data("{}")
                .build(),
        )
    }

    @Test
    fun `filing-service publishes its own events and is refused another service's subject`() {
        connect("filing-service").use { nc ->
            listOf(CaseEvents.streamSpec, AuditEvents.streamSpec).forEach { Bus.ensureStream(nc, it.name, it.subjects, it.maxAge) }
            val ack =
                nc.jetStream().publish(
                    NatsMessage
                        .builder()
                        .subject("case.created")
                        .data("{}")
                        .build(),
                )
            ack.stream shouldBe "FILING"
            assertThrows<Exception> {
                nc.jetStream().publish(
                    NatsMessage
                        .builder()
                        .subject("user.registered")
                        .data("{}")
                        .build(),
                )
            }
        }
    }

    @Test
    fun `filing-service consumes with its own durable and acknowledges`() {
        publishAsDev("document.extracted", DocumentEvents.streamSpec)
        connect("filing-service").use { nc ->
            val got = LinkedBlockingQueue<Event>()
            val settings = ConsumerSettings(DocumentEvents.STREAM, "filing-document-extracted", "document.extracted")
            DurableConsumer(nc, settings) { got.add(it) }.start().use {
                (got.poll(20, TimeUnit.SECONDS) != null) shouldBe true
            }
        }
    }

    @Test
    fun `filing-service cannot pull from another service's durable`() {
        connect("filing-service").use { nc ->
            val config =
                ConsumerConfiguration
                    .builder()
                    .durable("notification-account-document-read")
                    .filterSubject("document.extracted")
                    .ackPolicy(AckPolicy.Explicit)
                    .build()
            val options =
                PullSubscribeOptions
                    .builder()
                    .stream(DocumentEvents.STREAM)
                    .configuration(config)
                    .build()
            assertThrows<Exception> {
                nc.jetStream().subscribe("document.extracted", options).fetch(1, Duration.ofSeconds(2))
            }
        }
    }

    @Test
    fun `submission-service follows revoked grants with an ordered consumer`() {
        connect("submission-service").use { nc ->
            Bus.ensureStream(nc, GrantEvents.streamSpec.name, GrantEvents.streamSpec.subjects, GrantEvents.streamSpec.maxAge)
            val got = LinkedBlockingQueue<String>()
            val options =
                PushSubscribeOptions
                    .builder()
                    .stream(GrantEvents.STREAM)
                    .ordered(true)
                    .configuration(
                        ConsumerConfiguration
                            .builder()
                            .deliverPolicy(DeliverPolicy.ByStartTime)
                            // test-quality: allow-clock the real NATS server judges the start time against its own clock
                            .startTime(ZonedDateTime.now().minusMinutes(10))
                            .build(),
                    ).build()
            nc.jetStream().subscribe("identity.grant.revoked.v1", nc.createDispatcher(), { got.add(it.subject) }, false, options)
            publishAsDev("identity.grant.revoked.v1", GrantEvents.streamSpec)
            got.poll(20, TimeUnit.SECONDS) shouldBe "identity.grant.revoked.v1"
        }
    }

    @Test
    fun `insights-service replays through its named rebuild consumer and deletes it`() {
        publishAsDev("work.job.assigned.v1", WorkEvents.streamSpec)
        connect("insights-service").use { nc ->
            val name = "insights-work-job-assigned-rebuild"
            val config =
                ConsumerConfiguration
                    .builder()
                    .name(name)
                    .filterSubject("work.job.assigned.v1")
                    .deliverPolicy(DeliverPolicy.All)
                    .ackPolicy(AckPolicy.None)
                    .inactiveThreshold(Duration.ofMinutes(1))
                    .build()
            val options =
                PullSubscribeOptions
                    .builder()
                    .stream(WorkEvents.STREAM)
                    .configuration(config)
                    .build()
            val sub = nc.jetStream().subscribe("work.job.assigned.v1", options)
            (sub.fetch(10, Duration.ofSeconds(2)).isNotEmpty()) shouldBe true
            sub.unsubscribe()
            nc.jetStreamManagement().deleteConsumer(WorkEvents.STREAM, name) shouldBe true
            assertThrows<JetStreamApiException> { nc.jetStreamManagement().getConsumerInfo(WorkEvents.STREAM, name) }
        }
    }
}
