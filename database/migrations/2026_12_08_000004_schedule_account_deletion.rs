//! Deleting an account schedules it: `delete_after` is set 14 days ahead, and the hourly task in
//! `src/console/mod.rs` deletes it then. Signing in again or the emailed link clears it.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!("ALTER TABLE users ADD COLUMN delete_after timestamptz")
        .statement()
        .await?;
    Ok(())
}
