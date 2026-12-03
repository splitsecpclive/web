# splitsecpclive-web

The website for the [Split/Second community game server](https://github.com/WentTheFox/splitsecpclive):
registration, sign-in, password reset, two-factor codes, passkeys, Steam linking,
game accounts, blocks, and the public statistics page.

It has its own database (users, sessions, cache, jobs, password resets, 2FA,
passkeys, Steam links). Game accounts, blocks and statistics belong to the game
server, in its own database; this app reaches them only through the server's
private API, with `GAME_API_URL` and `GAME_API_TOKEN`. When that API is down,
signing in still works; only the game-account and statistics pages fail.

The API contract, the cutover and the repository split are described in
[`docs/game-web-split.md`](https://github.com/WentTheFox/splitsecpclive/blob/main/docs/game-web-split.md).

## Building

Rust 1.99 or newer is needed. The frontend is TypeScript and Vite.

```sh
cargo build --release
npm ci
npm run build
```

## Testing

```sh
cargo test
npm ci && npm run types:check
```

`cargo test` needs `DATABASE_URL` pointing at a PostgreSQL role with CREATEDB:
each test borrows a numbered copy of the database. The game API is replaced by a
stand-in in `tests/support`, so no game server is needed.

## Database

All schema changes are Laravel migrations in `database/migrations`; the app never
creates tables at runtime. In the image:

```sh
docker run IMAGE                    # serves on port 8000, health check GET /up
docker run IMAGE migrate --force    # applies the migrations
```

The migrations still create the legacy game tables (`accounts`, `blocks`,
`server_state`, `daily_*`, `server_now`) for the rollback of the database
cutover. They are unused by this app and will be removed once that rollback
window closes.

## Deploying

CI publishes `ghcr.io/wentthefox/splitsecpclive-web` on every push to `main`,
tagged `sha-<commit>` for the deployment. The Kubernetes manifests live in the
Rathalos repository.
