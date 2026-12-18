package bg.taxfiller.audit.mapper

import bg.taxfiller.audit.entity.DecisionRecordEntity
import bg.taxfiller.audit.model.AccessActor
import bg.taxfiller.audit.model.AccessEntry
import bg.taxfiller.audit.model.ChainLink
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecords
import java.time.Instant
import java.util.UUID

/** Record and chain position ↔ row, and row → "who saw my data" entry. Pure. */
class DecisionEntityMapper {
    fun toEntity(
        record: DecisionRecord,
        link: ChainLink,
    ): DecisionRecordEntity =
        DecisionRecordEntity(
            decisionId = UUID.fromString(record.decisionId),
            schemaVersion = record.schemaVersion,
            decidedAt = Instant.parse(record.time),
            service = record.service,
            subject = record.subject,
            actor = record.actor,
            relationship = record.relationship,
            bundle = record.bundle,
            permission = record.permission,
            resourceType = record.resourceType,
            resourceId = record.resourceId,
            owner = record.owner,
            firmId = record.firmId,
            clientId = record.clientId,
            result = record.result,
            reason = record.reason,
            needsSecondApprover = record.needsSecondApprover,
            requestId = record.requestId,
            traceId = record.traceId,
            receivedAt = link.receivedAt,
            day = link.day,
            seq = link.seq,
            prevHash = link.prevHash,
            hash = link.hash,
        )

    /** The record as it was hashed, rebuilt from its columns. */
    fun toRecord(row: DecisionRecordEntity): DecisionRecord =
        DecisionRecord(
            schemaVersion = row.schemaVersion,
            decisionId = row.decisionId.toString(),
            time = DecisionRecords.formatTime(row.decidedAt),
            service = row.service,
            subject = row.subject,
            actor = row.actor,
            relationship = row.relationship,
            bundle = row.bundle,
            permission = row.permission,
            resourceType = row.resourceType,
            resourceId = row.resourceId,
            owner = row.owner,
            firmId = row.firmId,
            clientId = row.clientId,
            result = row.result,
            reason = row.reason,
            needsSecondApprover = row.needsSecondApprover,
            requestId = row.requestId,
            traceId = row.traceId,
        )

    /** Who acted: the delegate (`actor`) or, without one, the token's own subject (a staff member or a service). */
    fun toAccessEntry(row: DecisionRecordEntity): AccessEntry =
        AccessEntry(
            decisionId = row.decisionId.toString(),
            time = row.decidedAt,
            actor = AccessActor(row.relationship, row.bundle, row.actor ?: row.subject),
            service = row.service,
            permission = row.permission,
            resourceType = row.resourceType,
            result = row.result,
            clientId = row.clientId,
        )
}
