package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.core.io.Resource
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import java.security.MessageDigest

/**
 * SHA-256 over the pack files of one pack (the files directly in `rulepacks/<country>/<year>`, not the `history/` snapshots and not `CHANGELOG.md`, PV17: they
 * document the pack, they are not part of it, and releasing a snapshot must not change the current checksum), so a computation can
 * name the exact bytes it was made with (H02). Name and content of each file are hashed, separated
 * by a zero byte, in name order: the value does not depend on the order files are read in, and a
 * changed, added, removed or renamed file changes it. Only the file names count, not the folder: moving a pack from
 * `rulepacks/<year>` to `rulepacks/<country>/<year>` (CY02) kept every released checksum.
 */
object PackChecksum {
    private val SEPARATOR = byteArrayOf(0)

    /** Checksum of the pack files of [key] on the classpath (hex, lower case). */
    fun of(key: JurisdictionKey): String {
        val prefix = "${key.dir}/"
        val files =
            PathMatchingResourcePatternResolver()
                .getResources("classpath:" + prefix + "**")
                .filter(::isFile)
                .filter { res -> isPackFile(res.url.toString().substringAfter(prefix)) }
                .map { res -> res.url.toString().substringAfter(prefix) to res.inputStream.use { it.readBytes() } }
        return of(files)
    }

    /**
     * Files that belong to the pack itself: the pack folder's own files, not `history/` and not `CHANGELOG.md` (PV17), and
     * not `overlay/` (CY08: what a pack that extends another changes, authored there; the files beside it are the flat
     * bundle generated from it, the only thing the runtime and the checksum see).
     */
    internal fun isPackFile(name: String): Boolean = !name.startsWith("history/") && !name.startsWith("overlay/") && name != "CHANGELOG.md"

    /** Checksum of named files; the order of [files] does not matter. */
    fun of(files: List<Pair<String, ByteArray>>): String {
        val digest = MessageDigest.getInstance("SHA-256")
        files.sortedBy { it.first }.forEach { (name, bytes) ->
            digest.update(name.toByteArray(Charsets.UTF_8))
            digest.update(SEPARATOR)
            digest.update(bytes)
            digest.update(SEPARATOR)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /** Directory entries (also the pack folder itself) are not pack files. */
    private fun isFile(res: Resource): Boolean {
        if (res.url.toString().endsWith("/")) return false
        return res.url.protocol == "jar" || res.file.isFile
    }
}
