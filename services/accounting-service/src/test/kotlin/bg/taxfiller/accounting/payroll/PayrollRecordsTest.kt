package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** People, contracts, absences and civil payments: what they take, what they refuse and who may touch them. */
class PayrollRecordsTest : PayrollTestBase() {
    @Test
    fun `a person's number is masked where the person is read and missing from every list`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        val made = newPerson(who, entity, identifier(7), mapOf("pensioner" to true, "notes" to "Бележка"))
        made.body!!["data"]["identifierMasked"].asText() shouldBe "******0007"
        made.body["data"].has("identifier") shouldBe false
        val read = get("payroll/people/${made.id}", who).body!!["data"]
        read["pensioner"].asBoolean() shouldBe true
        read["notes"].asText() shouldBe "Бележка"
        val listed = get("payroll/people?entity=$entity", who).body!!["items"].single()["data"]
        listed.fieldNames().asSequence().toList() shouldContainExactlyInAnyOrder
            listOf("entityId", "clientId", "firstName", "middleName", "lastName", "birthGroup")
    }

    @Test
    fun `the same number is one person of an employer, and every wrong field is named`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        newPerson(who, entity)
        create("payroll/people", who, person(identifier(1)) + ("entityId" to entity)).code shouldBe "duplicate"
        newPerson(who, entity().also { newProfile(who, it) })
        val wrong = mapOf("entityId" to entity, "firstName" to " ", "lastName" to "Я", "birthGroup" to "x", "identifier" to "12")
        val refused = create("payroll/people", who, wrong)
        refused.status shouldBe 400
        refused.body!!["errors"].map { "${it["field"].asText()} ${it["code"].asText()}" } shouldContainExactlyInAnyOrder
            listOf("firstName required", "birthGroup invalid", "identifier invalid", "identifierKind required")
        create("payroll/people", who, person(null) + ("entityId" to entity())).body!!["errors"][0]["code"].asText() shouldBe "no_profile"
        create("payroll/people", who, person(null)).body!!["errors"][0]["field"].asText() shouldBe "entityId"
    }

    @Test
    fun `an edit names the changed fields without their values, and keeps the number that was not sent`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        val person = newPerson(who, entity)
        val path = "payroll/people/${person.id}"
        patch(path, who, null, mapOf("pensioner" to true)).status shouldBe 428
        val edited = patch(path, who, person.ifMatch(), mapOf("reducedCapacity" to true))
        edited.body!!["data"]["identifierMasked"].asText() shouldBe "******0001"
        patch(path, who, person.ifMatch(), mapOf("pensioner" to true)).status shouldBe 409
        val line = get("$path/history", who).body!!["items"][0]
        line["changes"].map { it.asText() } shouldContainExactly listOf("reducedCapacity")
        patch(path, who, edited.ifMatch(), mapOf("diagnosis" to "x")).body!!["errors"][0]["code"].asText() shouldBe "unknown_field"
    }

    @Test
    fun `an agreement adds terms from a day on and keeps the rest`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val path = "payroll/contracts/${employer.contract.id}"
        val change = mapOf("from" to "2026-06-15", "changes" to mapOf("basicPay" to "2640.00", "agreementNumber" to "7"))
        val amended = post("$path/amendments", who, change, employer.contract.ifMatch())
        amended.status shouldBe 200
        val terms = amended.body!!["data"]["terms"]
        terms.map { it["from"].asText() } shouldContainExactly listOf("2026-01-01", "2026-06-15")
        terms[1]["basicPay"].asText() shouldBe "2640.00"
        terms[1]["insuredKind"].asText() shouldBe "01"
        post("$path/amendments", who, change, amended.ifMatch()).body!!["errors"][0]["code"].asText() shouldBe "duplicate_day"
        post("$path/amendments", who, change + ("from" to "2025-01-01"), amended.ifMatch()).body!!["errors"][0]["code"].asText() shouldBe
            "before_start"
        patch(path, who, amended.ifMatch(), mapOf("personId" to someone())).body!!["errors"][0]["code"].asText() shouldBe "fixed"
    }

    @Test
    fun `an absence lies inside its contract, never over another one, and has no place for a diagnosis`() {
        val who = accountant(newFirm())
        val contract = employer(who).contract
        val made = newAbsence(who, contract.id, "PAID_LEAVE", "2026-06-01", "2026-06-05")
        made.status shouldBe 201
        made.body!!["data"]
            .fieldNames()
            .asSequence()
            .toList() shouldContainExactlyInAnyOrder
            listOf("entityId", "clientId", "contractId", "kind", "from", "to", "continuation", "insuredElsewhere", "dailyPay")
        newAbsence(who, contract.id, "UNPAID_REQUESTED", "2026-06-05", "2026-06-08").body!!["errors"][0]["code"].asText() shouldBe
            "overlaps"
        newAbsence(who, contract.id, "UNPAID_REQUESTED", "2025-12-30", "2026-01-02").body!!["errors"][0]["code"].asText() shouldBe
            "outside_contract"
        newAbsence(who, contract.id, "UNPAID_REQUESTED", "2026-07-02", "2026-07-01").body!!["errors"][0]["code"].asText() shouldBe
            "before_from"
        get("payroll/absences?contract=${contract.id}&month=2026-06", who).body!!["items"].size() shouldBe 1
        get("payroll/absences?contract=${contract.id}&month=2026-07", who).body!!["items"].size() shouldBe 0
        val short = patch("payroll/contracts/${contract.id}", who, contract.ifMatch(), mapOf("endedOn" to "2026-06-03"))
        short.body!!["errors"][0]["code"].asText() shouldBe "has_absences"
    }

    @Test
    fun `a record others need is not deleted, one entered by mistake is`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val absence = newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-01", "2026-06-01")
        delete("payroll/people/${employer.person.id}", who, employer.person.ifMatch()).code shouldBe "delete_not_allowed"
        delete("payroll/contracts/${employer.contract.id}", who, employer.contract.ifMatch()).code shouldBe "delete_not_allowed"
        delete("payroll/absences/${absence.id}", who, absence.ifMatch()).status shouldBe 204
        delete("payroll/contracts/${employer.contract.id}", who, employer.contract.ifMatch()).status shouldBe 204
        delete("payroll/people/${employer.person.id}", who, employer.person.ifMatch()).status shouldBe 204
        count("sealed_content", who.firm) shouldBe 0
    }

    @Test
    fun `an archived person gets no new contract until restored`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        val person = newPerson(who, entity)
        val archived = move("payroll/people/${person.id}", who, person.ifMatch(), "archived")
        archived.status shouldBe 200
        val body = mapOf("personId" to person.id, "number" to "1", "startedOn" to "2026-01-01", "terms" to listOf(terms()))
        create("payroll/contracts", who, body).body!!["errors"][0]["code"].asText() shouldBe "archived"
        move("payroll/people/${person.id}", who, archived.ifMatch(), "active").status shouldBe 200
        create("payroll/contracts", who, body).status shouldBe 201
    }

    @Test
    fun `only partners and accountants see payroll`() {
        val firm = newFirm()
        val who = accountant(firm)
        val person = employer(who).person
        listOf("assistant", "reception", "read-only").forEach { role ->
            val other = member(firm, role)
            get("payroll/people/${person.id}", other).status shouldBe 403
            get("payroll/runs", other).status shouldBe 403
            create("payroll/people", other, person(null) + ("entityId" to someone())).status shouldBe 403
        }
        get("payroll/people/${person.id}", partner(firm)).status shouldBe 200
        get("payroll/people/${person.id}", contact(firm, person.body!!["data"]["clientId"].asText())).status shouldBe 403
    }

    @Test
    fun `a create is done once per key`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        val key = someone()
        val body = person(identifier(3)) + ("entityId" to entity)
        val first = create("payroll/people", who, body, key)
        create("payroll/people", who, body, key).id shouldBe first.id
        listOf(first.id) shouldContain get("payroll/people?entity=$entity", who).body!!["items"].single()["id"].asText()
    }
}
