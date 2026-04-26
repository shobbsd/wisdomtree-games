# Precision Rooftop Platformer Physics Design

Date: 2026-04-26

## Decision

Move the vertical platform game from the current Doodle Jump-style prototype toward a precision rooftop climber. The approved feel target is **Precision Run + Jump** with **manual jump only**. The approved visual direction is **City Rooftop Climb**.

The game should still preserve the current multiplayer architecture: the server/session layer remains authoritative for movement, collision, elimination, reconnect timing, scoring, and world snapshots. The browser client renders the world and sends player intent, but it does not own gameplay truth.

## Goals

- Improve physics so movement feels intentional, readable, and skill-based.
- Replace automatic bounce landings with manual jumping from platform contact.
- Make horizontal movement responsive without becoming twitchy.
- Add common platformer forgiveness mechanics: jump buffer and coyote time.
- Keep deterministic simulation suitable for multiplayer snapshots and state hashes.
- Improve the game presentation with a city rooftop climber style.
- Keep the first implementation scoped to laptop keyboard play.

## Non-Goals

- No mobile/touch implementation in this pass.
- No client-owned physics authority.
- No Phaser Arcade Physics or Matter.js as the gameplay source of truth.
- No account, matchmaking, lobby, or monetization work.
- No large asset-production pipeline. Use procedural shapes, simple sprites, or a small local asset set first.

## Current Context

The existing prototype already has:

- `MultiplayerSession` generating authoritative player and platform snapshots.
- Horizontal input, jump input, player vertical motion fields, and platform snapshots.
- `SessionManager` and `HttpRoomTransport` preserving room/session flow.
- A browser playable shell with Phaser mounting and canvas fallback.
- Compact HUD and multiplayer player rendering.

The weak spots are:

- Vertical movement still behaves like a simple thrust/bounce model.
- Landing currently implies bounce-like behavior instead of deliberate footing.
- Platforms read as generic floating ledges rather than precision landing surfaces.
- The camera and presentation are still closer to a prototype/debug view than a polished game surface.

## Physics Design

The new physics should be implemented as a deterministic platformer controller under the authoritative session model.

### Player Movement

Each player should have:

- Position: `x`, `height`
- Velocity: `horizontalVelocity` and the existing `velocity` field for vertical speed. A later rename to `verticalVelocity` is allowed only if all consumers are updated in the same change.
- Intent: `horizontalIntent`, `jumpPressed`
- Contact state: `grounded`, `lastGroundedAtMs`, `lastJumpPressedAtMs`
- Platform contact: `lastPlatformId`, `lastLandingAtMs`
- Motion state: derive `idle`, `running`, `jumping`, `falling`, `landing`, and `eliminated` from authoritative snapshot fields for rendering.

Horizontal movement should use acceleration, max speed, and friction:

- Pressing left/right accelerates the player toward a target max speed.
- Releasing input applies friction until velocity reaches zero.
- Direction changes should feel quick but not instant.
- The screen should keep horizontal wrap or edge behavior consistent with the existing multiplayer world. For this pass, keep the existing horizontal bounds unless playtesting shows wrap is required.

Vertical movement should use manual jumping:

- A player lands on top of a platform and stays grounded.
- Jump fires only from a valid grounded/coyote/buffered state.
- Jump sets upward velocity once, then gravity controls the arc.
- Releasing jump before the apex applies a deterministic short-hop gravity multiplier.
- Falling should have a terminal velocity.
- Downward gravity should be stronger than upward gravity to reduce floatiness.

### Forgiveness Mechanics

Add these deterministic timing windows:

- **Jump buffer**: if the player presses jump shortly before landing, the jump fires on platform contact.
- **Coyote time**: if the player walks off a platform, jump remains valid for a short grace window.
- **Landing tolerance**: top-surface collision should allow a small vertical epsilon so normal frame deltas do not miss platforms.

These values should be constants or session options, not hardcoded inside broad tick logic. Initial values can be conservative:

- Jump buffer: about 100 ms.
- Coyote time: about 80 ms.
- Landing epsilon: small enough to avoid side-snapping, large enough to handle normal tick deltas.

### Platform Collision

Collision should be top-surface only:

- A player lands only when moving downward and crossing a platform's top from above.
- Landing requires horizontal overlap with the platform's usable landing width.
- A player should not snap onto a platform from below or from the side.
- On landing, vertical velocity becomes zero and `grounded` becomes true.
- On jump, `grounded` becomes false and vertical velocity becomes positive.

The controller should separate collision detection from visual platform rendering, so rooftops can look richer without changing collision truth.

### Rising Hazard

The rising hazard remains authoritative and multiplayer-safe. It should be visually presented as rising floodwater with light mist from below. Elimination semantics stay the same: if the player falls into the hazard/ground threshold, the server marks the player eliminated.

## Visual Design

Use **City Rooftop Climb**:

- Platforms become rooftops, scaffold beams, ledges, vents, and construction planks.
- Background uses layered city parallax: distant skyline, nearby buildings, subtle sky/cloud layer.
- Player becomes a compact rooftop runner with clear pose states.
- Hazard becomes rising floodwater with light mist, not a flat blue rectangle.
- HUD remains compact: height, rank, players left, and connection state.
- Results and elimination overlays stay small and avoid hiding the playfield unnecessarily.

The primary visual rule is readability over decoration. Manual jumping requires landing surfaces to have strong silhouettes and obvious top edges.

## Architecture

Keep the existing authoritative flow:

`keyboard input -> HTTP transport -> SessionManager -> MultiplayerSession physics tick -> snapshot -> browser runtime -> Phaser scene render`

Proposed boundaries:

- `MultiplayerSession`: authoritative session lifecycle, player state, deterministic world snapshots, reconnect/elimination rules.
- Platformer movement helper/module: deterministic movement math, jump buffer, coyote time, gravity phases, terminal velocity, and top-surface collision.
- Platform generation helper/module: deterministic platform placement, gameplay dimensions, and visual metadata.
- Browser runtime/input adapter: maps keyboard input to the existing input envelope.
- Phaser scene: renders city background, platforms, players, hazard, camera, HUD, and animation states from snapshots.

The Phaser scene may interpolate or ease display state, but all gameplay corrections must reconcile to authoritative snapshots.

## Data And Snapshot Changes

Prefer extending existing snapshot fields rather than replacing the transport contract.

Snapshot additions for this pass:

- `grounded`
- `verticalMotion`
- `lastPlatformId`
- `lastLandingAtMs`
- visual platform metadata: `kind` and `variant`

State hashes must include all simulation-relevant physics fields and exclude display-only values.

## Error Handling

- Phaser initialization failure should show a visible fallback instead of a blank canvas.
- Transport disconnect should show a compact non-blocking overlay and keep the last known scene visible.
- Reconnect expiry and elimination should preserve final scene context with a clear overlay.
- Missing optional visual metadata should fall back to default rooftop/platform rendering.

## Testing And Verification

Core physics tests:

- Manual jump only: landing does not auto-bounce.
- Jump from grounded state sets upward velocity.
- Buffered jump fires on landing.
- Coyote jump works briefly after leaving a platform.
- Terminal velocity clamps falling speed.
- Top-surface collision does not snap from below or sides.
- Same seed, inputs, and ticks produce the same snapshot hash.
- Multiplayer snapshots still include all players.

Browser/rendering tests:

- Browser shell still exposes keyboard controls and render hooks.
- Phaser/canvas fallback remains available.
- City rooftop visual route strings and helper names are present.
- HUD renders compact game state fields.

Manual verification:

- Run `npm run build`.
- Run `npm test`.
- Start the browser playable.
- Use the in-app browser to confirm rooftops, local player, bot/other player, hazard, HUD, camera follow, and no console errors.

## Implementation Sequence

1. Add focused physics tests that define manual jump, landing, coyote time, jump buffer, and terminal velocity.
2. Extract platformer movement math from `MultiplayerSession` into a small deterministic helper.
3. Replace auto-bounce landing with grounded platform contact and manual jump.
4. Tune default physics constants for precision rooftop movement.
5. Update platform generation and snapshot metadata for rooftop-style ledges.
6. Update Phaser rendering to City Rooftop Climb visuals.
7. Run full build/test verification and browser visual verification.
