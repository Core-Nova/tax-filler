package bg.taxfiller.accounting.controller

import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity

/** 200 with the record and its `ETag`. */
internal fun <D> ok(envelope: RecordEnvelope<D>): ResponseEntity<RecordEnvelope<D>> =
    ResponseEntity.ok().eTag(IfMatch.etag(envelope.version)).body(envelope)

/** 201 with the new record and its `ETag`. */
internal fun <D> created(envelope: RecordEnvelope<D>): ResponseEntity<RecordEnvelope<D>> =
    ResponseEntity.status(HttpStatus.CREATED).eTag(IfMatch.etag(envelope.version)).body(envelope)
