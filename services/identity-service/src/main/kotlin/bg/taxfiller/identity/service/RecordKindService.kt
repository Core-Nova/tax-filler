package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.FirmRecordKind
import bg.taxfiller.records.RecordLifecycle
import org.springframework.stereotype.Service

/**
 * The lifecycles of the record types identity-service owns (AF52, `GET /v1/record-kinds`): members, invites and
 * absences, each from the state machines the code enforces ([FirmRecordKind.machine] and its other moves), so the BFF's
 * Workflows page keeps no copy. Code, the same for every firm.
 */
@Service
class RecordKindService {
    fun lifecycles(): List<RecordLifecycle> = FirmRecordKind.ALL.map { it.lifecycle() }
}
