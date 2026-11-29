# libs/testing

Test helpers shared by services. Currently `assertLayeredArchitecture(basePackage)`: ArchUnit rules for
the layers in the [code guidelines](../../docs/engineering/code-guidelines.md) (controller, service,
repository; controllers never touch repositories or entities; entities and DTOs never call upwards;
services never see controllers). Layers are optional, so flat packages pass trivially.

The rules run in freeze mode: violations already recorded in the module's
`src/test/resources/archunit_store` are tolerated, new ones fail. Each service has an
`ArchitectureTest` that calls the helper.

`assertEveryEndpointDeclaresAccess(basePackage)` (PV06) fails when a controller method declares none of `@Requires`,
`@DecidedInService` and `@NoPermission` (matched by annotation name, no Spring or libs/security dependency); tax-engine and
notification-service run it.

- Build and test: `.\gradlew.bat :libs:testing:build`
- Add it to a service test classpath: `testImplementation(project(":libs:testing"))` (the
  `taxfiller.spring-service` convention already does).
- Recreate a store (only when violations were fixed or the layout changed on purpose):
  `.\gradlew.bat :services:<name>:test -PfreezeArchitecture` after deleting the store directory.
