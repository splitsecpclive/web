//! Signing in with Discord or Steam. An account made that way has no password until its owner sets
//! one, and is found again by its Discord user ID (or `steam_id`, which already exists). Only the
//! Discord ID, username and avatar are kept: no email is asked of Discord.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!(
        "ALTER TABLE users
             ALTER COLUMN password DROP NOT NULL,
             ADD COLUMN discord_id text UNIQUE,
             ADD COLUMN discord_name text,
             ADD COLUMN discord_avatar text"
    )
    .statement()
    .await?;
    Ok(())
}
