//! Drops the game tables that used to live in this database. The game server
//! owns them now, in its own database; the website reaches them only through
//! its private API. The old tables are kept no longer than the cutover's
//! rollback window.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!(
        "DROP TABLE IF EXISTS blocks, daily_players, daily_stats, server_now, server_state, accounts CASCADE"
    )
    .statement()
    .await?;
    db::query!("DROP SEQUENCE IF EXISTS account_pid")
        .statement()
        .await?;
    db::query!("DROP FUNCTION IF EXISTS notify_blocks() CASCADE")
        .statement()
        .await?;
    Ok(())
}
