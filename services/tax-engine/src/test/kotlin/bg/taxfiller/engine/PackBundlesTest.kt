package bg.taxfiller.engine

import bg.taxfiller.engine.model.PackFiles
import bg.taxfiller.engine.model.PackSource
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.engine.rules.InvalidBundleException
import bg.taxfiller.engine.rules.PackBundles
import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackHeaders
import bg.taxfiller.engine.rules.PackPaths
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.time.Instant
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Bundles and statuses of the pack registry (CY07), without Spring. */
class PackBundlesTest {
    private val key = PackPaths.of(2026)

    @Test
    fun `a released snapshot zips to the checksum of its manifest, and the zip is deterministic`() {
        val manifest = PackBundles.manifest(key)
        manifest.forEach { (version, checksum) ->
            val files = PackBundles.released(key, version)
            val zip = PackBundles.zip(files)
            PackBundles.checksum(PackBundles.unzip(zip)) shouldBe checksum
            PackBundles.zip(files).contentEquals(zip) shouldBe true
        }
    }

    @Test
    fun `a snapshot with a header is a valid pack, and the current version's snapshot has the image pack's checksum`() {
        val withHeader = PackBundles.manifest(key).keys.filter { PackBundles.hasHeader(key, it) }
        withHeader.forEach { version -> PackBundles.header(PackBundles.released(key, version)).version shouldBe version }
        val current = PackHeaders.load(key).version
        if (current in withHeader) PackBundles.checksum(PackBundles.released(key, current)) shouldBe PackChecksum.of(key)
    }

    @Test
    fun `unsafe names, missing headers and non-pack files are handled`() {
        shouldThrow<InvalidBundleException> { PackBundles.unzip(zip("../x.yaml" to "a")) }
        shouldThrow<InvalidBundleException> { PackBundles.unzip(zip("/abs.yaml" to "a")) }
        shouldThrow<InvalidBundleException> { PackBundles.unzip(zip("a\\b.yaml" to "a")) }
        shouldThrow<InvalidBundleException> { PackBundles.unzip("plain".toByteArray()) }
        shouldThrow<InvalidBundleException> { PackBundles.unzip(ByteArray(PackBundles.MAX_ZIP_BYTES + 1)) }
        shouldThrow<InvalidBundleException> { PackBundles.header(PackFiles(mapOf("questions.yaml" to ByteArray(0)))) }
        val files = PackBundles.unzip(zip("pack.yaml" to "a", "CHANGELOG.md" to "b", "history/1/pack.yaml" to "c"))
        files.files.keys shouldBe setOf("pack.yaml")
    }

    @Test
    fun `statuses change only along the allowed transitions, and dates make an open pack effective`() {
        PackStatus.DRAFT.next() shouldBe setOf(PackStatus.OPEN, PackStatus.RETIRED)
        PackStatus.OPEN.next() shouldBe setOf(PackStatus.CLOSED, PackStatus.RETIRED)
        PackStatus.CLOSED.next() shouldBe setOf(PackStatus.OPEN, PackStatus.RETIRED)
        PackStatus.RETIRED.next() shouldBe emptySet()
        val now = Instant.parse("2027-01-15T00:00:00Z")
        val open = pack(PackStatus.OPEN, Instant.parse("2027-02-01T00:00:00Z"), null)
        open.effectiveStatus(now) shouldBe PackStatus.DRAFT
        pack(PackStatus.OPEN, null, Instant.parse("2027-01-01T00:00:00Z")).effectiveStatus(now) shouldBe PackStatus.CLOSED
        pack(PackStatus.OPEN, null, null).effectiveStatus(now) shouldBe PackStatus.OPEN
        pack(PackStatus.RETIRED, null, null).effectiveStatus(now).served shouldBe false
        pack(PackStatus.CLOSED, null, null).effectiveStatus(now).served shouldBe true
    }

    private fun pack(
        status: PackStatus,
        opensAt: Instant?,
        closesAt: Instant?,
    ) = RegisteredPack(
        UUID.randomUUID(),
        key,
        "1",
        "0".repeat(64),
        status,
        opensAt,
        closesAt,
        PackSource.IMAGE,
        "k",
        Instant.EPOCH,
        Instant.EPOCH,
        null,
        null,
        null,
        null,
    )

    private fun zip(vararg files: Pair<String, String>): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            files.forEach { (name, text) ->
                zip.putNextEntry(ZipEntry(name))
                zip.write(text.toByteArray())
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }
}
