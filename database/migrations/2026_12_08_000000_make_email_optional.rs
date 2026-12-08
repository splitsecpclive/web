//! Email becomes optional: it is only for password resets. People sign in with their username
//! instead, or their email if they gave one, so usernames are unique regardless of case and never
//! contain `@` (which keeps a reset request, always an email address, from matching a username).
//! Production had one user on 2026-12-08, whose name fits.

use laravel::db::{self, AnyTransaction};

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!("ALTER TABLE users ALTER COLUMN email DROP NOT NULL")
        .statement()
        .await?;
    db::query!("CREATE UNIQUE INDEX users_name_lower_unique ON users (lower(name))")
        .statement()
        .await?;
    db::query!("ALTER TABLE users ADD CONSTRAINT users_name_no_at CHECK (position('@' in name) = 0)")
        .statement()
        .await?;
    Ok(())
}
