package bg.taxfiller.testing

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import org.junit.jupiter.api.Test

class ServedContractTest {
    private val contract =
        """
        openapi: 3.1.0
        paths:
          /actuator/health/liveness:
            get: { responses: { '200': { description: up } } }
          /v1/cases/{caseId}:
            parameters:
              - { name: caseId, in: path, required: true, schema: { type: string } }
            get:
              parameters:
                - { ${'$'}ref: '#/components/parameters/Fields' }
              responses:
                '200':
                  description: the case
                  content: { application/json: { schema: { ${'$'}ref: '#/components/schemas/Case' } } }
            patch:
              requestBody:
                content: { application/merge-patch+json: { schema: { type: object, properties: { note: { type: string } } } } }
              responses: { '204': { description: saved } }
        components:
          parameters:
            Fields: { name: fields, in: query, schema: { type: string } }
          schemas:
            Base: { type: object, properties: { id: { type: string } } }
            Case:
              allOf:
                - { ${'$'}ref: '#/components/schemas/Base' }
                - { type: object, properties: { status: { type: string } } }
        """.trimIndent()

    private fun served(
        caseProps: String = """"id":{},"status":{}""",
        query: String = "fields",
        extra: String = "",
    ) = """
        {"paths":{
          "/v1/cases/{id}":{
            "get":{"parameters":[{"name":"id","in":"path"},{"name":"$query","in":"query"}],
              "responses":{"200":{"content":{"*/*":{"schema":{"${'$'}ref":"#/components/schemas/CaseDto"}}}}}},
            "patch":{"requestBody":{"content":{"application/merge-patch+json":{"schema":{"type":"object","properties":{"note":{}}}}}},
              "responses":{"204":{}}}
          }$extra
        },
        "components":{"schemas":{"CaseDto":{"type":"object","properties":{$caseProps}}}}}
        """

    @Test
    fun `the same operations and shapes have no problems, whatever the path parameters are called`() {
        ServedContract.problems(served(), contract).shouldBeEmpty()
    }

    @Test
    fun `an operation on one side only is reported, the actuator is not compared`() {
        val extra = ""","/v1/cases":{"post":{"responses":{"201":{}}}},"/actuator/info":{"get":{}}"""
        ServedContract
            .problems(served(extra = extra), contract)
            .shouldContainExactly("POST /v1/cases: served but not in the contract")
    }

    @Test
    fun `query parameters and response properties are compared both ways`() {
        ServedContract
            .problems(served(caseProps = """"id":{},"version":{}""", query = "view"), contract)
            .shouldContainExactly(
                "GET /v1/cases/{} query: `fields` is in the contract but not served",
                "GET /v1/cases/{} query: `view` is served but not in the contract",
                "GET /v1/cases/{} response: `status` is in the contract but not served",
                "GET /v1/cases/{} response: `version` is served but not in the contract",
            )
    }

    @Test
    fun `ignored operations are left out`() {
        ServedContract.problems(served(query = "view"), contract, ignore = setOf("GET /v1/cases/{}")).shouldBeEmpty()
    }
}
