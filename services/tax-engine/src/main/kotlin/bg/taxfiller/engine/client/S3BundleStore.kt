package bg.taxfiller.engine.client

import org.slf4j.LoggerFactory
import software.amazon.awssdk.core.exception.SdkException
import software.amazon.awssdk.core.sync.RequestBody
import software.amazon.awssdk.services.s3.S3Client
import software.amazon.awssdk.services.s3.model.NoSuchBucketException
import software.amazon.awssdk.services.s3.model.NoSuchKeyException

/**
 * [BundleStore] on S3 (SeaweedFS locally and in the cluster). The bucket is created on first use when it is missing
 * (an environment started before CY07 has none). An existing key is left alone, so a bundle never changes once stored.
 */
class S3BundleStore(
    private val s3: S3Client,
    private val bucket: String,
) : BundleStore {
    private val log = LoggerFactory.getLogger(S3BundleStore::class.java)

    @Volatile private var bucketReady = false

    override fun put(
        key: String,
        bytes: ByteArray,
    ) = guarded {
        ensureBucket()
        if (!exists(key)) {
            s3.putObject({ it.bucket(bucket).key(key).contentType(ZIP) }, RequestBody.fromBytes(bytes))
        }
    }

    override fun get(key: String): ByteArray? =
        guarded {
            try {
                s3.getObjectAsBytes { it.bucket(bucket).key(key) }.asByteArray()
            } catch (_: NoSuchKeyException) {
                null
            } catch (_: NoSuchBucketException) {
                null
            }
        }

    private fun exists(key: String): Boolean =
        try {
            s3.headObject { it.bucket(bucket).key(key) }
            true
        } catch (_: NoSuchKeyException) {
            false
        }

    private fun ensureBucket() {
        if (bucketReady) return
        val present = s3.listBuckets().buckets().any { it.name() == bucket }
        if (!present) s3.createBucket { it.bucket(bucket) }
        bucketReady = true
    }

    private fun <T> guarded(block: () -> T): T =
        try {
            block()
        } catch (e: SdkException) {
            log.warn("bundle store call failed: {}", e.javaClass.simpleName)
            throw BundleStoreUnavailableException()
        }

    private companion object {
        const val ZIP = "application/zip"
    }
}
