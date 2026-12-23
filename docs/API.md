# beetForge REST API

[Contributor guide](../AGENTS.md) · [Sessions](SECURITY.md) · [Architecture](ARCHITECTURE.md) · [Data model](DATABASE.md) · [XP rules](GAMIFICATION.md)

## 1. Current contract

Reviewed on 2026-12-22 against the [route handlers](../src/app/api/), [dashboard](../src/app/app/page.tsx) and [API tests](../tests/api/) after BF-12. Examples use illustrative IDs and timestamps.

**A skill and its initial goals are created in one request** (BF-08). `POST /api/skills` takes optional `goals`, validates the whole draft first and saves everything or nothing. Both create routes reject `isCompleted` in a new goal.

**Goal PATCH takes exactly one command** (BF-07, BF-09, BF-10): `{"isCompleted": boolean}`, `{"goalName": string}` or `{"archived": boolean}`. Anything else, including the former bodyless toggle, an empty body and several commands at once, is rejected with 400. **Skill PATCH edits name, description and rank** (BF-09) **or archives and restores the skill** (BF-10). **The skill list takes `scope`** (BF-10).

Every `/api/*` response carries `Cache-Control: private, no-store`, so personal data and session responses stay out of browser and shared caches. Use the same origin and the `/api` prefix shown below. Send JSON bodies with `Content-Type: application/json`; writes are rejected otherwise (see [request integrity](#request-integrity)). Replace path parameters such as `:skillId` with the saved ID. IDs are opaque strings. Timestamps in JSON are ISO 8601 strings.

### Request integrity

BF-14 (SEC-03). The [proxy](../src/proxy.ts) checks every `/api/*` request with a method other than GET, HEAD and OPTIONS before any handler runs, using [request-integrity](../src/lib/request-integrity.ts). This covers registration, login and logout. Reads are not restricted.

| Check                                                                                                                                                                                                         | Rejection                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `Origin` equals the origin the request was addressed to (scheme, host and port, from `X-Forwarded-Proto`/`X-Forwarded-Host` or `Host`), or one listed in `TRUSTED_ORIGINS`. A missing or `null` origin fails. | 403 `{"error":"Request origin is not allowed","code":"FORBIDDEN_ORIGIN"}`                   |
| A request carrying a body (nonzero `Content-Length` or `Transfer-Encoding`) declares `Content-Type: application/json`, parameters such as `charset` allowed.                                                  | 415 `{"error":"Send the request body as application/json","code":"UNSUPPORTED_MEDIA_TYPE"}` |
| `Content-Length` is at most 16384 bytes (BF-16).                                                                                                                                                              | 413 `{"error":"Request body must be at most 16384 bytes","code":"PAYLOAD_TOO_LARGE"}`       |

The checks run in this order. A rejected request reaches no handler, so it stores nothing, issues no session and revokes none. Browsers send `Origin` on same-origin `fetch` writes, so the dashboard and forms need no change. Non-browser clients, including the [test helper](../tests/helpers/http.ts), must send the application's origin. `TRUSTED_ORIGINS` is an optional comma-separated list of extra origins for an environment; invalid entries are ignored. No deployment needs it today. The size check reads only the declared length: a chunked body without `Content-Length` passes the proxy and is still bounded by the field limits below and the hosting platform's request limit.

### Input limits

BF-16 (SEC-04). The handlers and forms share the limits in [limits.ts](../src/entities/skill/limits.ts). Lengths count UTF-16 code units after trimming, as the HTML `maxLength` attribute does, so a value the form accepts is never rejected. A longer value returns 400 `INVALID_INPUT` with `field`, for example `{"error":"Skill name must be at most 20 characters","code":"INVALID_INPUT","field":"skillName"}`, and stores nothing.

| Input                                            | Limit       | `field`                           |
| ------------------------------------------------ | ----------- | --------------------------------- |
| Skill name, on creation and PATCH                | 20          | `skillName`                       |
| Description, on creation and PATCH               | 500         | `description`                     |
| Goal name, on creation, in a draft and on rename | 40          | `goalName` or `goals[i].goalName` |
| Goals in one skill draft                         | 20          | `goals`                           |
| Request body                                     | 16384 bytes | none, 413 from the proxy          |

Existing longer values stay readable and editable: a PATCH checks only the fields it sends. Credentials have no field limit beyond the body size.

### Authentication

| Method and path           | Body        | Success                                  | Expected failures                                                                                   |
| ------------------------- | ----------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `POST /api/auth/register` | Credentials | 201 `{ user: { id, email, createdAt } }` | 400 invalid body, missing email or short password, 409 email already registered, 429 `RATE_LIMITED` |
| `POST /api/auth/login`    | Credentials | 200 `{"ok":true}` and a session cookie   | 400 invalid body or missing credentials, 401 incorrect credentials, 429 `RATE_LIMITED`              |
| `GET /api/auth/me`        | None        | 200 `{ user: { id, email } }`            | 401 absent, expired or invalid session                                                              |
| `POST /api/auth/logout`   | None        | 200 `{"ok":true}` even without a cookie  | No session required                                                                                 |

Example credentials for a disposable test account

```json
{
  "email": "learner@example.test",
  "password": "example-only-42"
}
```

Registration does not log the user in. Both handlers trim and lowercase email. Registration checks that the normalized email is nonempty and the password has at least eight characters. The handler does not check email syntax. Both handlers require a JSON object whose `email` and `password` are strings. Malformed JSON, another body shape or another type returns 400 without a session (BF-12). Concurrent registrations of the same email create one account: one request returns 201 and the others 409.

#### Authentication throttling

BF-15 (SEC-05), limits agreed on 2026-12-22. Each counter has a fixed window opened by its first attempt; when the window has passed the count starts again, so there is no permanent lockout. Counters are shared by all instances through the `AuthThrottle` table ([throttle.ts](../src/server/auth/throttle.ts)).

| Action       | Per normalized email | Per client IP     | What counts                                                                                                  |
| ------------ | -------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Login        | 10 per 15 minutes    | 30 per 15 minutes | Failed attempts. A successful login clears the email counter and takes its attempt back from the IP counter. |
| Registration | 5 per hour           | 10 per hour       | Every attempt with a valid body, duplicates included.                                                        |

An attempt is counted before the account lookup and bcrypt, atomically, so concurrent requests cannot pass the limit together. Over a limit the response is 429 `{"error":"Too many attempts. Try again in N minutes.","code":"RATE_LIMITED"}` with `Retry-After` in seconds until the longest affected window ends; no session is issued and no account is created, also for correct credentials. A body rejected with 400 is not counted. The client IP is the first `X-Forwarded-For` entry, which Vercel overwrites with the connecting address; without it `X-Real-IP`, then one shared `unknown` bucket. The login and registration forms show the `error` text.

Login sets the `session` cookie for 30 days with HttpOnly, SameSite=Lax, path `/` and Secure in production. Same-origin browser requests use the cookie automatically. Non-browser test clients must retain it between requests. Logout removes the matching session and expires the cookie when present. Other sessions of the same account stay valid. A session is expired once its deadline is reached. A protected request with an unknown or expired session returns 401, expires the cookie in that response and deletes an expired record, so the [proxy](../src/proxy.ts) no longer redirects the browser from `/login` to a dashboard it cannot load. On a 401 the dashboard navigates to `/login`. See [session implementation](../src/lib/auth/sessions.ts).

### Skills and goals

All operations below require a valid session. Missing or invalid sessions return 401. A single-resource lookup returns 404 for a missing resource or another user's resource.

| Method and path                   | Request body | Success                                      | Additional failures                                                        |
| --------------------------------- | ------------ | -------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /api/skills?scope=`          | None         | 200 `{ skills: SkillView[] }`                | 400 `INVALID_INPUT` for an unknown scope                                   |
| `POST /api/skills`                | CreateSkill  | 201 `{ skill: SkillView }`                   | 400 `INVALID_INPUT` with `field`                                           |
| `POST /api/skills/:skillId/goals` | NewGoal      | 201 `{ goal: CreatedGoal }`                  | 400 `INVALID_INPUT` with `field`, 404 `NOT_FOUND`, 409 `ARCHIVED_RESOURCE` |
| `PATCH /api/skills/:skillId`      | SkillCommand | 200 `{ skill: SkillView, changed: boolean }` | 400 `INVALID_INPUT`, 404 `NOT_FOUND`, 409 `ARCHIVED_RESOURCE`              |
| `PATCH /api/goals/:goalId`        | GoalCommand  | 200 GoalResult                               | 400 `INVALID_INPUT`, 404 `NOT_FOUND`, 409 `ARCHIVED_RESOURCE`              |

TypeScript notation below describes JSON over HTTP. These are documentation types. The create and PATCH routes reject other value types; only rank is normalized to upper case.

```ts
type Rank = "S" | "A" | "B" | "C";
type Credentials = { email: string; password: string };
type NewGoal = { goalName: string }; // no other fields
type CreateSkill = { skillName: string; description?: string | null; rank?: Rank; goals?: NewGoal[] };
type SkillEdit = { skillName?: string; description?: string | null; rank?: Rank }; // at least one field
type SkillCommand = SkillEdit | { archived: boolean }; // archive alone
type GoalCommand = { isCompleted: boolean } | { goalName: string } | { archived: boolean }; // exactly one key
type GoalRow = { id: string; goalName: string; isCompleted: boolean };
type GoalView = GoalRow & { skillId: string; completedAt: string | null; archivedAt: string | null };
type Progress = {
  level: number; // 1 + floor(creditedGoals / 4)
  creditedGoals: number; // completed goals, including archived ones
  goalsInLevel: number; // creditedGoals mod 4
  goalsPerLevel: 4;
  totalSkillXp: number; // sum of frozen rewards
  archivedCredits: number; // individually archived goals among creditedGoals
};
type SkillView = {
  id: string;
  skillName: string;
  description: string | null;
  rank: Rank;
  archivedAt: string | null;
  createdAt: string;
  goals: GoalView[]; // the saved initial goals in the create response
  progress: Progress;
};
type CreatedGoal = GoalRow & { createdAt: string };
type GoalResult = { goal: GoalView; progress: Progress; changed: boolean; xpDelta: number };
```

- The list returns `{"skills":[]}` for a new account. Skills and nested goals are ordered by ascending creation time. There is no pagination. `scope` selects skills by their own archive state: `active` (default), `archived` or `all`. Every scope lists only individually unarchived goals, also inside an archived skill. The dashboard reads `scope=all`. `progress` is derived on every read from completed goals and their frozen rewards. The legacy `level`, `currentXp` and `nextLevelXp` columns are no longer returned.
- Skill creation trims the name and description. A blank description becomes null. Omitted or null rank defaults to B in the handler. The schema default is C. The handler uppercases rank without trimming it. A non-string `skillName`, `description` or `rank` returns 400 with that `field`, and so does a value over its [limit](#input-limits) or any other top-level field, such as `userId` or `level`, because the server assigns the owner and derives progress (BF-12).
- Skill creation validates the complete draft before writing and reports the first invalid input, for example `{"error":"Goal name is required","code":"INVALID_INPUT","field":"goals[1].goalName"}`. `goals` may be omitted or empty. Each entry must be an object whose only field is a nonblank string `goalName`. `isCompleted` is rejected because new goals always start open (BF-04), and so is any other field. The skill and all goals are saved in one transaction: a failed goal write stores nothing. The response returns the goals with their IDs in draft order.
- Goal creation applies the same NewGoal rules, so `field` is `goalName`, `isCompleted` or the unknown key. Malformed JSON on either create route returns 400 `INVALID_INPUT` after authorization and resource checks: without `field` on skill creation, which also rejects any non-object body, and with `field:"goalName"` on goal creation. Goal creation takes the same skill row lock as other writes and checks ownership and the archive state under it, so a goal is never added to a skill archived concurrently (BF-12).
- Creates are not idempotent. The [dashboard](../src/app/app/page.tsx) closes the form only after a confirmed save. After a network failure, a 5xx or an unreadable success it rereads `GET /api/skills` and treats a new skill (or goal) with the submitted names as saved. If the list cannot be read either, it checks again before sending the next create, so resubmitting an unchanged draft whose response was lost does not save it twice.
- Skill PATCH applies one or more of `skillName`, `description` and `rank`. Omitted fields stay unchanged; a null or blank description clears it, and rank is uppercased. An empty patch, unknown fields and invalid types return 400 with `field` where it applies. A missing or foreign skill returns 404. `changed` is false when every value already matched. The edit takes the same skill row lock as goal changes. A new rank applies only to goals completed afterwards: completed goals keep their frozen reward, and progress is unchanged by the edit itself.
- `{"goalName": string}` renames a goal after trimming it. It never changes completion or credit, so `xpDelta` is 0. A blank name returns 400 with `field:"goalName"`.
- Goal PATCH requires both the goal and its parent skill to belong to the session user. A missing or foreign goal returns 404 with the same body. Changes to one skill are serialized with a row lock. The first completion freezes the reward at the skill's current rank (C/B/A/S = 25/50/75/100). Reopening keeps it dormant, and completing again restores the same amount. `xpDelta` is the effect of this request. Repeating the current state returns `changed:false` and `xpDelta:0`. A failed write changes nothing and returns 500 `INTERNAL_ERROR`. Under an archived skill every goal command and goal creation returns 409 `ARCHIVED_RESOURCE`. An archived goal accepts only `{"archived":false}`; completion and rename return 409.
- `{"archived": boolean}` archives or restores a goal or a skill. It must be sent alone. Archiving hides without touching completion, so credit and XP stay in `progress` (`archivedCredits` counts the hidden share) and `xpDelta` is 0. Restoring awards nothing. A skill's flag never changes its goals' own flags, so restoring a skill shows exactly the goals that were visible before. Repeating the current state returns `changed:false`. Archive commands take the same skill row lock as completions, so concurrent archive and reopen requests apply in some order and never lose credit. There is no physical deletion.
- The [dashboard](../src/app/app/page.tsx) sends the desired state, renders the returned goal and `progress`, and reloads the list after a failed or uncertain request.

### Walkthrough using the current API

After login, send `POST /api/skills` with this body.

```json
{
  "skillName": "Networking",
  "description": "Read a packet capture",
  "rank": "B",
  "goals": [{ "goalName": "Identify a TCP handshake" }]
}
```

To add a goal later, use the returned `skill.id` in `POST /api/skills/:skillId/goals`.

```json
{ "goalName": "Match a DNS response to its query" }
```

Use the returned `goal.id` in `PATCH /api/goals/:goalId` with `{"isCompleted":true}`. A successful response for the first completion in a B skill looks like this.

```json
{
  "goal": {
    "id": "goal_1",
    "skillId": "skill_1",
    "goalName": "Match a DNS response to its query",
    "isCompleted": true,
    "completedAt": "2026-12-21T20:05:00.000Z",
    "archivedAt": null
  },
  "progress": { "level": 1, "creditedGoals": 1, "goalsInLevel": 1, "goalsPerLevel": 4, "totalSkillXp": 50 },
  "changed": true,
  "xpDelta": 50
}
```

The PATCH can be retried safely with the same body. After an uncertain result, read `GET /api/skills` before taking another action. Repeating a POST can create a second record.

### Current errors

Every write can also fail with 403 `FORBIDDEN_ORIGIN`, 413 `PAYLOAD_TOO_LARGE` or 415 `UNSUPPORTED_MEDIA_TYPE` from the [request integrity](#request-integrity) check. Explicit handler errors use a string, for example `{"error":"Skill not found"}`. The goal PATCH and both create routes also return a stable `code` (and `field` for invalid input) from [api-errors](../src/lib/api-errors.ts), for example `{"error":"Goal not found","code":"NOT_FOUND"}`. Other handlers adopt codes as they change. Login and registration pages render `data.error`. Unexpected errors return 500 with a JSON body from every handler (BF-20): `{"error":"server error"}` from login and registration, and `{"error":"server error","code":"INTERNAL_ERROR"}` elsewhere (skill creation says "error creating skill"). The server logs the failure without its message (see [SECURITY](SECURITY.md#operations-and-incident-response)). Check the HTTP status before relying on the body.

## 2. Proposed MVP contract

**Design only, except where noted.** Completion, rename and archive via goal PATCH, skill edits and archive via skill PATCH, the list `scope`, `Progress`, `GoalView`, `GoalResult` and creating a skill with initial goals are implemented (section 1). The detail route and its `goals` filter are not. The remaining payloads and query filters require implementation. Keep authentication paths unchanged. The decisions in [Product](PRODUCT.md) govern behavior. Endpoint shapes, archive filters and optional reward policies below are proposals.

### Read and write operations

Use PATCH with an explicit desired value for reversible changes. Do not expose a permanent DELETE operation in the MVP. Omitted fields remain unchanged. Reject unknown fields, empty patches, invalid types and attempts to write ownership, reward amounts, levels or timestamps. Derive the owner from the session.

| Method and path                   | Proposed input                               | Success                                      |
| --------------------------------- | -------------------------------------------- | -------------------------------------------- |
| `GET /api/skills`                 | Optional `scope=active`, `archived` or `all` | 200 `{ skills: SkillView[] }`                |
| `GET /api/skills/:skillId`        | Optional `goals=active`, `archived` or `all` | 200 `{ skill: SkillView }`                   |
| `POST /api/skills`                | CreateSkill plus optional `goals: NewGoal[]` | 201 `{ skill: SkillView }`                   |
| `PATCH /api/skills/:skillId`      | Skill edits or an archive command            | 200 `{ skill: SkillView, changed: boolean }` |
| `POST /api/skills/:skillId/goals` | NewGoal                                      | 201 GoalResult                               |
| `PATCH /api/goals/:goalId`        | Exactly one goal command                     | 200 GoalResult                               |

Default both filters to `active`. Skill scope selects parents. List items include individually unarchived goals, even in an archived skill preview. On the detail route, the goals filter selects children by their own archive state. The owner can fetch an archived skill by ID. An archived parent makes its children read-only. The progress object always covers all credited goals, including archived ones.

### Proposed DTOs

```ts
type NewGoal = { goalName: string };
type Progress = {
  level: number;
  creditedGoals: number;
  goalsInLevel: number;
  goalsPerLevel: 4;
  totalSkillXp: number;
};
type GoalView = GoalRow & {
  skillId: string;
  completedAt: string | null;
  archivedAt: string | null;
};
type SkillView = {
  id: string;
  skillName: string;
  description: string | null;
  rank: Rank;
  archivedAt: string | null;
  goals: GoalView[];
  progress: Progress;
};
type GoalResult = {
  goal: GoalView;
  progress: Progress;
  changed: boolean;
  xpDelta: number;
};
```

`Rank`, `GoalRow` and `CreateSkill` are defined in section 1. Keep B as the omitted API rank for compatibility. Validate nonblank trimmed names. A null description clears it. New goals always start open. Reject `isCompleted` in a new goal with 400 `INVALID_INPUT` ([decided](GAMIFICATION.md#reward-and-display-policy-bf-04-decided-2026-12-21) in BF-04).

### Create a skill with initial goals

Proposed request to `POST /api/skills`

```json
{
  "skillName": "Networking",
  "rank": "B",
  "goals": [
    { "goalName": "Match a DNS response to its query" },
    { "goalName": "Identify a TCP handshake" }
  ]
}
```

Implemented in BF-08 as described in section 1. Validate the full draft before writing. Save the skill and all goals atomically. Return the assigned IDs. If one goal fails validation, save nothing and identify the invalid field. Keep the user's draft available. Do not automatically retry creates without server-side deduplication. A transaction alone cannot identify a repeated submission.

### Edit, complete, archive and restore

| Intent      | Resource      | Example body                                             | Effect                                                                                 |
| ----------- | ------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Edit skill  | Skill         | `{"skillName":"Networks","description":null,"rank":"S"}` | Apply one or more edits. Only future awards use the new rank.                          |
| Rename goal | Goal          | `{"goalName":"Explain the TCP handshake"}`               | Preserve completion and credit.                                                        |
| Complete    | Goal          | `{"isCompleted":true}`                                   | Apply one credit if open.                                                              |
| Reopen      | Goal          | `{"isCompleted":false}`                                  | Reverse the original credit. Level may drop.                                           |
| Archive     | Skill or goal | `{"archived":true}`                                      | Preserve rewards. A skill hides its children without changing their own archive flags. |
| Restore     | Skill or goal | `{"archived":false}`                                     | Restore prior visibility and completion without awarding XP.                           |

Archive commands must be sent alone. Repeat requests for the same state return 200 with `changed:false`. Reject other edits to archived resources with 409. A child of an archived skill cannot be changed or created until the parent is restored. Check ownership before reporting archive conflicts.

### Worked completion response

With three B credits at the suggested 50 XP rate, `PATCH /api/goals/goal_4` with `{"isCompleted":true}` would return 200 and the following body.

```json
{
  "goal": {
    "id": "goal_4",
    "skillId": "skill_1",
    "goalName": "Explain the TCP handshake",
    "isCompleted": true,
    "completedAt": "2026-12-21T20:05:00.000Z",
    "archivedAt": null
  },
  "progress": {
    "level": 2,
    "creditedGoals": 4,
    "goalsInLevel": 0,
    "goalsPerLevel": 4,
    "totalSkillXp": 200
  },
  "changed": true,
  "xpDelta": 50
}
```

An immediate identical retry returns the saved state with `changed:false` and `xpDelta:0`. The response reports the effect of this request. Reopening that goal after a rank change reverses 50 XP. The proposed repeat-completion policy restores that same 50 XP. Rename, archive and restore return zero delta. Use the returned progress instead of incrementing XP in the browser.

Coordinate writes on the same skill. Recheck ownership, archive state and completion inside the transaction. Return the committed result. A retry that arrives after a newer opposite action is a stale write. Serialize client actions and refresh after uncertain results. Multi-client conflict detection would require an additional revision mechanism.

### Proposed errors

Keep `error` as a human-readable string for existing forms. Add a stable `code` for branching and an optional `field` for invalid inputs.

```json
{ "error": "Goal name is required", "code": "INVALID_INPUT", "field": "goals[1].goalName" }
```

| Status | Code                   | Client action                                                                               |
| ------ | ---------------------- | ------------------------------------------------------------------------------------------- |
| 400    | INVALID_INPUT          | Correct malformed JSON, a missing field, unsupported filter or incompatible patch commands. |
| 401    | UNAUTHORIZED           | Reauthenticate. On login, use INVALID_CREDENTIALS for a rejected credential pair.           |
| 403    | FORBIDDEN_ORIGIN       | Implemented (BF-14). Send writes from the application's origin.                             |
| 404    | NOT_FOUND              | Treat missing and foreign resources identically. Refresh the visible list.                  |
| 409    | ARCHIVED_RESOURCE      | Refresh or restore the parent before editing.                                               |
| 409    | EMAIL_IN_USE           | Handle an existing registration.                                                            |
| 413    | PAYLOAD_TOO_LARGE      | Implemented (BF-16). Shorten the request.                                                   |
| 415    | UNSUPPORTED_MEDIA_TYPE | Implemented (BF-14). Send the body as `application/json`.                                   |
| 429    | RATE_LIMITED           | Implemented (BF-15) for login and registration. Wait for `Retry-After` seconds.             |
| 500    | INTERNAL_ERROR         | Preserve the draft, show a generic error and reconcile before retrying.                     |

### Compatibility and verification

1. Deploy the new goal PATCH semantics with both dashboard callers and their tests. An old server ignores explicit JSON. Do not enable new clients against old handlers. Reject bodyless PATCH requests after cutover and prompt stale clients to reload.
2. Coordinate the switch from stored XP fields to `progress` with the skill list, skill creation and character display. Never infer credit from the length of a filtered goal list.
3. Verify account isolation, empty lists, malformed bodies, nested-create rollback, same-state retries, concurrent completions, rank edits and restoring a skill with an individually archived goal. Test both archive scopes and a mixed-rank level boundary.
4. Use [isolated integration tests](TESTING.md). Move an operation into section 1 only after its handler, caller and tests agree.
