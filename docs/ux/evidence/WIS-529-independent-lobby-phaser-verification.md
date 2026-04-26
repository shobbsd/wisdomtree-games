# WIS-529 Independent Lobby Phaser Verification

Date: 2026-04-27
Branch: `independent-lobby-phaser-physics`

## Scope

Verified the browser playable after moving from shared multiplayer movement to independent Phaser Arcade Physics runs with live lobby leaderboard scoring.

## Automated Verification

- `npm test`
  - Result: 10 test files passed, 52 tests passed.
  - Covered independent run-state ingestion, HTTP run-state transport validation, browser shell contract, Phaser tuning helpers, existing movement/session/leaderboard coverage.
- `npm run build`
  - Result: TypeScript build completed with no errors.

## Browser Verification

Server command:

```sh
npm run play:browser
```

Final local URL: `http://127.0.0.1:57652`

Initial DOM/runtime check:

- Status: `Lobby live.`
- Renderer overlay: `Score loop | renderer phaser`
- Phase: `Phase: lobby`
- Error line: `No transport errors.`
- Canvas: `720x720`, nonblank pixel count `518400`
- Debug hook: `false`
- HUD: `Score 32`, `Best 32`
- Leaderboard: `#1 / you / running / 32`

Input verification:

- Simulated desktop controls: hold `A`, tap `Space`, release `A`.
- Score changed from `Score 32` to `Score 398`.
- Best changed from `Best 32` to `Best 398`.
- Live lobby leaderboard changed from `#1 / you / running / 32` to `#1 / you / running / 398`.
- Error line remained `No transport errors.`
- Phase remained `Phase: lobby`.
- Debug hook remained `false`.

## Physics Issues Found During Verification

- The original generated start platform was not under the player spawn point. Added tested platform specs so the start platform is centered under the player.
- The player spawn center overlapped the platform body. Added a tested spawn-center helper so the player starts standing on the platform top.
- Visual platform rectangles were not explicitly registered as static Arcade Physics bodies. Added explicit static body registration.
- The first jump platform was too high and overlapped the spawn column, causing underside collision and making the opening jump feel unreachable. Offset the first jump platform and reduced the opening gap to match the actual Phaser jump arc.

## Result

The playable now initializes in Phaser mode, accepts laptop keyboard input, reports live height score to the lobby leaderboard, and allows the first platform to be reached with the intended light run/jump control.
