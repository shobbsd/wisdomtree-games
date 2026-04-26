# Independent Lobby Phaser Physics Design

Date: 2026-04-26

## Decision

Build the next version as a laptop-only precision vertical platformer where every player has an independent run inside a shared lobby. Replace the hand-rolled gameplay physics with Phaser Arcade Physics for the playable run. Keep the multiplayer aspect as live lobby presence and live score comparison, not as a shared collision/simulation world.

This spec supersedes the earlier server-authoritative precision physics direction for the playable game feel. The server should still own lobby membership, player identity, live score ingestion, best score tracking, and leaderboard projection, but it should not be responsible for per-frame platformer collision in this pass.

## Goals

- Make the first platform and early game reliably reachable.
- Use Phaser Arcade Physics for gravity, velocity, drag, collision, and platform contact.
- Keep a precision platformer feel: manual jump, deliberate horizontal control, no automatic Doodle Jump bounce.
- Allow each player in a lobby to start, die, and restart their own run whenever they want.
- Show a live lobby leaderboard with each player's current height score, best score, and run status.
- Keep the experience scoped to laptop keyboard play.

## Non-Goals

- No mobile/touch controls.
- No synchronized round start in this pass.
- No shared multiplayer collision between players.
- No server-side per-frame physics authority for the player run.
- No account system, matchmaking, or persistent global leaderboard.
- No large asset pipeline before the core feel is fixed.

## Current Context

The current prototype already has Phaser mounted in the browser playable, an HTTP room transport, session/room management, player snapshots, and leaderboard services. It also has a hand-rolled `platformer-movement` helper and deterministic platform generation.

The immediate physics failure is reachability: the browser playable starts the human around height `4.4` and the next platform appears around `5.6`. The gap is `1.2`, while the current jump arc only has a theoretical rise of roughly `1.23`. With the current `120ms` transport tick, the jump velocity is applied on one tick and movement happens later, so the actual apex is lower than the next platform. The first jump can fail even with correct input.

## Player Run Design

Each browser client owns one active run for the local player:

- The Phaser scene simulates the local player, platforms, hazard, camera, and collisions at a fixed Arcade Physics step.
- Keyboard controls are `A`/`D` or left/right arrows for horizontal movement and `Space`/`W`/up arrow for jump.
- The controller uses manual jumping only. Landing on a platform sets grounded contact; it does not auto-bounce.
- The controller includes coyote time and jump buffering so precise play is fair without feeling loose.
- Platforms use one-way/top-surface behavior so players can land from above without side or underside snapping.
- The local run can restart immediately after death without forcing any other lobby member to restart.

Phaser Arcade Physics is the intended library because it is already installed and is a good fit for simple platformer rectangles, gravity, velocity, drag, and collision. Matter.js should remain out of scope unless future mechanics require full rigid-body simulation.

## Physics Feel Target

The controller should feel like a precision platformer, not an endless auto-bouncer:

- Jump arc should comfortably clear early platform gaps with margin.
- Horizontal acceleration should be responsive enough to correct mid-air, but not instant.
- Friction/drag should make releases readable and predictable.
- Falling should be faster than rising to avoid floatiness.
- First-platform reachability is a hard acceptance rule.
- Early platform spacing should teach the player before increasing difficulty.

Initial tuning should be exposed as named constants, for example:

- Gravity.
- Jump velocity.
- Horizontal acceleration and max speed.
- Drag/friction.
- Coyote time.
- Jump buffer time.
- Platform spacing bands by height.

## Lobby And Leaderboard Design

The lobby is persistent and shared. Players do not need to begin at the same moment.

For each player in a lobby, track:

- `playerId`
- `displayName` if available, otherwise `playerId`
- `status`: `idle`, `running`, `dead`, or `disconnected`
- `currentScore`: highest height reached in the active run
- `bestScore`: best height reached during the lobby session
- `lastUpdateAtMs`
- `runStartedAtMs`
- `runEndedAtMs` when dead

Leaderboard sorting:

1. Highest `currentScore` for active runs.
2. Highest `bestScore` as a secondary comparison.
3. Earlier `lastUpdateAtMs` as a deterministic tie-breaker.
4. `playerId` as the final tie-breaker.

The HUD should show the local current score and best score. The lobby panel should show everyone's live score, best score, and status. This preserves the multiplayer feeling without coupling players into one shared physics simulation.

## Data Flow

The intended flow is:

`keyboard input -> Phaser Arcade Physics local run -> local score projection -> HTTP score update -> SessionManager lobby projection -> live leaderboard -> browser render`

The server should accept lightweight score/run updates from each client:

- Run started.
- Score changed, throttled to a reasonable cadence.
- Run ended/death.
- Run restarted.
- Player disconnected.

The browser should continue polling or subscribing to room flow state for lobby leaderboard updates. Existing room and leaderboard services can be adapted rather than replaced.

## Architecture

Recommended boundaries:

- `PhaserRunScene`: local platformer simulation, Arcade Physics bodies, camera, platform generation, hazard, and player death/restart.
- `RunController`: keyboard input mapping, jump buffer, coyote time, and player movement tuning around Arcade Physics.
- `ScoreReporter`: throttles current/best score updates to the room transport.
- `SessionManager`: lobby membership, run status projection, live score table, and room flow state.
- `LeaderboardService`: best score recording for the lobby session.
- `HttpRoomTransport`: endpoints for joining rooms, reporting run status/score, and reading live lobby state.

The old authoritative platformer movement helper can remain temporarily for existing tests, but the browser playable should stop depending on it for the active game feel once Phaser run physics is introduced.

## Error Handling

- If Phaser fails to initialize, show a visible playable error instead of a blank canvas.
- If score updates fail temporarily, keep the local run playable and show a compact connection indicator.
- If a score update arrives out of order, ignore it using a monotonic run sequence or timestamp.
- If a player stops sending updates, mark them disconnected after the existing grace window.
- If a client reports a lower current score during the same run, preserve the highest current score for that run.

## Testing And Verification

Automated tests:

- First platform is reachable under default physics and platform spacing.
- Jump buffer and coyote time work in the run controller.
- Score projection uses highest height reached, not current falling height.
- Restart resets `currentScore` but preserves `bestScore`.
- Live leaderboard sorts active players by current score and inactive/dead players by best score tie-breaks.
- Transport rejects malformed score/run updates and preserves existing room errors.

Manual browser verification:

- Start the browser playable on a laptop viewport.
- Confirm the first platform is reachable with normal jump timing.
- Confirm horizontal correction works in air.
- Confirm no automatic bounce occurs on landing.
- Confirm death/restart only affects the local player.
- Confirm the live leaderboard updates while the local player climbs.
- Confirm another lobby player can show independent score/status without sharing the local physics scene.

## Implementation Sequence

1. Add tests for independent lobby run status, current score, best score, restart behavior, and leaderboard sorting.
2. Add room transport contracts for run start, score update, death, and restart.
3. Create a Phaser Arcade Physics run scene for the local player.
4. Implement precision movement tuning with coyote time and jump buffering.
5. Replace the browser playable's shared-world control loop with local run simulation plus score reporting.
6. Update the HUD and lobby leaderboard UI for current/best score and player status.
7. Verify with `npm test`, `npm run build`, and an in-app browser playtest.
