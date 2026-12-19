package bg.taxfiller.notification

import bg.taxfiller.notification.client.ContactPoints
import bg.taxfiller.notification.client.HttpIdentityTransport
import bg.taxfiller.notification.client.HttpRecipientDirectory
import bg.taxfiller.notification.client.IdentityTokenSource
import bg.taxfiller.notification.client.NoRecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectoryUnavailableException
import bg.taxfiller.notification.client.ServiceClient
import bg.taxfiller.notification.config.NotificationProperties
import bg.taxfiller.notification.config.RecipientDirectoryConfig
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.time.Duration
import java.util.Base64
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

const val TEST_SECRET = "a+secret/with=odd:characters"

/** A small identity-service on a free port: the token endpoint and the contact points, with switches for what goes wrong. */
class FakeIdentity : AutoCloseable {
    private val pool = Executors.newCachedThreadPool()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)

    val emails = ConcurrentHashMap<UUID, String>()
    val tokensIssued = AtomicInteger()
    val lookups = AtomicInteger()
    val tokenForms = CopyOnWriteArrayList<String>()

    /** Tokens the lookup answers 401 to, as after a key change or a wiped session store. */
    val refusedTokens: MutableSet<String> = ConcurrentHashMap.newKeySet()

    @Volatile var expiresIn = 600

    @Volatile var tokenStatus = 200

    @Volatile var lookupStatus = 200

    @Volatile var rawBody: String? = null

    @Volatile var delay: Duration = Duration.ZERO

    val url = "http://127.0.0.1:${server.address.port}"

    init {
        server.executor = pool
        server.createContext("/oauth2/token") { token(it) }
        server.createContext("/v1/internal/accounts/") { contactPoints(it) }
        server.start()
    }

    private fun token(exchange: HttpExchange) {
        tokenForms += String(exchange.requestBody.readAllBytes())
        val expected = "taxfiller-notification-service:a%2Bsecret%2Fwith%3Dodd%3Acharacters"
        val known =
            exchange.requestHeaders.getFirst("Authorization") == "Basic " + Base64.getEncoder().encodeToString(expected.toByteArray())
        val number = tokensIssued.incrementAndGet()
        val status = if (known) tokenStatus else 401
        answer(exchange, status, """{"access_token":"token-$number","expires_in":$expiresIn,"token_type":"Bearer"}""")
    }

    private fun contactPoints(exchange: HttpExchange) {
        lookups.incrementAndGet()
        Thread.sleep(delay.toMillis()) // test-quality: allow-sleep a deliberately slow fake identity server, to hit the client timeout
        val token = exchange.requestHeaders.getFirst("Authorization").removePrefix("Bearer ")
        if (token in refusedTokens) return answer(exchange, 401, "")
        val id = UUID.fromString(exchange.requestURI.path.split("/")[4])
        answer(exchange, lookupStatus, rawBody ?: emails[id]?.let { """{"email":"$it"}""" } ?: """{"email":null}""")
    }

    private fun answer(
        exchange: HttpExchange,
        status: Int,
        body: String,
    ) {
        val bytes = body.toByteArray()
        exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    fun directory(
        clock: MutableClock,
        secret: String = TEST_SECRET,
        timeout: Duration = Duration.ofSeconds(5),
    ): HttpRecipientDirectory {
        val json = jacksonObjectMapper()
        val transport = HttpIdentityTransport(url, timeout)
        val client = ServiceClient("taxfiller-notification-service", secret)
        return HttpRecipientDirectory(transport, IdentityTokenSource(transport, client, json, clock), json, clock)
    }

    override fun close() {
        server.stop(0)
        pool.shutdownNow()
    }
}

/** The address lookup over HTTP: token handling, "has no address" against "could not ask", and what may be written down. */
class RecipientDirectoryTest {
    private val identity = FakeIdentity()
    private val clock = MutableClock()
    private val account = UUID.randomUUID()
    private val address = "someone-${account.toString().take(8)}@example.test"

    init {
        identity.emails[account] = address
    }

    @AfterEach
    fun stop() = identity.close()

    private fun reasonOf(block: () -> Unit): String = shouldThrow<RecipientDirectoryUnavailableException>(block).reason

    @Test
    fun `an address is read with the service's own token and its one scope`() {
        identity.directory(clock).lookup(account) shouldBe ContactPoints(address, null)
        identity.tokenForms.single() shouldBe "grant_type=client_credentials&scope=contact-points%3Aread"
    }

    @Test
    fun `an account without an address is an answer, not a failure`() {
        identity.directory(clock).lookup(UUID.randomUUID()) shouldBe ContactPoints(null, null)
    }

    @Test
    fun `the token is kept until shortly before it expires, the address is asked every time`() {
        val directory = identity.directory(clock)
        repeat(3) { directory.lookup(account) }
        identity.tokensIssued.get() shouldBe 1
        identity.lookups.get() shouldBe 3
        clock.now = clock.now.plusSeconds(569)
        directory.lookup(account)
        identity.tokensIssued.get() shouldBe 1
        clock.now = clock.now.plusSeconds(1) // 30 s before the end
        directory.lookup(account)
        identity.tokensIssued.get() shouldBe 2
        identity.emails[account] = "changed@example.test"
        directory.lookup(account).email shouldBe "changed@example.test"
    }

    @Test
    fun `callers at the same moment share one token request`() {
        val directory = identity.directory(clock)
        val pool = Executors.newFixedThreadPool(8)
        (1..16).map { pool.submit<String?> { directory.lookup(account).email } }.forEach { it.get() shouldBe address }
        pool.shutdown()
        identity.tokensIssued.get() shouldBe 1
    }

    @Test
    fun `a refused token is replaced once`() {
        val directory = identity.directory(clock)
        directory.lookup(account)
        identity.refusedTokens += "token-1"
        directory.lookup(account).email shouldBe address
        identity.tokensIssued.get() shouldBe 2
        identity.refusedTokens += listOf("token-2", "token-3")
        reasonOf { directory.lookup(account) } shouldBe "identity_http_401"
        identity.tokensIssued.get() shouldBe 3
    }

    @Test
    fun `any other answer means identity is unavailable, never that there is no address`() {
        val directory = identity.directory(clock)
        listOf(403, 404, 429, 500, 503).forEach {
            identity.lookupStatus = it
            reasonOf { directory.lookup(account) } shouldBe "identity_http_$it"
        }
        identity.lookupStatus = 200
        listOf("", "<html>$address</html>", "{}", "[]", """{"email":["$address"]}""", """{"email":"$address"""").forEach {
            identity.rawBody = it
            reasonOf { directory.lookup(account) } shouldBe "identity_answer_unreadable"
        }
    }

    @Test
    fun `without a token there is no answer either`() {
        reasonOf { identity.directory(clock, secret = "another").lookup(account) } shouldBe "identity_token_http_401"
        identity.tokenStatus = 503
        reasonOf { identity.directory(clock).lookup(account) } shouldBe "identity_token_http_503"
        identity.lookups.get() shouldBe 0
    }

    @Test
    fun `a slow identity is given up quickly and not asked again for a few seconds`() {
        val directory = identity.directory(clock, timeout = Duration.ofMillis(300))
        identity.delay = Duration.ofSeconds(2)
        reasonOf { directory.lookup(account) } shouldBe "identity_timeout"
        identity.delay = Duration.ZERO
        reasonOf { directory.lookup(account) } shouldBe "identity_paused"
        identity.lookups.get() shouldBe 1
        clock.now = clock.now.plusSeconds(5)
        directory.lookup(account).email shouldBe address
    }

    @Test
    fun `a stopped identity is unreachable`() {
        val directory = identity.directory(clock)
        identity.close()
        reasonOf { directory.lookup(account) } shouldBe "identity_unreachable"
    }

    @Test
    fun `no address, token or secret is in a log line, an exception or a text form`() {
        LogCapture().use { log ->
            val directory = identity.directory(clock)
            directory.lookup(account)
            identity.rawBody = "broken $address"
            val failure = shouldThrow<RecipientDirectoryUnavailableException> { directory.lookup(account) }
            failure.cause shouldBe null
            failure.message!! shouldNotContain address
            identity.rawBody = null
            directory.lookup(account).toString() shouldBe "ContactPoints(email=set, phone=none)"
            log.text() shouldContain "reason=identity_answer_unreadable"
            listOf(address, "token-1", TEST_SECRET).forEach { log.text() shouldNotContain it }
        }
    }

    private fun wired(
        settings: NotificationProperties.Identity,
        issuer: String = "http://localhost:8081",
    ) = RecipientDirectoryConfig().recipientDirectory(
        NotificationProperties(mailFrom = "a@example.test", nats = NotificationProperties.Nats(), identity = settings),
        jacksonObjectMapper(),
        clock,
        issuer,
    )

    @Test
    fun `without a url or a secret nobody has an address and the start says so`() {
        LogCapture().use { log ->
            wired(NotificationProperties.Identity()).shouldBeInstanceOf<NoRecipientDirectory>()
            log.text() shouldContain "NOTIFICATION_IDENTITY_URL is empty"
            wired(NotificationProperties.Identity(url = identity.url)).shouldBeInstanceOf<NoRecipientDirectory>()
            log.text() shouldContain "NOTIFICATION_SERVICE_CLIENT_SECRET is empty"
        }
        wired(NotificationProperties.Identity(url = identity.url, clientSecret = TEST_SECRET)).shouldBeInstanceOf<HttpRecipientDirectory>()
    }

    @Test
    fun `behind https a missing or development secret stops the start`() {
        val https = "https://id.example.test"
        listOf("", NotificationProperties.Identity.DEV_CLIENT_SECRET).forEach {
            shouldThrow<IllegalStateException> { wired(NotificationProperties.Identity(url = identity.url, clientSecret = it), https) }
                .message shouldContain "NOTIFICATION_SERVICE_CLIENT_SECRET"
        }
        wired(NotificationProperties.Identity(url = identity.url, clientSecret = TEST_SECRET), https)
            .shouldBeInstanceOf<HttpRecipientDirectory>()
    }
}
