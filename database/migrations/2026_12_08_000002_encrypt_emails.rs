//! Emails are stored encrypted with the app key. Encryption is randomised, so the address is found
//! by `email_hash` instead: an HMAC of the lower-cased address keyed by the app key (see
//! `User::hash_email`). Rotating `APP_KEY` therefore needs both columns rewritten.

use laravel::crypt;
use laravel::db::{self, AnyTransaction};

use crate::models::User;

#[derive(db::FromRow)]
struct Row {
    id: i64,
    email: String,
}

pub async fn migrate(_tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    db::query!(
        "ALTER TABLE users
             ALTER COLUMN email TYPE text,
             DROP CONSTRAINT IF EXISTS users_email_unique,
             ADD COLUMN email_hash text UNIQUE"
    )
    .statement()
    .await?;

    let rows = db::query!("SELECT id, email FROM users WHERE email IS NOT NULL")
        .select_as::<Row>()
        .await?;
    for row in rows {
        let (id, hash) = (row.id, User::hash_email(&row.email));
        let encrypted = crypt::encrypt_string(&row.email)?;
        db::query!("UPDATE users SET email = {encrypted}, email_hash = {hash} WHERE id = {id}")
            .update()
            .await?;
    }
    Ok(())
}
