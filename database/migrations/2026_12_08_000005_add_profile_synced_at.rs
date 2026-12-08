//! When each linked Discord or Steam profile (name and picture) was last read from the provider,
//! so a scheduled task can refresh the ones gone stale (`src/profiles.rs`). Existing links start
//! unknown, which counts as stale.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!("ALTER TABLE users ADD COLUMN discord_synced_at timestamptz, ADD COLUMN steam_synced_at timestamptz")
        .statement()
        .await?;
    Ok(())
}
