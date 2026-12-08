//! The `database` session store with the visitor's IP address and browser encrypted at rest. The
//! framework's own store writes them in plain text; nothing here reads them back, they are kept only
//! as a record of where a session was used. The payload itself is encrypted by `SESSION_ENCRYPT`.

use std::time::Duration;

use laravel::crypt;
use laravel::db;
use laravel::session::{Identity, SessionStore, Write};
use laravel::time::Timestamp;

pub struct EncryptedDatabaseStore;

/// The last activity before which a session has expired.
fn idle_since(lifetime: Duration) -> Timestamp {
    let now: Timestamp = laravel::now().into();
    now.checked_sub(lifetime).unwrap_or(Timestamp::MIN)
}

fn sealed(value: Option<String>) -> laravel::Result<Option<String>> {
    value.map(|value| crypt::encrypt_string(&value)).transpose()
}

impl SessionStore for EncryptedDatabaseStore {
    async fn read(&self, id: &str, lifetime: Duration) -> laravel::Result<Option<String>> {
        let since = idle_since(lifetime);
        db::query!("SELECT payload FROM sessions WHERE id = {id} AND last_activity >= {since}")
            .scalar::<String>()
            .await
    }

    async fn write(
        &self,
        id: &str,
        payload: String,
        _lifetime: Duration,
        identity: &Identity,
        write: Write,
    ) -> laravel::Result<()> {
        let user_id = identity.user_id().and_then(serde_json::Value::as_i64);
        let ip_address = sealed(identity.ip_address().map(|ip| ip.to_string()))?;
        let user_agent = sealed(identity.user_agent().map(str::to_owned))?;
        let now: Timestamp = laravel::now().into();
        match write {
            // Only a session that was read, so a request in flight during a logout can't store it again.
            Write::Existing => {
                db::query!(
                    "UPDATE sessions SET user_id = {user_id}, ip_address = {ip_address}, user_agent = {user_agent},
                     payload = {payload}, last_activity = {now} WHERE id = {id}"
                )
                .update()
                .await?;
            }
            Write::New => {
                db::query!(
                    "INSERT INTO sessions (id, user_id, ip_address, user_agent, payload, last_activity)
                     VALUES ({id}, {user_id}, {ip_address}, {user_agent}, {payload}, {now})
                     ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id, ip_address = EXCLUDED.ip_address,
                     user_agent = EXCLUDED.user_agent, payload = EXCLUDED.payload,
                     last_activity = EXCLUDED.last_activity"
                )
                .update()
                .await?;
            }
        }
        Ok(())
    }

    async fn destroy(&self, id: &str) -> laravel::Result<()> {
        db::query!("DELETE FROM sessions WHERE id = {id}").update().await?;
        Ok(())
    }

    async fn destroy_others(&self, user_id: &serde_json::Value, except: &str) -> laravel::Result<()> {
        let Some(user_id) = user_id.as_i64() else {
            return Ok(());
        };
        db::query!("DELETE FROM sessions WHERE user_id = {user_id} AND id <> {except}")
            .update()
            .await?;
        Ok(())
    }

    async fn collect_garbage(&self, lifetime: Duration) -> laravel::Result<()> {
        let since = idle_since(lifetime);
        db::query!("DELETE FROM sessions WHERE last_activity < {since}")
            .update()
            .await?;
        Ok(())
    }
}
