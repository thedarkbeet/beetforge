# beetForge application security

[Contributor guide](../AGENTS.md) · [API contract](API.md) · [Data model](DATABASE.md) · [Testing](TESTING.md)

## Scope and status

This document covers the browser, Next.js route handlers, PostgreSQL and the supporting development workflow. It describes the local `dev` source at `c161eaa` reviewed on 2026-12-21, updated for BF-12 on 2026-12-22. Deployment settings were not verified. The [BF-12 verification record](#bf-12-verification-record-2026-12-22) lists the controls exercised locally. Use the [current API](API.md) for existing responses. The requirements and acceptance checks below describe work to verify before release.

The MVP has personal accounts. Each person owns their skills, goals, history and progress. Sharing, public profiles and administrator access to another account are outside the product scope.

## Current controls in source

| Area                  | Evidence                                                                                       | Behavior                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registration          | [Register](../src/app/api/auth/register/route.ts)                                              | Requires string credentials, normalizes email, checks a minimum password length of eight and hashes with bcrypt cost 10. A duplicate registration returns 409, also when it races another. Registration does not start a session.                                                                                                               |
| Login                 | [Login](../src/app/api/auth/login/route.ts)                                                    | Compares the password with bcrypt. Unknown account and wrong password both return 401 with the same message. Successful login issues a new session.                                                                                                                                                                                             |
| Session               | [Session helpers](../src/lib/auth/sessions.ts)                                                 | Generates 32 random bytes, stores the SHA-256 token digest and sets the raw token in the session cookie. Reads check the database entry and its expiration, which is inclusive of the deadline. An unknown or expired session gets 401 and an expired cookie; an expired record is deleted on use. The returned identity contains ID and email. |
| Cookie                | [Session helpers](../src/lib/auth/sessions.ts)                                                 | `session`, HttpOnly, SameSite=Lax, path `/`, Secure in production, 30-day expiration. No explicit Domain is set.                                                                                                                                                                                                                                |
| Logout                | [Logout](../src/app/api/auth/logout/route.ts)                                                  | Deletes the matching session and expires its cookie. Logging out without a cookie also returns 200. This operation targets the current session.                                                                                                                                                                                                 |
| Navigation            | [Proxy](../src/proxy.ts)                                                                       | Uses cookie presence for redirects. Its matcher covers pages. Each protected API handler must validate the session separately.                                                                                                                                                                                                                  |
| Request integrity     | [Proxy](../src/proxy.ts) and [request-integrity](../src/lib/request-integrity.ts)              | Every `/api/*` write (any method but GET, HEAD and OPTIONS) needs an `Origin` equal to the request's own origin or one in `TRUSTED_ORIGINS`, else 403 `FORBIDDEN_ORIGIN`. A write body must be declared `application/json`, else 415 `UNSUPPORTED_MEDIA_TYPE`. Both run before any handler (BF-14). There is no CSRF token.                     |
| Skill and goal access | [Skills](../src/app/api/skills/route.ts) and [isolation tests](../tests/api/isolation.test.ts) | Skill queries and writes use the authenticated user's ID. Goal creation locks the owned parent skill. Goal PATCH requires both the goal and its parent skill to belong to the user. See the ownership transition below.                                                                                                                         |

## Threat model

| Boundary                             | What could go wrong                                                       | Required outcome                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Browser to account endpoints         | Repeated login attempts, exposed credentials or use of an expired session | Bound authentication attempts, protect credentials and require a valid server-side session. |
| Browser to write endpoints           | Another origin triggers an unintended action using ambient cookies        | Accept only authorized, intentional writes from the supported client.                       |
| Account to resource                  | A user reads or modifies another person's goal, including archived data   | Every read, mutation and aggregate is scoped to the signed-in owner.                        |
| Stored text to browser               | A name or description is interpreted as executable content                | Display personal content as plain text.                                                     |
| Application to database              | Retries or concurrent edits duplicate rewards or lose credit              | Preserve one consistent result for the goal, skill and archive state.                       |
| Local development and CI to database | A seed, migration or test targets valuable data                           | Isolate credentials and verify the actual destination before writes.                        |

## Requirements for each protected operation

1. Resolve identity on the server. A cookie value, client-provided user ID, selected skill or hidden UI control never establishes permission.
2. Validate the requested action, path parameters, query and body. Accept only the fields needed for that action. Reject client-supplied owner IDs, XP amounts, credit counts, level and server timestamps.
3. Check access to the specific resource, including its parent, before returning details or state-dependent errors. Apply the same rule to archive previews, counts, restores and nested responses.
4. Recheck relevant permissions and state within the write transaction. Return only the fields defined by the response contract. Keep password hashes, token digests and internal errors out of JSON.
5. Return 401 for missing or invalid identity. For authenticated lookups use the same 404 result for a missing or foreign object. Return a 409 archive conflict only after ownership is established.

### Authorization matrix

| Operation                       | Required scope                                                                                | Result to verify                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Register, log in, log out       | Public entry points with browser write protection. Logout acts on the presented session only. | Login creates a session. Logout revokes it and remains safe to repeat.  |
| Read identity                   | Current valid session                                                                         | Return only that user's public account fields.                          |
| List skills or read a summary   | Current account, including nested goals and aggregate queries                                 | No records or counts from another account, even with an archive filter. |
| Create a skill with goals       | Server assigns the owner and binds children to the new parent                                 | Invalid input leaves no partial skill or goals.                         |
| Create or change a goal         | Current owner of the parent skill and the goal                                                | A foreign or missing resource leaves both accounts unchanged.           |
| Change rank, archive or restore | Owner of the selected skill or goal                                                           | Reject changes to children of an archived skill until it is restored.   |

The last three rows include proposed operations. During the [ownership transition](DATABASE.md), require both the current goal owner and its parent owner to match the session. Stop and reconcile inconsistent records before removing the redundant owner column. After migration, scope goals through the required parent skill. Keep account checks on every query even when IDs are hard to guess.

## Browser and account controls to verify before public release

### Credentials and sessions

- Validate actual strings before normalization. Document the password policy in the API and UI. Preserve the password exactly as entered. For bcrypt, check the implementation's UTF-8 byte limit and reject overlong new passwords explicitly. Plan compatibility for existing accounts before changing login behavior.
- For registration, decide whether the product accepts disclosing an existing account through the current 409 response. For a public service, prefer a generic outcome with a usable account recovery path. Coordinate any response change with the form and API tests.
- Apply bounded throttling to login and registration. Combine an account signal with a trusted request-source signal. Share counters across application instances. Define limits from expected traffic and a recovery window. Avoid permanent lockout. Document 429 and retry guidance before rollout.
- Enforce expiration on the server even if a cookie remains. Treat a session as expired when its deadline is reached. Define idle and absolute lifetime policies before release. Clean up expired records independently of request-time validation.
- Verify the production cookie over HTTPS. Clear stale cookies through a server response when the session is invalid. On a 401, discard the previous account's UI state and provide a working route back to login. Verify the proxy does not redirect the user back to a stale dashboard.
- Revoke affected sessions after a future credential reset or confirmed compromise. Keep single-session logout distinct from signing out everywhere.

### Cross-site request forgery (CSRF)

The browser sends the session cookie automatically. Use SameSite as an additional layer. Proposed browser policy for POST, PATCH and any future state-changing method, including authentication and logout:

- Validate the exact request origin against trusted application origins configured per environment. Include scheme, host and port. Define a deny-by-default policy for missing or untrusted origin signals.
- Require a server-validated CSRF token for browser writes. Bind it to the session or a pre-login context and refresh it when the login session changes. Never place it in a URL or log.
- Require the expected content type on requests carrying JSON. Keep GET requests free of mutations. Restrict credentialed cross-origin access to reviewed origins.
- Update the client, test helpers and [API contract](API.md) together before enabling enforcement. Proposed errors are 403 for a failed request-origin or token check and 415 for unsupported request media.

**Implemented in BF-14 (2026-12-22):** the origin and content-type checks, with 403 `FORBIDDEN_ORIGIN` and 415 `UNSUPPORTED_MEDIA_TYPE` ([API](API.md#request-integrity)). The trusted origin is the one the request was addressed to, derived from `Host` or the hosting proxy's forwarded headers, plus the optional `TRUSTED_ORIGINS` list. A cross-site page cannot set those headers on a victim's request, so no per-environment configuration is required and Vercel previews work unchanged. Missing and `null` origins are denied. A CSRF token is not implemented: with an exact origin check, JSON-only bodies and SameSite=Lax it is not required for the pilot. Reconsider it if the app ever accepts writes from other origins.

### Input, output and storage

- Define maximum lengths for names and descriptions, body size and nested goal count. Reject malformed JSON, invalid ranks and incompatible edit commands before writing. Report stable error codes and field names without echoing private values.
- Render names, descriptions and error messages as text through React. Avoid raw HTML and unreviewed URL destinations. If rich text is introduced, define an allowlist and a maintained sanitizer before rendering it.
- Use Prisma's structured queries and parameterized values. Keep database clients, secrets and privileged configuration in server modules. Explicitly select fields for API responses.
- Keep personal responses out of shared caches. Verify private API cache headers and account switching in the deployed environment. Review HTTPS, framing restrictions and a Content Security Policy with the actual assets before enforcement.

## Progress and archive integrity

The [progression rules](GAMIFICATION.md) are business requirements. Only the server assigns a reward. Changing rank affects future awards. Archiving preserves prior credit. Restoring a skill preserves each goal's previous archive flag.

- Replace the current toggle with explicit desired completion state as a coordinated API change. An identical retry must not grant another award. A lost response must not prompt a blind retry of the current toggle.
- Serialize writes per skill or use equivalent concurrency control. Check the latest ownership, rank and archive state together. Commit only a complete change. A failed transaction leaves progress and completion unchanged.
- Test simultaneous updates to separate goals in one skill. Verify both contributions survive. A rank change cannot reprice historical work. Keep archived completions in credit calculations even when active lists omit them.

## Operations and incident response

- Keep development, disposable test and production credentials separate. Check the effective destination for both `DATABASE_URL` and `DIRECT_URL` without printing secrets. Follow [database safety](DATABASE.md) before migrations, seeds or test cleanup.
- Use a runtime database role with only the permissions the app needs. Keep migration privileges separate. Review dependency and lockfile changes, including lifecycle scripts. Use the [development guide](DEVELOPMENT.md) for the Prisma compatibility issue.
- Record authentication outcomes, throttling, rejected access and failed transactions using event type, time, request ID and a minimal internal identifier where necessary. Exclude passwords, cookies, tokens, connection strings, raw bodies and personal goal text. Restrict access and set a retention period.
- For a reported exposure, document the affected environment and time range privately. Revoke affected sessions or rotate the relevant secret, verify revocation and inspect redacted logs. Add a regression check and record the resolution. Never put credentials or personal records in a public issue.

## Acceptance checks

The [auth](../tests/api/auth.test.ts), [skills](../tests/api/skills.test.ts), [goals](../tests/api/goals.test.ts), [archive](../tests/api/archive.test.ts) and [isolation](../tests/api/isolation.test.ts) suites cover session lifecycle, rejected input and two-account cases. The checklist below defines evidence to collect. An unchecked item makes no claim about runtime behavior.

Use synthetic accounts and an isolated test database as described in [Testing](TESTING.md). For denied writes, assert both the response and unchanged stored data.

| ID     | Check               | Expected evidence                                                                                                            |
| ------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Session lifecycle   | Current identity works after login. Expired and logged-out sessions return 401. A stale cookie does not block a fresh login. |
| SEC-02 | Account isolation   | Two accounts see only their own records and counts. A foreign ID produces the same 404 as an absent ID.                      |
| SEC-03 | Request integrity   | Valid browser writes succeed. A rejected origin or missing required token leaves no changes.                                 |
| SEC-04 | Input and rendering | Invalid types and forbidden fields are rejected. Names containing markup display as literal text.                            |
| SEC-05 | Abuse controls      | The configured limit and recovery window behave consistently across instances. Normal access resumes after the window.       |
| SEC-06 | Progress integrity  | Duplicate, concurrent and failed completion requests preserve correct credit. Archive and restore preserve prior rewards.    |
| SEC-07 | Privacy             | Responses, shared caches, logs and CI output contain no secrets or cross-account data.                                       |
| SEC-08 | Deployment          | HTTPS, cookie flags, cache behavior, browser headers and database role permissions are verified in the intended environment. |

### BF-12 verification record (2026-12-22)

Local evidence on Windows 11 and Node 26.8.1 against the disposable test database: `pnpm test` (203/203) and a headless Chrome check against `next dev` (21/21). "Verified" means exercised locally, not in a deployed environment.

| ID     | Status             | Evidence and gaps                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Verified           | [Auth tests](../tests/api/auth.test.ts): logout revokes only the presented session and stays safe to repeat; a logged-out write returns 401 and stores nothing; expired and unknown sessions return 401 with an expired cookie; a stale cookie does not block login. [Expiry unit tests](../tests/unit/session-expiry.test.ts) cover the deadline. Browser: expiry, revocation and a forged cookie each end on a usable login page. Fixed: a stale cookie used to trap the browser on a dashboard error because the proxy redirected `/login` back to `/app`. Not defined: idle timeout, absolute lifetime and background cleanup of expired records. |
| SEC-02 | Verified           | [Isolation tests](../tests/api/isolation.test.ts): two seeded accounts list only their own skills, goals and progress in every scope. Every skill and goal command and goal creation against another account's active, archived and archived-parent records returns the same 404 body as a missing ID, and both accounts' stored rows stay identical. A body cannot choose the owner. Restored data stays private. Browser: after Sign Out, a second account sees none of the first account's data and its session gets 404 for the first account's skill. Fixed: goal PATCH now also checks the goal's own owner column.                             |
| SEC-03 | Verified locally   | BF-14: [request integrity tests](../tests/api/request-integrity.test.ts) send every write route, including login, registration and logout, from a foreign, `null` and missing origin, and with text, form, multipart and missing content types. Each gets 403 or 415 and the owner's skills, goals and sessions stay identical; no session is issued or revoked. Reads stay unrestricted. [Unit tests](../tests/unit/request-integrity.test.ts) cover port and scheme mismatches, look-alike hosts and forwarded headers. No CSRF token (see above). Still needs the deployed check in the 0.4.1 exit check.                                          |
| SEC-04 | Partially verified | Auth, skill creation, skill PATCH and goal routes reject malformed JSON, other types and unknown or server-owned fields (fixed for auth and skill creation, which used to coerce or ignore them). Browser: markup in a skill name, description and goal name renders as literal text and runs no script. Missing: length limits for text, body size and goal count.                                                                                                                                                                                                                                                                                   |
| SEC-05 | Not implemented    | No login or registration throttling.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| SEC-06 | Verified           | BF-07 and BF-10 cases for duplicate, concurrent and failed writes, plus BF-12: concurrent own and foreign writes from two accounts keep each account's credit, and goal creation waits for the skill lock so a concurrent archive wins (fixed: it could create a goal under an archived skill).                                                                                                                                                                                                                                                                                                                                                       |
| SEC-07 | Partially verified | API responses contain no owner IDs, password hashes, token digests or legacy progress fields, and `/me` returns exactly `id` and `email`. Every `/api/*` response carries `Cache-Control: private, no-store` from [next.config](../next.config.ts), added after BF-13 found none; checked by the isolation tests and on `next start`. A deployed cache layer still needs SEC-08. Logs and CI output were not reviewed.                                                                                                                                                                                                                                |
| SEC-08 | Not verified       | Requires the intended deployment. BF-13 saw HttpOnly, Secure, SameSite=Lax and path `/` on the local production cookie only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Reference material

These OWASP guides inform the proposed controls. They do not certify the implementation.

- [Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [Password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [Session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [REST security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) · [XSS prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html) · [Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
