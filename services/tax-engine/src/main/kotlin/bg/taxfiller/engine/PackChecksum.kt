package bg.taxfiller.engine

import org.springframework.core.io.Resource
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import java.security.MessageDigest

/**
 * SHA-256 over every file in one tax year's rule pack folder (`rulepacks/<year>`, subfolders included), so a computation can
 * name the exact bytes it was made with (H02). Name and content of each file are hashed, separated
 * by a zero byte, in name order: the value does not depend on the order files are read in, and a
 * changed, added, removed or renamed file changes it.
 */
object PackChecksum {
    private val SEPARATOR = byteArrayOf(0)

    /** Checksum of the pack files of [taxYear] on the classpath (hex, lower case). */
    fun ofYear(taxYear: Int): String {
        val prefix = "rulepacks/$taxYear/"
        val files =
            PathMatchingResourcePatternResolver()
                .getResources("classpath:" + prefix + "**")
                .filter(::isFile)
                .map { res -> res.url.toString().substringAfter(prefix) to res.inputStream.use { it.readBytes() } }
        return of(files)
    }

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

    /** Directory entries (also the year folder itself) are not pack files. */
    private fun isFile(res: Resource): Boolean {
        if (res.url.toString().endsWith("/")) return false
        return res.url.protocol == "jar" || res.file.isFile
    }
}
