# libs/common

`Money`: an exact decimal amount in one currency. It never rounds on its own (only through `rounded`,
where a form instruction says so) and refuses to combine amounts of different currencies. Currency
follows the tax year (BGN up to 2025, EUR from 2026).

`WeekCapacity`: the firm workspace's capacity formula (working hours of Monday to Friday less absences, planned as
the budget not yet spent), shared by work-service's `/v1/capacity` and insights-service's planner and workload report.

- Build and test: `.\gradlew.bat :libs:common:build`
- Source: `src/main/kotlin/bg/taxfiller/common`; no configuration.
- Used by every service through the `taxfiller.spring-service` convention.
