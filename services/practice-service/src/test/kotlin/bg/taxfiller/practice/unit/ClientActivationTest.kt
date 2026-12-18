package bg.taxfiller.practice.unit

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.service.AmlGate
import bg.taxfiller.practice.service.ClientActivation
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** A prospect becomes a client by a signed proposal or an engagement, once, unless an AML approval is awaited. */
class ClientActivationTest {
    private val store = StoreMocks()
    private val events = mock(PracticeEventRecorder::class.java)
    private val later = Instant.parse("2027-03-05T08:00:00Z")
    private val clock = Clock.fixed(later, ZoneOffset.UTC)
    private val actor = Actor("member-1", "member-1")

    private fun has(
        status: String,
        data: String = """{"name":"Acme Ltd"}""",
    ) = aRecord(status, data).also {
        `when`(store.reader.findForUpdate(RecordTables.CLIENT_GROUP, it.firmId, it.id)).thenReturn(store.rows.toRow(it))
    }

    @Test
    fun `a prospect becomes a client with a new version and the time of the change`() {
        val prospect = has("prospect")
        ClientActivation(store.store, events, clock).activate(prospect.firmId, prospect.id, actor)
        val row: ArgumentCaptor<bg.taxfiller.practice.entity.RecordRow> =
            ArgumentCaptor.forClass(
                bg.taxfiller.practice.entity.RecordRow::class.java,
            )
        verify(store.writer).update(anyK(), row.captureK())
        row.value.status shouldBe "client"
        row.value.version shouldBe 2
        row.value.updatedAt shouldBe later
    }

    @Test
    fun `the move writes a history line from prospect to client naming the actor`() {
        val prospect = has("prospect")
        ClientActivation(store.store, events, clock).activate(prospect.firmId, prospect.id, actor)
        val line: ArgumentCaptor<HistoryLine> = ArgumentCaptor.forClass(HistoryLine::class.java)
        verify(store.activity).add(anyK(), line.captureK())
        line.value.kind shouldBe HistoryKind.TRANSITION
        line.value.from shouldBe "prospect"
        line.value.to shouldBe "client"
    }

    @Test
    fun `the move is announced and the search is told the new state`() {
        val prospect = has("prospect")
        ClientActivation(store.store, events, clock).activate(prospect.firmId, prospect.id, actor)
        verify(events).clientStatusChanged(anyK(), anyK(), anyK(), anyK(), anyK())
        val doc: ArgumentCaptor<SearchDocFacts> = ArgumentCaptor.forClass(SearchDocFacts::class.java)
        verify(events).searchDocUpserted(anyK(), anyK(), doc.captureK())
        doc.value.state shouldBe "client"
        doc.value.docId shouldBe prospect.id
    }

    @Test
    fun `any status but prospect is left alone, so it may run more than once`() {
        listOf("client", "leaving", "former").forEach {
            val record = has(it)
            ClientActivation(store.store, events, clock).activate(record.firmId, record.id, actor)
        }
        verify(store.writer, never()).update(anyK(), anyK())
        verify(events, never()).clientStatusChanged(anyK(), anyK(), anyK(), anyK(), anyK())
    }

    @Test
    fun `a client group that does not exist is ignored`() {
        ClientActivation(store.store, events, clock).activate(FIRM, java.util.UUID.randomUUID(), actor)
        verify(store.writer, never()).update(anyK(), anyK())
    }

    @Test
    fun `a prospect waiting for an AML approval stays a prospect`() {
        val prospect = has("prospect")
        ClientActivation(store.store, events, clock, AmlGate { _, _ -> true }).activate(prospect.firmId, prospect.id, actor)
        verify(store.writer, never()).update(anyK(), anyK())
    }

    @Test
    fun `the system activates without naming a member in the event`() {
        val prospect = has("prospect")
        ClientActivation(store.store, events, clock).activate(prospect.firmId, prospect.id, Actor.SYSTEM)
        val line: ArgumentCaptor<HistoryLine> = ArgumentCaptor.forClass(HistoryLine::class.java)
        verify(store.activity).add(anyK(), line.captureK())
        line.value.actorId shouldBe "system"
    }
}
