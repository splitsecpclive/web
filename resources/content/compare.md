Split/Second has three community servers. This compares what each one did when we checked them on 5 December 2026; the other two projects may have changed since.

- **[Split/Second: Revised](https://splitsecond.dev):** tested live with unmodified games; its server source is not published.
- **[Back on Air](https://github.com/xenophobentx/back-on-air):** a game patch and a Python server; checked from its source and its live server.
- **This server:** self-hostable, written in Rust; checked from its source and this deployment.

| | Split/Second: Revised | Back on Air | This server |
|---|---|---|---|
| Sign-in | ⚠️ No authentication: any username, with the password `password` | ✅ Automatic, with a key file; no password. The name is your Steam name and a 3-character tag | ✅ The game's own account: username and game password. Signing in with a new name, the game offers to create the account |
| Account creation | ✅ Automatic on first sign-in | ✅ Automatic, through a guest sign-in | ✅ On this website, from the game, or by the operator |
| Forgotten password | No passwords, so nothing to reset | The key file is the account; a lost key file cannot be replaced | ✅ Reset the game password on this website, which has 2FA and passkeys. Accounts exist only on this server: if it shuts down, they are gone with it |
| Website account | ❌ Website accounts are separate from the game | ❌ No website accounts | ✅ Your website account creates and claims game accounts, and manages blocks |
| Friends and presence | ✅ Everyone signed in shows as an online friend | ❌ The friends list is empty | ✅ Everyone signed in is a friend unless blocked; Add and Remove unblock and block |
| Invitations | ✅ Send, receive and accept | ❌ Not supported | ✅ Send, receive and accept |
| Public lobbies | ✅ Create and join | ✅ Create, list and join; game versions before 1.0.5 are kept apart | ✅ Create and join |
| Private lobbies | ✅ Create, invite and accept | ❌ Not usable | ✅ Create, invite and accept |
| Starting a public race | ⚠️ Not tested | ⚠️ Not tested | ⚠️ Not tested |
| Private races | ✅ Two players | ❌ Not usable | ✅ Two players, on one network and between networks |
| Race results | ✅ Shown by the game | ✅ Shown by the game | ✅ Shown by the game |
| Public statistics | ❌ None | ✅ Players, games waiting and racing, uptime, daily and 30-day counts; no names | ✅ The [statistics page](/statistics): live counts by mode and lobby type, capacity; no names |
| Match history and replays | ❌ None | ❌ None | ✅ The [match history](/matches): mode, track, players and cars, and a timeline of each race |
| Races between networks | ✅ Sign-in through a relay; races go directly between games | ✅ A relay for patched games | ✅ The server carries race traffic for unmodified games, so no ports need opening |
| Rate limits and abuse protection | ❓ Unknown | ✅ Limits on traffic, connections, sign-ins and account creation | ✅ Limits per address and connection |
| Moderation | ❓ Unknown | Accounts can be deleted or disabled by the operator | ✅ Blocks, password resets that sign the game out; accounts can be deleted or disabled by the operator ([terms](/legal#terms--conditions)) |
| Source code | ❌ Not published (the website's is) | ✅ [Public](https://github.com/xenophobentx/back-on-air), MIT | ✅ [Public](https://github.com/splitsecpclive), MIT |
| Hosting your own | ❌ Not possible | ✅ Python and SQLite, three UDP ports | ✅ Rust and PostgreSQL, with a Docker image |
| What players need | The unmodified game with a hosts file entry, or the Revised client | The Back on Air patch (Windows, Linux and Steam Deck through Proton) | See [How to connect](#connect) above |
| Status | Alpha | Live since 11 November 2026, version 1.0.6 | Live: sign-in, lobbies, invitations, races, statistics and match history |
