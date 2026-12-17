package bg.taxfiller.engine.client

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/**
 * The object store of pack bundles (CY07): immutable zip files keyed `<country>/<year>/<version>/<checksum>.zip`. A key
 * is written once; publishing the same bytes again is a no-op, other bytes under a used key are refused by the caller
 * (the checksum is part of the key).
 */
interface BundleStore {
    /** Stores [bytes] under [key] unless an object is there already. */
    fun put(
        key: String,
        bytes: ByteArray,
    )

    /** The bundle under [key], null when there is none. */
    fun get(key: String): ByteArray?
}

/** The bundle store could not be reached or refused the call: the publication is not recorded (503). */
class BundleStoreUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "bundle_store_unavailable", "Try again shortly")
