# beetForge product brief

[Contributor guide](../AGENTS.md) · [Gamification](GAMIFICATION.md) · [Roadmap](ROADMAP.md)

_Level up your life, one task at a time._

Serhii Buriak · The Dark Beet · [Repository](https://github.com/thedarkbeet/beetforge) · [Website](https://beetforge.thebeet.dev)

## Who this is for

The first users are the author and his partner, each tracking personal goals in a separate account. A public release is a future possibility. The project also gives the author a way to practice full-stack development, security and testing on a product he uses.

When I return after a week away, I want to see what I finished, choose what to practice next and understand how that work contributes to a skill I care about.

beetForge gives that feedback through an RPG character dashboard. A completed goal records a result the user reports. XP represents progress inside beetForge. It cannot certify real-world proficiency.

## One complete session

This example describes the target experience. See the implementation snapshot below for gaps.

1. Create **Networking** with the description “Understand what happens when a browser opens a website.”
2. Add **Identify a DNS query and its response in a sample packet capture**. The goal is done when you can point to the matching packets and explain the answer.
3. Complete the goal. See its checkmark, the XP earned and progress toward the next Networking level.
4. Return the next day. Select Networking and add **Explain the TCP handshake in the same capture** without recreating the skill.
5. Open **Piano**. Its progress is unchanged. The character overview reflects work across skills.

The first useful outcome is a saved goal the user can act on. The return visit is successful when the user can resume the same skill and choose a next step.

## Shared vocabulary

| Term        | Meaning                                                                                  | Example                                                           |
| ----------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Character   | A view of one user's progress across skills                                              | My personal dashboard                                             |
| Skill       | An area that can grow over many goals                                                    | Piano                                                             |
| Goal        | A result with a clear completion condition, owned by one user and linked to one skill    | Play the first eight bars of Für Elise at 70 BPM without stopping |
| Task        | A possible step within a goal, reserved for future use                                   | Practice the left hand separately                                 |
| Habit       | A recurring activity with a separate record for each occurrence, reserved for future use | Practice piano for 15 minutes every weekday                       |
| Skill XP    | Credit earned toward progression in one skill                                            | Credit for completing the eight-bar goal                          |
| Skill level | A milestone reached every four credited goals                                            | Piano reaches level 2                                             |

Use **Goal** for the item a user checks off. The existing `TasksTable` component displays goals. There is no separate task or habit model. A deadline specifies when an outcome is due. Recurrence specifies how often an activity repeats. Neither determines how long an objective takes.

## Implementation snapshot

Reviewed on 2026-12-21 against the local `dev` branch. This is a code review, not a runtime test.

| Area              | Current behavior                                                                                                   | Gap to close                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Accounts          | Registration, login, logout and session-based access exist.                                                        | Verify account isolation across a complete session.                                           |
| Skill creation    | The form requires a name, description, rank and at least one nonblank goal. The API accepts a skill without goals. | Separate requests can leave a saved skill with missing goals. Give the user a way to recover. |
| Goal management   | Users can select a skill and toggle its goals. The API accepts additional goals for an existing skill.             | Expose that action on the dashboard. Editing and deletion are pending.                        |
| Skill progression | The table displays stored levels and XP. Completing a goal changes only its completion flag.                       | Award credit and show level changes.                                                          |
| Character         | The name, level and XP are hardcoded in the character component.                                                   | Replace sample values with account-specific information.                                      |

Rank colors are mapped in `src/entities/rank/tokens.ts` and themed by the `--rank-*` variables in `src/app/globals.css`. S is purple, A is red, B is lime and C is yellow. Keep the rank letter visible so users can distinguish ranks without color.

## MVP decisions

**Rank means difficulty of mastery.** The user estimates how challenging a skill is to master. Rank belongs to the skill. One skill can contain both easy and challenging goals. A beginner can choose an S-rank skill at level 1.

| Rank | Suggested wording for the selector |
| ---- | ---------------------------------- |
| S    | Exceptional challenge              |
| A    | Hard                               |
| B    | Moderate                           |
| C    | Easy                               |

Rank describes the challenge. Level records progress. The MVP does not require a rank change when a skill levels up. Changing rank affects future rewards only. Earned XP keeps its original value. Every four credited goals raise that skill by one level.

**Character summary.** In the MVP, show the signed-in user's skills and completed goals. For example, with two Networking goals and one Piano goal, completing one Networking goal gives a summary of two skills and one completed goal. Each skill has its own XP and level. Global character XP and leveling are deferred.

## Acceptance scenarios

These are release criteria. They describe what must be demonstrated before calling the MVP complete.

| Scenario               | Expected result                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First visit            | A new user can register, sign in and save a skill with a first goal. No other account's data or fictional progress appears.                                                                       |
| Return visit           | After signing out and back in, the user can find the skill, see completed and open goals, and add a new goal to it.                                                                               |
| Complete a goal        | One completion gives one award to its skill. A retry or double click cannot create another award. Reloading shows the same result.                                                                |
| Reach a level          | The fourth credit raises the level and preserves all earned XP. Other skills stay unchanged.                                                                                                      |
| Read the dashboard     | With two skills and one completed goal, the character shows two skills and one completion. No global level or placeholder XP appears. The rank selector explains difficulty.                      |
| Correct a mistake      | The user can reopen an active completed goal to reverse its XP, even if this lowers the skill level. Reopening and completing it repeatedly cannot increase the net reward beyond one completion. |
| Manage entries         | The user can edit skills and goals. Removing a goal archives it and preserves any earned XP. Archive and restore a skill with its progress and previous goal visibility intact.                   |
| Recover a partial save | If one of several goals fails to save, the user can identify the missing goal and retry without duplicating the skill or saved goals.                                                             |
| Switch accounts        | A second user cannot view or change the first user's skills, goals or rewards, even by opening a saved link.                                                                                      |

## Outside the first release

Separate subtasks, recurring habits, streaks, deadlines, daily challenges, achievements, skill trees, avatar customization, social features, notifications and advanced analytics can wait. Keep the skill list and completed goals useful on their own.

## Progression design

See [Gamification](GAMIFICATION.md) for the agreed pace, archive behavior, proposed XP amounts and open rollout questions. Track implementation in the [roadmap](ROADMAP.md).
