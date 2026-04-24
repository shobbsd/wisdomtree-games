# Cartoon Sky Platformer Redesign

Date: 2026-04-24

## Decision

Use the Cartoon Sky Runner direction for the next visual pass of the vertical scrolling platformer. The game should feel close to a desktop Doodle Jump style prototype: bright sky, readable green platforms, a friendly player sprite, and a rising water hazard. The presentation should stop looking like a debug dashboard and should make the canvas feel like the primary product.

Use Phaser for the client rendering layer. Phaser gives the project a proper 2D scene, camera, sprite, input, and asset pipeline without changing the server-side game model. PixiJS remains a reasonable future option for a custom renderer, but Phaser is the better fit for a vertical platform game because camera and scene management are first-class features. Matter.js is out of scope for this pass because platform collision is already deterministic and simple enough to keep in the authoritative session.

## Goals

- Preserve the current multiplayer room/session model.
- Replace the current HTML-heavy/debug-style playable shell with a canvas-first game surface.
- Support laptop-only controls: `A`/`D` or arrow keys for horizontal steering, `Space` or `Up` for jump intent.
- Render the authoritative world snapshot with a bright sky background, cloud/parallax layers, rounded grass platforms, a readable rising water hazard, and distinct player sprites.
- Keep the HUD compact: height, rank or score, remaining players, and connection state only.
- Keep the implementation testable by keeping game state and renderer concerns separated.

## Non-Goals

- No mobile touch controls in this pass.
- No full asset production pipeline or large sprite sheet set.
- No third-party physics engine.
- No rewrite of the authoritative multiplayer/session logic.
- No major lobby, matchmaking, or account work.

## Multiplayer Preservation

The multiplayer aspect remains intact. The server/session layer stays the source of truth for player state, platform state, elimination state, reconnect timing, and world snapshots.

The Phaser layer should behave as a renderer and input adapter:

- It sends the existing input envelope with horizontal intent and jump intent.
- It consumes the existing room/world snapshot payload.
- It renders all players from the snapshot, not just the local player.
- It may smooth/interpolate visible movement locally, but it must reconcile to server snapshots.
- It shows other players with stable colors, compact name tags, and offscreen indicators when needed.
- It keeps existing reconnect and elimination semantics. Client visuals can improve, but the rules stay server-owned.

## User Experience

The playable screen should open directly into the game surface. Avoid large surrounding cards, dense tables, or explanatory marketing copy. The first viewport should show the game canvas, with any controls or match status placed as a small overlay.

Visual direction:

- Background: bright blue sky with subtle clouds and gentle vertical parallax.
- Platforms: rounded, green, high-contrast ledges with simple shadowing.
- Player: friendly, chunky, readable character shape with bounce/fall states.
- Hazard: rising water at the bottom of the camera view, visible but not visually noisy.
- HUD: small top overlay, high-contrast text, no oversized panels.
- Results: a compact end-of-run overlay with score, placement, and restart/rematch action.

## Architecture

Add a Phaser-powered playable renderer under the existing playable browser area. Keep the current room transport and multiplayer session contracts intact.

Proposed boundaries:

- `MultiplayerSession`: authoritative game simulation and world snapshot generation.
- `HttpRoomTransport`: HTTP room/input/snapshot communication.
- `PlayableRuntime` or equivalent browser runtime: joins a room, sends input, receives snapshots.
- `PhaserGameScene`: renders background, platforms, players, hazard, camera, and HUD from snapshots.
- `InputAdapter`: maps laptop keyboard controls into the existing input envelope.

The renderer should not create gameplay truth. It can hold local display-only state such as sprite animations, particle effects, camera easing, and parallax offsets.

## Error Handling

- If the room transport disconnects, show a small non-blocking connection overlay and keep the last known world visible briefly.
- If reconnect expires or the player is eliminated, show the result overlay.
- If Phaser fails to initialize, show a plain fallback message in the playable container so failures are visible during development.
- If a snapshot is missing optional visual fields, render a conservative fallback rather than crashing.

## Testing And Verification

- Keep existing multiplayer session and HTTP transport tests passing.
- Add or update browser-shell/runtime tests for the Phaser container, input envelope, and snapshot rendering handoff.
- Build the project after dependency and TypeScript changes.
- Use the in-app browser to verify the game visually on a laptop-sized viewport.
- Capture at least one screenshot check for nonblank canvas, visible platforms, local player, other players or bots, HUD, and rising hazard.

## Implementation Slices

1. Add Phaser dependency and create a minimal scene mounted into the playable shell.
2. Move the current canvas drawing responsibilities into Phaser scene rendering.
3. Wire keyboard input through the existing multiplayer input transport.
4. Render all snapshot players, platforms, and hazard state in the Cartoon Sky Runner style.
5. Add compact HUD and end-of-run overlay.
6. Run tests, build, and browser verification.
