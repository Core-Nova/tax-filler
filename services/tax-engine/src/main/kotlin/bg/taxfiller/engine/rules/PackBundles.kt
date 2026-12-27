package bg.taxfiller.engine.rules

import bg.taxfiller.engine.model.PackFiles
import bg.taxfiller.engine.model.RegistryErrors
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.PackHeader
import bg.taxfiller.jurisdiction.PackScope
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.http.HttpStatus
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** A bundle that cannot be a pack: bad zip, unsafe or missing files, a header that disagrees. 422 with the reason. */
class InvalidBundleException(
    reason: String,
) : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, RegistryErrors.BUNDLE_INVALID, "Not a pack", reason)

/**
 * Pack bundles of the registry (CY07): a zip with the pack's own files at its root (`pack.yaml`, `questions.yaml`,
 * `templates/...`), the same files [PackChecksum] hashes, so a bundle's checksum equals the `packChecksum` its pack
 * reports. Zips are written deterministically (name order, fixed time) and read defensively (no absolute or `..`
 * names, size and count limits). Also reads the released snapshots of the image's packs (`history/<version>/` and
 * `history/manifest.json`, PV17).
 */
object PackBundles {
    /** Largest bundle accepted, compressed and uncompressed, and the most files. */
    const val MAX_ZIP_BYTES = 768 * 1024
    const val MAX_FILES_BYTES = 8 * 1024 * 1024
    const val MAX_FILES = 500

    /** 2000-01-01T00:00:00Z: zip entries carry no build time, so the same files give the same bytes. */
    private const val FIXED_TIME = 946_684_800_000L

    private val SAFE_NAME = Regex("[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*")
    private val json = ObjectMapper()

    /** The object store key of a bundle: `<country>/<year>/<version>/<checksum>.zip`. */
    fun key(
        key: JurisdictionKey,
        packVersion: String,
        checksum: String,
    ): String = "${key.country.value}/${key.taxYear}/$packVersion/$checksum.zip"

    /** The registry's bundle key of a pack built into the image: its class path folder. */
    fun imageKey(key: JurisdictionKey): String = "classpath:${key.dir}"

    fun checksum(files: PackFiles): String = PackChecksum.of(files.files.map { (name, bytes) -> name to bytes })

    /** A deterministic zip of [files]. */
    fun zip(files: PackFiles): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            files.files.toSortedMap().forEach { (name, bytes) ->
                zip.putNextEntry(ZipEntry(name).apply { time = FIXED_TIME })
                zip.write(bytes)
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }

    /** The pack files of a zip; directories, `history/` and `CHANGELOG.md` are left out (they are not pack files). */
    fun unzip(bytes: ByteArray): PackFiles {
        if (bytes.size > MAX_ZIP_BYTES) throw InvalidBundleException("bundle larger than $MAX_ZIP_BYTES bytes")
        val files =
            try {
                ZipInputStream(ByteArrayInputStream(bytes)).use(::entries)
            } catch (e: java.util.zip.ZipException) {
                throw InvalidBundleException("not a zip file: ${e.message}")
            }
        if (files.isEmpty()) throw InvalidBundleException("no files in the bundle")
        return PackFiles(files)
    }

    private fun entries(zip: ZipInputStream): Map<String, ByteArray> {
        val files = sortedMapOf<String, ByteArray>()
        var total = 0L
        generateSequence { zip.nextEntry }.filterNot { it.isDirectory }.forEach { entry ->
            val name = safeName(entry.name)
            val content = zip.readNBytes(MAX_FILES_BYTES + 1)
            total += content.size
            if (total > MAX_FILES_BYTES) throw InvalidBundleException("bundle files larger than $MAX_FILES_BYTES bytes")
            if (PackChecksum.isPackFile(name)) files[name] = content
            if (files.size > MAX_FILES) throw InvalidBundleException("more than $MAX_FILES files")
        }
        return files
    }

    /**
     * Checks that [files] form a pack: a header and questions that agree (country, year, version, currency, as at
     * start). Returns the header.
     */
    fun header(files: PackFiles): PackHeader {
        val headerYaml = files.files[PackHeaders.FILE] ?: throw InvalidBundleException("no ${PackHeaders.FILE}")
        val questions = files.files["questions.yaml"] ?: throw InvalidBundleException("no questions.yaml")
        return try {
            val header = PackHeaders.parse(headerYaml.toString(Charsets.UTF_8))
            val pack = RulePack.parse(ByteArrayInputStream(questions))
            PackHeaders.requireMatches(header, header.key, pack)
            require(header.scope == PackScope.FULL) { "a pack with the rules of a month only is not published" }
            header
        } catch (e: IllegalArgumentException) {
            throw InvalidBundleException(e.message ?: "pack.yaml and questions.yaml disagree")
        } catch (e: IllegalStateException) {
            throw InvalidBundleException(e.message ?: "pack.yaml and questions.yaml disagree")
        }
    }

    /** The released versions of an image pack and their checksums (`history/manifest.json`); empty without one. */
    fun manifest(key: JurisdictionKey): Map<String, String> {
        val stream = PackBundles::class.java.getResourceAsStream(key.file("history/manifest.json")) ?: return emptyMap()
        val versions = stream.use { json.readTree(it) }.path("versions")
        return versions.properties().associate { (version, checksum) -> version to checksum.asText() }
    }

    /** Whether the released snapshot `history/<version>/` has a pack header (snapshots before CY02 have none). */
    fun hasHeader(
        key: JurisdictionKey,
        packVersion: String,
    ): Boolean =
        SAFE_NAME.matches(packVersion) && PackBundles::class.java.getResource(key.file("history/$packVersion/${PackHeaders.FILE}")) != null

    /** The files of the released snapshot `history/<version>/` of an image pack; empty when there is none. */
    fun released(
        key: JurisdictionKey,
        packVersion: String,
    ): PackFiles {
        require(SAFE_NAME.matches(packVersion)) { "bad version" }
        val prefix = "${key.dir}/history/$packVersion/"
        val files =
            PathMatchingResourcePatternResolver()
                .getResources("classpath:$prefix**")
                .filter { !it.url.toString().endsWith("/") && it.isReadable }
                .associate { res -> res.url.toString().substringAfter(prefix) to res.inputStream.use { it.readBytes() } }
        return PackFiles(files.filterKeys { PackChecksum.isPackFile(it) }.toSortedMap())
    }

    private fun safeName(raw: String): String {
        val name = raw.removePrefix("./")
        if (!SAFE_NAME.matches(name) || name.split('/').any { it == "." || it == ".." }) {
            throw InvalidBundleException("unsafe file name in the bundle")
        }
        return name
    }
}
