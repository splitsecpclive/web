//! Sessions keep the IP address encrypted (`SESSION_DRIVER=encrypted-database`), which does not
//! fit the 45 characters a plain address needs. Plain addresses already stored are wiped: they are
//! only a record, and the next request writes the session again encrypted.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!("ALTER TABLE sessions ALTER COLUMN ip_address TYPE text")
        .statement()
        .await?;
    db::query!("UPDATE sessions SET ip_address = NULL, user_agent = NULL")
        .statement()
        .await?;
    Ok(())
}
