//! Sessions in the database keep the visitor's IP address and browser encrypted.

use laravel::db;
use laravel::testing::prelude::*;

fn app_with_database_sessions() -> Application {
    app::testing::configure()
        .with_envs([
            ("SESSION_DRIVER", "encrypted-database".to_string()),
            ("SESSION_ENCRYPT", "true".to_string()),
        ])
        .create()
}

#[derive(db::FromRow)]
struct Stored {
    ip_address: Option<String>,
    user_agent: Option<String>,
    payload: String,
}

#[laravel::test(app = app_with_database_sessions)]
async fn a_session_keeps_its_address_and_browser_encrypted(app: Application) -> laravel::Result<()> {
    let first = app.get("/login").header("user-agent", "TestBrowser/1.0").await;
    first.assert_ok();

    let stored = db::query!("SELECT ip_address, user_agent, payload FROM sessions")
        .select_as::<Stored>()
        .await?;
    assert_eq!(stored.len(), 1);
    let stored = &stored[0];
    let ip = stored.ip_address.as_deref().expect("an address");
    let agent = stored.user_agent.as_deref().expect("a browser");
    assert!(!ip.contains("127.0.0.1"), "{ip}");
    assert!(!agent.contains("TestBrowser"), "{agent}");
    assert_eq!(laravel::crypt::decrypt_string(agent)?, "TestBrowser/1.0");
    // SESSION_ENCRYPT: the payload is no plain JSON either.
    assert!(!stored.payload.contains("_token"), "{}", stored.payload);

    // The session is read back on the next request.
    app.get("/login").with_cookies_from(&first).await.assert_ok();
    assert_eq!(
        db::query!("SELECT count(*) FROM sessions").scalar::<i64>().await?,
        Some(1)
    );

    Ok(())
}
