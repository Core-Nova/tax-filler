package bg.taxfiller.filing

import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import bg.taxfiller.filing.client.CachedJurisdictions
import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.client.TaxEngineJurisdictions
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.RegisteredJurisdiction
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.web.client.RestClient
import java.net.InetSocketAddress
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList

/** CY09: the registry is read from tax-engine with the caller's token, cached per caller for a short time, never invented. */
class JurisdictionSourceTest {
    private lateinit var server: HttpServer
    private val seen = CopyOnWriteArrayList<String>()

    @Volatile private var status = 200

    @Volatile private var body =
        """
        {"jurisdictions":[
          {"country":"BG","taxYear":2025,"packVersion":"2025.1.0","packChecksum":"x","status":"closed","currency":"BGN","languages":["bg","en"]},
          {"country":"BG","taxYear":2026,"packVersion":"2026.0.17","packChecksum":"y","status":"open","currency":"EUR","languages":["bg","en"]},
          {"country":"bg","taxYear":2027,"packVersion":"2027.0.1","packChecksum":"z","status":"open","currency":"EUR","languages":["bg"]},
          {"country":"DE","taxYear":2026,"packVersion":"","packChecksum":"w","status":"open","currency":"EUR","languages":["de"]}
        ],"default":{"country":"BG","taxYear":2026}}
        """.trimIndent()

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/") {
            seen += "${it.requestMethod} ${it.requestURI.path} ${it.requestHeaders.getFirst("Authorization")}"
            val bytes = body.toByteArray()
            it.responseHeaders.add("Content-Type", "application/json")
            it.sendResponseHeaders(status, bytes.size.toLong())
            it.responseBody.use { out -> out.write(bytes) }
        }
        server.start()
    }

    @AfterEach
    fun stop() = server.stop(0)

    private fun source(port: Int = server.address.port) =
        TaxEngineJurisdictions(TaxEngineRestClient(RestClient.builder().baseUrl("http://127.0.0.1:$port").build()))

    @Test
    fun `reads the served packs and the default with the caller's token and leaves malformed entries out`() {
        val list = source().list("u1", "user-token")
        seen.single() shouldBe "GET /v1/jurisdictions Bearer user-token"
        list.jurisdictions shouldBe
            listOf(
                RegisteredJurisdiction("BG", 2025, "2025.1.0", "closed", "BGN"),
                RegisteredJurisdiction("BG", 2026, "2026.0.17", "open", "EUR"),
            )
        list.default shouldBe EngineJurisdiction("BG", 2026)
        list.newestOpen("BG")?.taxYear shouldBe 2026
        list.knows("DE") shouldBe false
    }

    @Test
    fun `an error status, a body without the list or an unreachable engine is unavailable`() {
        status = 500
        shouldThrow<EngineUnavailableException> { source().list("u1", "t") }
        status = 200
        body = """{"default":null}"""
        shouldThrow<EngineUnavailableException> { source().list("u1", "t") }
        // an entry not of the contract's shape (no packChecksum) makes the whole answer unreadable
        body = """{"jurisdictions":[{"country":"BG","taxYear":2026,"packVersion":"1","status":"open","currency":"EUR"}]}"""
        shouldThrow<EngineUnavailableException> { source().list("u1", "t") }
        shouldThrow<EngineUnavailableException> { source(port = 1).list("u1", "t") }
    }

    private class MutableClock(
        var now: Instant,
    ) : Clock() {
        override fun getZone() = ZoneOffset.UTC

        override fun withZone(zone: java.time.ZoneId?) = this

        override fun instant() = now
    }

    private class CountingSource : JurisdictionSource {
        var calls = 0
        var failing = false

        override fun list(
            subject: String,
            bearerToken: String,
        ): JurisdictionList {
            calls++
            if (failing) throw EngineUnavailableException()
            return JurisdictionList(listOf(RegisteredJurisdiction("BG", 2026, "v$calls", "open", "EUR")), EngineJurisdiction("BG", 2026))
        }
    }

    @Test
    fun `the cache keeps each caller's view for the ttl and never serves a stale one after a failure`() {
        val clock = MutableClock(Instant.parse("2026-12-17T10:00:00Z"))
        val inner = CountingSource()
        val cached = CachedJurisdictions(inner, clock, Duration.ofSeconds(30))
        cached
            .list("u1", "t")
            .jurisdictions
            .single()
            .packVersion shouldBe "v1"
        cached
            .list("u1", "t")
            .jurisdictions
            .single()
            .packVersion shouldBe "v1"
        // another caller has its own view (country flags are per caller)
        cached
            .list("u2", "t")
            .jurisdictions
            .single()
            .packVersion shouldBe "v2"
        inner.calls shouldBe 2
        clock.now = clock.now.plusSeconds(31)
        inner.failing = true
        shouldThrow<EngineUnavailableException> { cached.list("u1", "t") }
        inner.failing = false
        cached
            .list("u1", "t")
            .jurisdictions
            .single()
            .packVersion shouldBe "v4"
    }

    @Test
    fun `the cache stays bounded`() {
        val clock = MutableClock(Instant.parse("2026-12-17T10:00:00Z"))
        val inner = CountingSource()
        val cached = CachedJurisdictions(inner, clock, Duration.ofSeconds(30), maxEntries = 2)
        cached.list("u1", "t")
        cached.list("u2", "t")
        cached.list("u3", "t")
        cached.list("u3", "t")
        inner.calls shouldBe 3
        // the map was cleared to make room: u1 is asked again
        cached.list("u1", "t")
        inner.calls shouldBe 4
    }
}
