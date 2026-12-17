Split/Second has three community servers. This compares what each one did when we checked them on 17 December 2026; the other two projects may have changed since.

- **[Split/Second: Revised](https://splitsecond.dev):** tested live with its official client; its server source is not published.
- **[Back on Air](https://github.com/xenophobentx/back-on-air):** a game patch and a Python server; checked from its source and tested live with its own patch.
- **This server:** self-hostable, written in Rust; checked from its source and this deployment.

| | Split/Second: Revised | Back on Air | This server |
|---|---|---|---|
| Sign-in | ⚠️ No authentication: any username, with the password `password` | ✅ <ul><li>Automatic, with a key file</li><li>No password</li><li>The name is your Steam name and a 3-character tag</li></ul> | ✅ The game's own account: username and game password. Signing in with a new name, the game offers to create the account |
| Account creation | ✅ Automatic on first sign-in | ✅ Automatic, through a guest sign-in | ✅ On this website, from the game, or by the operator |
| Forgotten password | No passwords, so nothing to reset | <ul><li>The key file is the account</li><li>A lost key file cannot be replaced</li></ul> | ✅ Reset the game password on this website, which has 2FA and passkeys. Accounts exist only on this server: if it shuts down, they are gone with it |
| Website account | ❌ Website accounts are separate from the game | ❌ No website accounts | ✅ Your website account creates and claims game accounts, and manages blocks |
| Friends and presence | ✅ Everyone signed in shows as an online friend | ❌ The friends list is empty | ✅ <ul><li>Everyone signed in is a friend unless blocked</li><li>Add and Remove unblock and block</li></ul> |
| Invitations | ✅ Send, receive and accept | ❌ Not supported | ✅ Send, receive and accept |
| Public lobbies | ✅ Create and join | ✅ <ul><li>Create, list and join</li><li>Game versions before 1.0.5 are kept apart</li></ul> | ✅ Create and join |
| Private lobbies | ✅ Create, invite and accept | ❌ Not usable | ✅ Create, invite and accept |
| Starting a public race | ✅ Tested live with three players on the official Revised client (Windows and Linux): the public lobby started its countdown automatically when the third player joined, and all three loaded into the race | ✅ Tested live with three players on the Back on Air 1.0.6 patch (Windows and Linux through Proton): the public lobby started a countdown automatically, and all three loaded into the race | ✅ Create or join a public lobby. The server answers the game's early launch call so the lobby stays open, and adds stand-ins to fill the three seats the game needs (two beside a solo host, one beside two real players). According to the docs, a two-player public race with a stand-in ran end to end, and a solo host with two stand-ins reached the grid and raced |
| Private races | ✅ Two players | ❌ Not usable | ✅ Two players, on one network and between networks |
| Race results | ✅ Shown by the game | ✅ Shown by the game | ✅ Shown by the game |
| Public statistics | ❌ None | ✅ <ul><li>Players, games waiting and racing, uptime, daily and 30-day counts</li><li>No names</li></ul> | ✅ <ul><li>The [statistics page](/statistics): live counts by mode and lobby type, capacity</li><li>No names</li></ul> |
| Match history and replays | ❌ None | ❌ None | ✅ The [match history](/matches): mode, track, players and cars, and a timeline of each race |
| Races between networks | ✅ <ul><li>Sign-in through a relay</li><li>Races go directly between games</li></ul> | ✅ A relay for patched games | ✅ The server carries race traffic for unmodified games, so no ports need opening |
| Rate limits and abuse protection | ❓ Unknown | ✅ Limits on traffic, connections, sign-ins and account creation | ✅ Limits per address and connection |
| Moderation | ❓ Unknown | Accounts can be deleted or disabled by the operator | ✅ <ul><li>Blocks, password resets that sign the game out</li><li>Accounts can be deleted or disabled by the operator ([terms](/legal#terms--conditions))</li></ul> |
| Source code | ❌ Not published (the website's is) | ✅ [Public](https://github.com/xenophobentx/back-on-air), MIT | ✅ [Public](https://github.com/splitsecpclive), MIT |
| Hosting your own | ❌ Not possible | ✅ Python and SQLite, three UDP ports | ✅ Rust and PostgreSQL, with a Docker image |
| What players need | The unmodified game with a hosts file entry, or the Revised client | The Back on Air patch (Windows, Linux and Steam Deck through Proton) | See [How to connect](#connect) above |
| Status | Alpha | Live since 11 November 2026, version 1.0.6 | Live: sign-in, lobbies, invitations, races, statistics and match history |
