Split/Second has three community servers. This compares what each one did when we checked them on 5 December 2026; the other two projects may have changed since.

- **splitsecpclive** (this server): self-hostable, written in Rust; checked from its source and this deployment.
- **Split/Second: Revised:** tested live with unmodified games; its server source is not published.
- **Back on Air:** a game patch and a Python server; checked from its source and its live server.

| | splitsecpclive | Split/Second: Revised | Back on Air |
|---|---|---|---|
| Sign-in | ✅ The game's own account: username and game password. Optional sign-up from the game. | ✅ No authentication: any username, with the password `password`. | ✅ Automatic, with a key file; no password. The name is your Steam name and a 3-character tag. |
| Account creation | ✅ On this website, from the game, or by the operator. | ✅ Automatic on first sign-in. | ✅ Automatic, through a guest sign-in. |
| Recovering an account | ✅ Reset the game password on this website; the website has 2FA and passkeys. | No passwords, so nothing to recover. | The key file is the account; no recovery. |
| Website account | ✅ Your website account creates and claims game accounts, and manages blocks. | ❌ Website accounts are separate from the game. | ❌ No website accounts. |
| Friends and presence | ✅ Everyone signed in is a friend unless blocked; Add and Remove unblock and block. | ✅ Everyone signed in shows as an online friend. | ❌ The friends list is empty. |
| Invitations | ✅ Send, receive and accept. | ✅ Send, receive and accept. | ❌ Not supported. |
| Public lobbies | ✅ Create and join. | ✅ Create and join. | ✅ Create, list and join; game versions before 1.0.5 are kept apart. |
| Private lobbies | ✅ Create, invite and accept. | ✅ Create, invite and accept. | ❌ Not usable. |
| Starting a public race | ⚠️ Not yet confirmed; public races seem to need 3 players. | ⚠️ Not tested; a lobby of 2 kept waiting. | ✅ Tested with 3 players. |
| Private races | ✅ Two players, on one network and between networks. | ✅ Two players. | ❌ Not usable. |
| Race results | ✅ Results for every player, DNF included. | ✅ Full results, with AI cars filling the grid. | ✅ Races finish; results are kept by the game. |
| Public statistics | ✅ The [statistics page](/statistics): live counts by mode and lobby type, capacity; no names. | ❌ None. | ✅ Players, games waiting and racing, uptime, daily and 30-day counts; no names. |
| Match history and replays | ✅ The [match history](/matches): mode, track, players and cars, and a timeline of each race. | ❌ None. | ❌ None. |
| Races between networks | ✅ The server carries race traffic for unmodified games, so no ports need opening. | ✅ Sign-in through a relay; races go directly between games. | ✅ A relay for patched games. |
| Rate limits and abuse protection | ✅ Limits per address and connection. | ❓ Unknown. | ✅ Limits on traffic, connections, sign-ins and account creation. |
| Moderation | ✅ Blocks, password resets that sign the game out. | ❓ Unknown. | Accounts can be deleted or disabled by the operator. |
| Source code | ✅ [Public](https://github.com/splitsecpclive), MIT. | ❌ Not published (the website's is). | ✅ Public, MIT. |
| Hosting your own | ✅ Rust and PostgreSQL, with a Docker image. | ❌ Not possible. | ✅ Python and SQLite, three UDP ports. |
| What players need | The unmodified game and the [desktop app](https://github.com/splitsecpclive/desktop/releases/latest) (Windows, Linux). Games patched with Back on Air work too. | The unmodified game with a hosts file entry, or the Revised client. | The Back on Air patch (Windows, Linux and Steam Deck through Proton). |
| Status | Live: sign-in, lobbies, invitations, races, statistics and match history. | Alpha. | Live since 11 November 2026, version 1.0.6. |
