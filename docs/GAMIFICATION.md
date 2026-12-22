# Skill progression

[Product](PRODUCT.md) · [Current API](API.md) · [Test strategy](TESTING.md) · [Roadmap](ROADMAP.md)

## Decisions and implementation status

A skill starts at level 1. Every four credited goals in that skill grant one level, at every rank. Rank sets the XP value of a completion. Reopening reverses credit. Removing a goal archives it and preserves earned credit.

Status on 2026-12-21 after BF-07: the calculation is implemented in [`src/entities/progression/rules.ts`](../src/entities/progression/rules.ts) with [unit tests](../tests/unit/progression.test.ts). [Explicit completion](../src/server/goals/update-goal.ts) freezes rewards and the skill list derives progress from them. Rank editing (BF-09) changes only future awards. Archiving and restoring (BF-10) hide goals and skills without changing credit; `progress.archivedCredits` reports the hidden share. See the [API](API.md).

## Rank and pace

The XP amounts below were confirmed on 2026-12-21 (BF-04). The table assumes a constant rank. XP amounts vary when rank changes. Each promotion still requires four credits.

| Skill rank | XP per goal | XP per level | Total XP entering level 5 | Total XP entering level 10 |
| ---------- | ----------: | -----------: | ------------------------: | -------------------------: |
| C          |          25 |          100 |                       400 |                        900 |
| B          |          50 |          200 |                       800 |                       1800 |
| A          |          75 |          300 |                      1200 |                       2700 |
| S          |         100 |          400 |                      1600 |                       3600 |

After three completions a C skill shows 75/100 and an S skill shows 300/400. Both bars are 75% full. The fourth completion promotes either skill. Rank changes the displayed magnitude of XP only. It gives no leveling advantage. A goal's own difficulty has no separate multiplier.

Progress is independent per skill. The character summarizes skills and completed goals. Global XP, character leveling, streaks and achievements are outside the MVP.

## Calculation

Let `N` count distinct credited goals for one skill, including completed archived goals. Changing rank affects future awards only. Archive and restore an entire skill without changing its credit or the individual archive state of its goals.

- `level = 1 + floor(N / 4)`
- `goalsInLevel = N mod 4` out of four.
- `totalSkillXp = sum(rewardXp for every credited goal)`. Never multiply the current rate by historical completions.
- `goalsToReach(L) = 4 × (L − 1)` for a target level L starting from a fresh skill.

The bar resets at each exact threshold. Recalculating from 17 credited goals yields level 5 with one credit carried forward. At 36 goals the skill enters level 10. No level cap is assumed for these examples.

## Completion and archive rules

| Operation                       | Effect on credited count | Result                                                     |
| ------------------------------- | -----------------------: | ---------------------------------------------------------- |
| Complete an open goal           |                       +1 | Add one reward.                                            |
| Complete a completed goal again |                        0 | Keep the same state, including on retries.                 |
| Reopen an active completed goal |                       −1 | Reverse its reward and recalculate the level.              |
| Reopen an already open goal     |                        0 | No credit to remove.                                       |
| Archive a completed goal        |                        0 | Hide it from active work and retain completion and credit. |
| Archive an open goal            |                        0 | Hide it without granting credit.                           |
| Repeat an archive request       |                        0 | Keep one archived record.                                  |
| Rename an active goal           |                        0 | Preserve completion and progress.                          |

Use **Archive** in the UI. Explain that completed work keeps its XP. If a completion was a mistake, reopen it before archiving. Keep archive status separate from completion. An active-list filter must never remove archived credit from a progression calculation. Proposed behavior for archived goals is read-only until restored. Restoring, if supported, preserves the previous completion state and awards nothing.

### Example at a level boundary

At rank B, four completed goals give level 2 at 0/200. Archiving one leaves three visible completed goals and one archived completion. Progress stays at level 2. Reopening a different, active completion leaves three credits and drops the skill to level 1 at 150/200. Completing it again restores level 2 at 0/200.

## Reward and display policy (BF-04, decided 2026-12-21)

- **XP rates.** C = 25, B = 50, A = 75, S = 100 per credited goal. Four credits per level at every rank.
- **Repeat completion.** The first completion freezes the reward (`rewardRank`, `rewardXp`) on the goal. Reopening deactivates it without erasing it. Completing the same goal again restores the same amount, even if the skill rank changed. See the [mixed-rank example](DATABASE.md).
- **Checked on creation.** Not supported. New goals always start open. The add-skill form has no completion checkbox and the API rejects `isCompleted` in a new goal. Completion is always a separate, explicit action.
- **Dashboard.** The completed total includes archived completions, with a separate archived subtotal. This explains why the active list may be shorter. Implemented in the character panel (BF-11).

### Worked example

A B-rank skill has three credited goals: level 1, 3/4, 150 XP. Completing a fourth goal freezes B = 50 on it: level 2, 0/4, 200 XP. The user changes the rank to S and reopens that goal: level 1, 3/4, 150 XP. Completing it again restores its frozen 50, not 100: level 2, 0/4, 200 XP. A new fifth goal earns S = 100: level 2, 1/4, 300 XP. Archiving the fourth goal hides it, while the summary still shows five completed goals, one of them archived, and 300 XP.

## Rollout decision

- **Existing data.** Resolved in BF-05 (2026-12-21): completed goals without a reward receive the current skill rank's rate, and stored legacy progress is replaced by derived progress when reads switch in BF-07. See [Database](DATABASE.md#reward-backfill-and-rollout-bf-05).

## Implementation contract for a future change

1. Send an explicit target state, e.g. `{"isCompleted":true}`. Update the dashboard, remove the initial checked-goal flow and update the existing toggle tests together. Reject missing or invalid states after the switch.
2. Authenticate the user and check ownership of both the goal and its skill. The server determines credit. Never trust client-supplied XP, ownership or level fields.
3. Serialize changes to the same skill or use equivalent transactional concurrency control. Recheck the goal state inside the transaction. Persist the state and any stored progress together. A failure must leave both unchanged.
4. Return the saved goal and skill progress. Render the server values and show reward feedback only for a committed change. A retry of the same desired state is a no-op. Guard against stale requests overwriting a more recent user decision.
5. Goal creation and completion are always separate requests. Retry a failed completion using the saved goal ID. Repeating a create request can produce two goal IDs. Use a stable creation key for retries if creation is retried automatically.

## Verification before release

- Complete the same goal twice concurrently. Expect one active credit and one completed goal.
- Complete two different goals on the same skill concurrently. Both contributions must survive, including a level crossing.
- Force a write failure. Reload and verify that neither the goal nor its skill changed.
- Attempt to change another user's goal. Verify that both accounts retain their previous progress.
- Reopen and complete the same goal repeatedly. The final total equals one completion.
- Confirm that reloading, signing back in and switching skills preserve the displayed totals.
- Test 0, 3, 4, 5, 16, 17 and 36 credits at each rank. Archive at a threshold, repeat the request, then reload. Verify that the active list shrinks exactly once and XP stays unchanged. Test concurrent archive and reopen requests in both orders.
- Run integration tests only against a dedicated disposable test database.
