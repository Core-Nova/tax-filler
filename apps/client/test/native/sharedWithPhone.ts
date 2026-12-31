/**
 * The web project's tests that also run in the native project (`vitest.native.config.ts`), with `Platform.OS` on a phone
 * and the phone files (`.native.*`) in place of the web ones.
 *
 * The rule for a test to be listed:
 * 1. it is about what a person does on a phone: questionnaire, documents and capture, upload queue, home, finish,
 *    deep links, theme and touch layout, the shared components (not the firm's desktop screens, not billing admin);
 * 2. it does not assert browser-only behaviour (keyboard shortcuts, skip links, print styles, cookies, drag and drop,
 *    memory-only storage, the legal footer), because that is the web project's job;
 * 3. it passes in both projects without a platform branch in the test.
 *
 * Web-only on purpose (not listed): signInMethods.test.tsx (renders the browser sign-in page; on the phone project the
 * worker exits when the identity-redirect module loads, sign-in on a phone is covered by test/native/oauth.test.ts and
 * Maestro flow 01), nativeSignIn.test.ts (asserts the web build has no token session, so it is web by design).
 *
 * Add a file here when it meets the rule; `sharedWithPhone.test.ts` checks that every entry exists.
 */
export const SHARED_WITH_PHONE: readonly string[] = [
  'test/appLock.test.tsx',
  'test/blockPage.test.tsx',
  'test/buttonHierarchy.test.tsx',
  'test/buttons.test.tsx',
  'test/cameraScreen.test.tsx',
  'test/captureModels.test.ts',
  'test/captureQuad.test.ts',
  'test/caseDeletion.test.tsx',
  'test/catalogueLinks.test.ts',
  'test/chunkedStore.test.ts',
  'test/consentLag.test.ts',
  'test/deepLinks.test.ts',
  'test/detectionLoop.test.ts',
  'test/documentStore.test.tsx',
  'test/documentTile.test.tsx',
  'test/downscale.test.ts',
  'test/encryptedQueueStore.test.ts',
  'test/feeLetterModel.test.ts',
  'test/finishModel.test.ts',
  'test/finishViews.test.tsx',
  'test/firmErasure.test.tsx',
  'test/fontScale.test.tsx',
  'test/hiddenRoutes.test.ts',
  'test/history.test.tsx',
  'test/home.test.tsx',
  'test/homeReturnReasons.test.tsx',
  'test/identifiers.test.ts',
  'test/interview.test.ts',
  'test/interviewFrame.test.tsx',
  'test/interviewTransition.test.tsx',
  'test/moneyFormat.test.ts',
  'test/outcomeScreen.test.tsx',
  'test/phone.test.tsx',
  'test/phoneModel.test.ts',
  'test/primitives.test.tsx',
  'test/pushAndLinks.test.tsx',
  'test/questionScreen.test.tsx',
  'test/questionTypes.test.tsx',
  'test/repeaters.test.tsx',
  'test/retryPolicy.test.ts',
  'test/routing.test.ts',
  'test/rowCard.test.tsx',
  'test/saveIndicator.test.tsx',
  'test/sectionBreak.test.tsx',
  'test/themeMode.test.tsx',
  'test/touchLayout.test.tsx',
  'test/uploadLeftovers.test.tsx',
  'test/uploadQueue.test.tsx',
  'test/uploadStall.test.ts',
  'test/workflows.test.tsx',
];
