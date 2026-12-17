# apps/client/src/api

How the app talks to the BFF. Rules of the app: [SKILL.md](../../SKILL.md).

| File                               | What it is                                                                                                                                                 |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.ts`                        | `Api`: the one `fetch` wrapper (cookie or bearer, CSRF, `If-Match`, `Idempotency-Key`, problem body to `ApiError`). Its named methods are the older style. |
| `retryPolicy.ts`                   | When `Api` repeats a call itself (for changes and for reads outside TanStack Query).                                                                       |
| `typed.ts`                         | `apiRequest` / `apiGet`: path and method decide the parameters, body and answer, all from `paths` in `@taxfiller/api-types`. No shape is written by hand.  |
| `query/keys.ts`                    | Query keys, `[feature, kind, ...parameters]`. The only place a key is written.                                                                             |
| `query/queryClient.ts`             | Defaults of the query client, and `STALE_MS` by kind of resource.                                                                                          |
| `query/queryRetry.ts`              | Retry of a failed read.                                                                                                                                    |
| `query/apiError.ts`                | `toApiError`, `errorCodeOf`, `hasStatus`, `errorMessageOf`: one error type, the problem `code` to text.                                                    |
| `query/useApiMutation.ts`          | A change that invalidates the queries it makes stale.                                                                                                      |
| `query/useApiErrorText.ts`         | Hook: `const text = useApiErrorText(); text(error)`.                                                                                                       |
| `query/useRefetchOnScreenFocus.ts` | Asks again when a phone screen comes back into focus.                                                                                                      |

## Rules

- **Reads:** `useQuery({ ...someQuery(api), enabled })`. The `queryOptions` live in `features/<feature>/api/<feature>Queries.ts` and call `apiGet(api, '/api/v1/...')`; `apiGet` turns off `Api`'s own repeats, because the query client repeats.
- **Retry:** twice at most, only for no connection (`ApiError` status 0), 408, 429 (waits `Retry-After`; not when it asks for more than 10 s) and 5xx. Every other 4xx is final. Changes are never repeated by the query client (a POST that may be repeated carries an `Idempotency-Key`, which `Api` handles).
- **Staleness:** `STALE_MS.live` (0, asked on every mount) for what the person acts on, `list` (30 s), `reference` (10 min, countries and years). The web refetches when the window is focused; a phone when the screen is (`useRefetchOnScreenFocus`).
- **Changes:** `useApiMutation({ mutationFn, invalidates: [queryKeys.x.all] })`. When the answer is the new state, store it with `setQueryData` instead.
- **Errors:** screens show `useApiErrorText()(error)` or keep the `code` (`errorCodeOf`) for `errorText(code)`; a code without text reads as the generic text. Branch on `hasStatus(error, 404)`, never on the message.
- **Whose data:** the cache is emptied on sign-out and when the person or the client they act for changes (`providers.tsx`), and reset on a workspace switch. Never put a user id in a key for this.
- **Keys:** a key is added to `query/keys.ts` with its feature; a hook never writes an array.

## Migration guide

Done (G08): `useHome`, `useReturns` (cases and jurisdictions), `useWorkspaces` (the list), `useClients`, `useDelegations`, `useSessions`, `useConsents`, `useSignInMethods`, and the default jurisdiction read in `providers.tsx` (shares the cache with `useReturns`).

To migrate one hook:

1. Add the read as `queryOptions` in the feature's `api/` folder (key from `keys.ts`, `staleTime` from `STALE_MS`).
2. In the hook replace `useState` + `useEffect` + `.then` with `useQuery`, and derive the old `{ status: 'loading' | 'error' | 'ready' }` from `data` and `isError` (data present means ready, so a failed repeat keeps what is shown). Keep the hook's return shape: the screens and their tests do not change.
3. Replace each change with `useApiMutation` and its `invalidates`.
4. In a test that fakes a 5xx, remember that the read is now repeated twice before the error shows.

Not migrated yet (still `useEffect`/`useState` with `api.x()`): the interview and block page (`useInterviewStep`, `useBlockPage`, `useAnswerSubmit`, `useOfflineSave`: they own the offline answer queue and the case version), `app/documents/index.tsx` (polling and uploads), `features/finish` (`useCaseData`, `useDetailsForm`), `history`, `corrections`, `notifications`, `accountantProfile`, `accountantWorkspace` (the workspaces and slots; its managed clients use `useManagedClients`, AC06), `useAccountTier`, `useDataAccess` (paged, use `useInfiniteQuery`), `useAccountDeletion`, `useDataExport`, `useAcceptInvitation`, `useDelegationManager`, the whole firm area (`features/firm/hooks/*`, `useLoad`, `FirmLive`), portal (`features/portal/hooks/*`, except `usePaymentMethods` and the firm's `useBillingSettings`, AF40, which use TanStack Query), `documentRequests`, `useJoinFirm`/`useJoinPortal`. `/me` stays in `providers.tsx` (it owns the signed-in state and the CSRF token). The named `Api` methods can go once the last caller is migrated.
