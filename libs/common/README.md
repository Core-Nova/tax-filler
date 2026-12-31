# libs/common

`Money`: an exact decimal amount in one currency. It never rounds on its own (only through `rounded`,
where a form instruction says so) and refuses to combine amounts of different currencies. Which currency a year's money is in is not
decided here (CY06): tax-engine takes it from the rule pack header (`pack.yaml`), and the firm services (billing,
practice, work) from `CurrencyCalendar`, configured per deployment from the country's packs
(`{1999: BGN, 2026: EUR}` for Bulgaria).

`ErasedScope` (V48): recognises the refusal of the database to write a row of a deleted firm or client group (SQLSTATE `TFERA`),
read by libs/messaging (the event is dropped) and libs/web (404).

`WeekCapacity`: the firm workspace's capacity formula (working hours of Monday to Friday less absences, planned as
the budget not yet spent), shared by work-service's `/v1/capacity` and insights-service's planner and workload report.

- Build and test: `.\gradlew.bat :libs:common:build`
- Source: `src/main/kotlin/bg/taxfiller/common`; no configuration of its own (`CurrencyCalendar` is built by each service from its properties).
- Used by every service through the `taxfiller.spring-service` convention.
