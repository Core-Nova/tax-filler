package bg.taxfiller.admin

import bg.taxfiller.admin.client.UmamiAnalyticsClient
import bg.taxfiller.admin.client.UmamiSettings
import bg.taxfiller.admin.model.AnalyticsStatus
import bg.taxfiller.admin.model.AnalyticsTotals
import bg.taxfiller.admin.model.AnalyticsUnavailableException
import bg.taxfiller.admin.model.ProductAnalyticsSource
import bg.taxfiller.admin.model.RouteViews
import bg.taxfiller.admin.service.AnalyticsFlags
import bg.taxfiller.admin.service.ProductAnalyticsService
import bg.taxfiller.admin.service.RouteTemplateFilter
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.http.HttpClient
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

private const val WEBSITE = "0b7c3e4e-1f2a-4c5d-9e8f-123456789abc"

/** Canned Umami answers on a local port: what each path returns, and what was asked. */
class FakeUmami {
    val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val answers = ConcurrentHashMap<String, Pair<Int, String>>()
    val requests = CopyOnWriteArrayList<String>()
    val bearers = CopyOnWriteArrayList<String>()
    val logins = AtomicInteger()

    val url get() = "http://127.0.0.1:${server.address.port}"

    init {
        answers["/api/auth/login"] = 200 to """{"token":"token-1","user":{"id":"x","username":"reader"}}"""
        answers["/stats"] = 200 to """{"pageviews":{"value":120,"prev":90},"visitors":{"value":40,"prev":30},"visits":{"value":50}}"""
        answers["/metrics"] = 200 to """[{"x":"/","y":50},{"x":"/cases/[id]","y":30},{"x":"/help","y":5}]"""
        server.createContext("/") { exchange ->
            val path = exchange.requestURI.path
            requests.add(exchange.requestURI.toString())
            if (path == "/api/auth/login") logins.incrementAndGet()
            exchange.requestHeaders.getFirst("Authorization")?.let { bearers.add(it) }
            val key = if (path == "/api/auth/login") path else "/" + path.substringAfterLast('/')
            val (status, body) = answers[key] ?: (404 to "{}")
            val bytes = body.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }
}

/** The one class that knows Umami's API, against canned answers (OP03). */
class UmamiAnalyticsClientTest {
    private lateinit var umami: FakeUmami
    private val from = Instant.parse("2026-12-01T22:00:00Z")
    private val to = Instant.parse("2026-12-02T10:00:00Z")

    @BeforeEach
    fun start() {
        umami = FakeUmami()
    }

    @AfterEach
    fun stop() = umami.server.stop(0)

    private fun client(
        url: String = umami.url,
        website: String = WEBSITE,
    ) = UmamiAnalyticsClient(
        UmamiSettings(url, website, "reader", "not-a-real-password", Duration.ofSeconds(2)),
        HttpClient.newHttpClient(),
        jacksonObjectMapper(),
    )

    @Test
    fun `stats and path views are read for the window with one sign-in and the bearer token`() {
        val c = client()
        c.totals(from, to) shouldBe AnalyticsTotals(120, 40)
        c.pathViews(from, to) shouldContainExactly
            listOf(RouteViews("/", 50), RouteViews("/cases/[id]", 30), RouteViews("/help", 5))
        umami.logins.get() shouldBe 1
        umami.bearers.toSet() shouldBe setOf("Bearer token-1")
        val stats = umami.requests.first { it.contains("/stats") }
        stats shouldBe "/api/websites/$WEBSITE/stats?startAt=${from.toEpochMilli()}&endAt=${to.toEpochMilli()}"
        umami.requests.first { it.contains("/metrics") }.endsWith("&type=${UmamiAnalyticsClient.PATH_METRIC}") shouldBe true
    }

    @Test
    fun `bare numbers in the stats are read too`() {
        umami.answers["/stats"] = 200 to """{"pageviews":7,"visitors":3}"""
        client().totals(from, to) shouldBe AnalyticsTotals(7, 3)
    }

    @Test
    fun `an expired token is renewed once`() {
        val c = client()
        c.totals(from, to)
        umami.answers["/stats"] = 401 to "{}"
        shouldThrow<AnalyticsUnavailableException> { c.totals(from, to) }.reason shouldBe "status 401"
        umami.logins.get() shouldBe 2
    }

    @Test
    fun `errors, other shapes and an unreachable host are unavailable and never carry the body`() {
        umami.answers["/stats"] = 500 to """{"error":"secret-ish detail"}"""
        val e = shouldThrow<AnalyticsUnavailableException> { client().totals(from, to) }
        e.reason shouldBe "status 500"
        e.message.orEmpty() shouldNotContain "detail"
        umami.answers["/stats"] = 200 to """{"pageviews":"many"}"""
        shouldThrow<AnalyticsUnavailableException> { client().totals(from, to) }.reason shouldBe "unexpected stats shape"
        umami.answers["/metrics"] = 200 to """{"x":"/"}"""
        shouldThrow<AnalyticsUnavailableException> { client().pathViews(from, to) }
        umami.answers["/metrics"] = 200 to "not json"
        shouldThrow<AnalyticsUnavailableException> { client().pathViews(from, to) }.reason shouldBe "not JSON"
        umami.answers["/api/auth/login"] = 200 to """{"user":{}}"""
        shouldThrow<AnalyticsUnavailableException> { client().totals(from, to) }.reason shouldBe "sign-in gave no token"
        val closed = ServerSocket(0).use { it.localPort }
        shouldThrow<AnalyticsUnavailableException> { client(url = "http://127.0.0.1:$closed").totals(from, to) }
    }

    @Test
    fun `without an http address or a website UUID the client is not configured and asks nothing`() {
        client(url = "").configured shouldBe false
        client(url = "ftp://example.test").configured shouldBe false
        client(website = "").configured shouldBe false
        client(website = "../../users").configured shouldBe false
        shouldThrow<AnalyticsUnavailableException> { client(website = "").totals(from, to) }
        umami.requests.size shouldBe 0
        client().configured shouldBe true
    }
}

/** Only clean route templates reach the admin panel (OP03). */
class RouteTemplateFilterTest {
    private val filter = RouteTemplateFilter(limit = 4)

    @Test
    fun `templates pass, query strings and fragments are cut, a trailing slash is dropped`() {
        filter.template("/") shouldBe "/"
        filter.template("/cases/[id]/review") shouldBe "/cases/[id]/review"
        filter.template("/firm/:clientId") shouldBe "/firm/:clientId"
        filter.template("/docs/[...slug]") shouldBe "/docs/[...slug]"
        filter.template("/tax-year/questions?step=3#top") shouldBe "/tax-year/questions"
        filter.template("/help/") shouldBe "/help"
    }

    @Test
    fun `ids, numbers, addresses and anything odd count as other`() {
        val other = RouteTemplateFilter.OTHER
        filter.template("/cases/0b7c3e4e-1f2a-4c5d-9e8f-123456789abc") shouldBe other
        filter.template("/people/8001010000") shouldBe other
        filter.template("/invite/someone@example.test") shouldBe other
        filter.template("/forms/2001") shouldBe other
        filter.template("/Cases") shouldBe other
        filter.template("cases") shouldBe other
        filter.template("/a%40b") shouldBe other
        filter.template("/" + "a".repeat(200)) shouldBe other
    }

    @Test
    fun `rows are merged per template, sorted by views and cut to the limit`() {
        val rows =
            listOf(
                RouteViews("/cases/123", 4),
                RouteViews("/cases/456", 3),
                RouteViews("/help?q=x", 2),
                RouteViews("/help", 5),
                RouteViews("/", 9),
                RouteViews("/about", 1),
                RouteViews("/zero", 0),
                RouteViews("/extra", 1),
            )
        filter.topRoutes(rows) shouldContainExactly
            listOf(RouteViews("/", 9), RouteViews(RouteTemplateFilter.OTHER, 7), RouteViews("/help", 7), RouteViews("/about", 1))
    }
}

/** A source that remembers its calls; [failing] makes it unavailable. */
class RecordingSource(
    override val configured: Boolean = true,
    var failing: Boolean = false,
) : ProductAnalyticsSource {
    val windows = CopyOnWriteArrayList<Pair<Instant, Instant>>()

    override fun totals(
        from: Instant,
        to: Instant,
    ): AnalyticsTotals {
        windows.add(from to to)
        if (failing) throw AnalyticsUnavailableException("status 503")
        return AnalyticsTotals(10, 4)
    }

    override fun pathViews(
        from: Instant,
        to: Instant,
    ) = listOf(RouteViews("/cases/[id]", 6), RouteViews("/cases/42", 4))
}

/** Flag, configuration, outage and the Sofia-day windows of the product analytics (OP03). */
class ProductAnalyticsServiceTest {
    private val now = Instant.parse("2026-12-10T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)

    private fun service(
        source: ProductAnalyticsSource,
        on: Boolean = true,
        at: Clock = clock,
    ) = ProductAnalyticsService(source, AnalyticsFlags { on }, RouteTemplateFilter(), at)

    @Test
    fun `flag off or not configured is off and Umami is never asked`() {
        val source = RecordingSource()
        service(source, on = false).summary().status shouldBe AnalyticsStatus.OFF
        service(RecordingSource(configured = false)).summary().status shouldBe AnalyticsStatus.OFF
        source.windows.size shouldBe 0
    }

    @Test
    fun `an outage is unavailable with no numbers`() {
        val result = service(RecordingSource(failing = true)).summary()
        result.status shouldBe AnalyticsStatus.UNAVAILABLE
        result.periods shouldBe emptyMap()
    }

    @Test
    fun `available gives today, 7d and 30d from the start of the Sofia day, routes filtered`() {
        val source = RecordingSource()
        val result = service(source).summary()
        result.status shouldBe AnalyticsStatus.AVAILABLE
        result.periods.keys.toList() shouldContainExactly listOf("today", "7d", "30d")
        result.periods.getValue("7d").pageviews shouldBe 10
        result.periods.getValue("7d").topRoutes shouldContainExactly
            listOf(RouteViews("/cases/[id]", 6), RouteViews(RouteTemplateFilter.OTHER, 4))
        // 10 December in Sofia (UTC+2 in winter) starts at 22:00 UTC the day before
        source.windows.map { it.first } shouldContainExactly
            listOf(
                Instant.parse("2026-12-09T22:00:00Z"),
                Instant.parse("2026-12-03T22:00:00Z"),
                Instant.parse("2026-11-10T22:00:00Z"),
            )
        source.windows.all { it.second == now } shouldBe true
    }

    @Test
    fun `a result is kept for a minute`() {
        val source = RecordingSource()
        service(source).let {
            it.summary()
            it.summary()
        }
        source.windows.size shouldBe 3
        val later = Clock.fixed(now.plus(ProductAnalyticsService.CACHE_FOR), ZoneOffset.UTC)
        val moving = MovingClock(now)
        val s = service(source, at = moving)
        s.summary()
        moving.current = later.instant()
        s.summary()
        source.windows.size shouldBe 9
    }
}

/** A clock a test can move. */
class MovingClock(
    @Volatile var current: Instant,
) : Clock() {
    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId?): Clock = this

    override fun instant(): Instant = current
}
