package bg.taxfiller.flags

import bg.taxfiller.flags.client.HttpSnapshotSource
import bg.taxfiller.flags.client.SnapshotParser
import bg.taxfiller.flags.model.FlagDefinition
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.flags.provider.TaxfillerFlagProvider
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import bg.taxfiller.flags.store.SnapshotRefresher
import com.sun.net.httpserver.HttpServer
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.ImmutableContext
import dev.openfeature.sdk.OpenFeatureAPI
import dev.openfeature.sdk.Value
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.io.IOException
import java.net.InetSocketAddress
import java.net.URI
import java.time.LocalDate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

class SnapshotAndProviderTest {
    private val registry = FlagRegistry.fromClasspath()
    private val source = AtomicReference<() -> FlagSnapshot> { throw IOException("admin-service is down") }
    private val store = FlagSnapshotStore(registry, { source.get()() }, "dev")

    @AfterEach
    fun reset() {
        OpenFeatureAPI.getInstance().shutdown()
    }

    private fun snapshot(
        revision: Long,
        vararg flags: FlagState,
    ) = FlagSnapshot("dev", revision, flags.toList())

    private fun client(): dev.openfeature.sdk.Client {
        val api = OpenFeatureAPI.getInstance()
        api.setProviderAndWait(TaxfillerFlagProvider(store))
        return api.client
    }

    @Test
    fun `without admin-service the registry defaults apply`() {
        store.refresh() shouldBe false
        store.current().revision shouldBe FlagSnapshotStore.NO_REVISION
        val flags = client()
        flags.getBooleanValue("questionnaire.guide", false) shouldBe true
        flags.getBooleanValue("documents.qr_handoff", true) shouldBe false
    }

    @Test
    fun `a fetched snapshot is used and survives a later failure`() {
        val rule = FlagRule(allowList = setOf("user-1"))
        source.set { snapshot(7, FlagState(registry.find("documents.qr_handoff")!!, rule)) }
        store.refresh() shouldBe true
        val flags = client()
        flags.getBooleanValue("documents.qr_handoff", false, ImmutableContext("user-1")) shouldBe true
        flags.getBooleanValue("documents.qr_handoff", false, ImmutableContext("user-2")) shouldBe false

        source.set { throw IOException("down again") }
        store.refresh() shouldBe false
        store.current().revision shouldBe 7
        flags.getBooleanValue("documents.qr_handoff", false, ImmutableContext("user-1")) shouldBe true
    }

    @Test
    fun `a flag the registry has but the snapshot lacks keeps its default`() {
        source.set { snapshot(1, FlagState(registry.find("documents.qr_handoff")!!, null)) }
        store.refresh()
        client().getBooleanValue("questionnaire.guide", false) shouldBe true
    }

    @Test
    fun `roles come from the evaluation context`() {
        val rule = FlagRule(roles = setOf("ADMIN"))
        source.set { snapshot(2, FlagState(registry.find("accountant.network")!!, rule)) }
        store.refresh()
        val flags = client()
        val admin = ImmutableContext("user-1", mapOf("roles" to Value(listOf(Value("TAX_USER"), Value("ADMIN")))))
        flags.getBooleanValue("accountant.network", false, admin) shouldBe true
        flags.getBooleanValue("accountant.network", false, ImmutableContext("user-1")) shouldBe false
        flags.getBooleanValue("accountant.network", false) shouldBe false
    }

    @Test
    fun `an unknown flag returns the caller's default with an error`() {
        val details = client().getBooleanDetails("no.such_flag", true)
        details.value shouldBe true
        details.errorCode shouldBe ErrorCode.FLAG_NOT_FOUND
    }

    @Test
    fun `asking a boolean flag for a string is a type mismatch`() {
        val details = client().getStringDetails("questionnaire.guide", "x")
        details.value shouldBe "x"
        details.errorCode shouldBe ErrorCode.TYPE_MISMATCH
    }

    @Test
    fun `a variant flag gives its variant to matching subjects`() {
        val mode = FlagDefinition("area.mode", "d", "o", FlagType.VARIANT, "a", false, LocalDate.of(2030, 1, 1), listOf("a", "b"))
        source.set { snapshot(3, FlagState(mode, FlagRule(allowList = setOf("user-1"), variant = "b"))) }
        store.refresh()
        val flags = client()
        flags.getStringValue("area.mode", "z", ImmutableContext("user-1")) shouldBe "b"
        flags.getStringValue("area.mode", "z", ImmutableContext("user-2")) shouldBe "a"
    }

    @Test
    fun `the refresher fetches at start and again on request`() {
        val calls = AtomicInteger()
        val twice = CountDownLatch(2)
        source.set {
            calls.incrementAndGet()
            twice.countDown()
            snapshot(calls.get().toLong())
        }
        SnapshotRefresher(store, periodSeconds = 3600).use { refresher ->
            refresher.start()
            refresher.refreshSoon()
            twice.await(5, TimeUnit.SECONDS) shouldBe true
        }
        (calls.get() >= 2) shouldBe true
    }

    @Test
    fun `the parser reads what admin-service sends`() {
        val body =
            """
            {"environment":"dev","revision":4,"flags":[
              {"key":"area.thing","description":"d","owner":"o","type":"boolean","default":false,"client":true,
               "removeBy":"2027-01-01","variants":[],"rule":{"everyone":false,"percentage":25,"allowList":["u1"],"roles":["ADMIN"],"variant":null}},
              {"key":"area.mode","description":"d","owner":"o","type":"variant","default":"a","client":false,
               "removeBy":"2027-01-01","variants":["a","b"],"rule":null}]}
            """.trimIndent()
        val parsed = SnapshotParser().parse(body)
        parsed.revision shouldBe 4
        parsed.find("area.thing")!!.rule shouldBe FlagRule(percentage = 25, allowList = setOf("u1"), roles = setOf("ADMIN"))
        parsed.find("area.mode")!!.definition.default shouldBe "a"
        parsed.find("area.mode")!!.rule shouldBe null
    }

    @Test
    fun `the http source sends the bearer token and parses the answer`() {
        val seenAuth = AtomicReference<String?>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/flags/snapshot") { exchange ->
            seenAuth.set(exchange.requestHeaders.getFirst("Authorization"))
            val body = """{"environment":"dev","revision":9,"flags":[]}""".toByteArray()
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
        try {
            val url = URI("http://127.0.0.1:${server.address.port}")
            val fetched = HttpSnapshotSource(url, { "service-token" }).fetch()
            fetched.revision shouldBe 9
            seenAuth.get() shouldBe "Bearer service-token"
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `the http source fails on a non-200 answer so the store keeps its snapshot`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/flags/snapshot") { exchange ->
            exchange.sendResponseHeaders(403, -1)
            exchange.close()
        }
        server.start()
        try {
            val http = HttpSnapshotSource(URI("http://127.0.0.1:${server.address.port}"), { "t" })
            FlagSnapshotStore(registry, http, "dev").refresh() shouldBe false
        } finally {
            server.stop(0)
        }
    }
}
