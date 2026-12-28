# Co-op test

Two players on one dungeon floor. This is an add-on to the live game, not a second game: `build.mjs` puts `net.js` and `coop.js` at the end of the
script in `web/index.html` and writes the result to `web/coop/index.html`. Until a co-op game starts, the page plays exactly like the normal game.
Every push to `web/` rebuilds it, so it follows the live game.

- `net.js`: room codes over Supabase Realtime, then a direct WebRTC link. If no direct link can be made, play goes through Supabase (slower).
- `coop.js`: the host's phone runs the game; the guest's phone walks its own hero at once and shows the rest from what the host sends.
- `config.json`: the Supabase project's URL and **publishable** key. Both are public by design. Never put a secret key here.

To move co-op into the main game later, add the two files to `web/index.html` at the same spot and drop the separate page.

Co-op rules (KRA) are together in `coop.js` under "co-op rules": 1.4x solo monster health (Brutes 1.5x), no class preference on loot, +5 points item chance,
full experience for each hero nearby or who dealt damage, no friendly fire.

Not in yet: camp, castle (single player: each hero goes alone), bosses and sub bosses, reviving by a friend,
secret-room fountains and scrolls. A fallen hero gets up after 5 seconds. Nothing from a co-op game is saved.
