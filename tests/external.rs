//! Signing in with Discord (Steam goes through the same code, but its OpenID check needs Steam),
//! accounts without a password, and emails kept encrypted.

mod support;

use app::models::User;
use laravel::auth::social;
use laravel::db;
use laravel::testing::prelude::*;

#[laravel::test]
async fn discord_makes_an_account_without_password_or_email(app: Application) -> laravel::Result<()> {
    let _social = social::fake().with("discord", social::User::fake("4242").name("Ráçer ✨"));

    let response = app.get("/auth/discord/callback").await;
    response.assert_redirect_to("/dashboard").assert_authenticated();

    let user = User::query()
        .filter(User::discord_id.eq("4242"))
        .first()
        .await?
        .unwrap();
    // No handle from the fake, so the name falls back; the display name is kept as it is.
    assert_eq!(user.name, "discord1");
    assert_eq!(user.discord_name.as_deref(), Some("Ráçer ✨"));
    assert!(user.password.is_none());
    assert!(user.email.is_none());

    // The same Discord account signs in to the same website account.
    let again = app.get("/auth/discord/callback").await;
    again.assert_redirect_to("/dashboard").assert_authenticated();
    assert_eq!(User::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn discord_links_to_the_signed_in_user(app: Application) -> laravel::Result<()> {
    let _social = social::fake().with("discord", social::User::fake("777").name("Racer"));
    let user = User::factory().create().await?;

    app.get("/auth/discord/callback")
        .acting_as(&user)
        .await
        .assert_redirect_to("/dashboard");

    let linked = User::find(user.id).await?.unwrap();
    assert_eq!(linked.discord_id.as_deref(), Some("777"));
    assert_eq!(User::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn the_only_way_to_sign_in_cannot_be_unlinked(app: Application) -> laravel::Result<()> {
    let _social = social::fake().with("discord", social::User::fake("5150").name("Solo"));
    app.get("/auth/discord/callback").await;
    let user = User::query()
        .filter(User::discord_id.eq("5150"))
        .first()
        .await?
        .unwrap();

    app.post("/discord/unlink")
        .acting_as(&user)
        .await
        .assert_redirect_to("/dashboard");
    assert!(User::find(user.id).await?.unwrap().discord_id.is_some());

    // With a password set, it can go.
    app.post("/security/password")
        .acting_as(&user)
        .form([("password", "a long enough password")])
        .await
        .assert_redirect_to("/security");
    // `acting_as` uses the user as given, so load the one with the password.
    let user = User::find(user.id).await?.unwrap();
    app.post("/discord/unlink")
        .acting_as(&user)
        .await
        .assert_redirect_to("/dashboard");
    assert!(User::find(user.id).await?.unwrap().discord_id.is_none());

    Ok(())
}

#[laravel::test]
async fn changing_a_password_needs_the_current_one(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/security/password")
        .acting_as(&user)
        .form([("current_password", "wrong"), ("password", "a long enough password")])
        .await
        .assert_invalid(&["current_password"]);
    app.post("/security/password")
        .acting_as(&user)
        .form([("current_password", "password"), ("password", "a long enough password")])
        .await
        .assert_redirect_to("/security");

    Ok(())
}

#[derive(db::FromRow)]
struct Stored {
    email: Option<String>,
    email_hash: Option<String>,
}

#[laravel::test]
async fn emails_are_stored_encrypted(app: Application) -> laravel::Result<()> {
    app.post("/register")
        .form([
            ("name", "Sealed"),
            ("email", "Sealed@Example.com"),
            ("password", "a long enough password"),
        ])
        .await
        .assert_redirect_to("/dashboard");

    let stored = db::query!("SELECT email, email_hash FROM users WHERE name = 'Sealed'")
        .select_as::<Stored>()
        .await?
        .remove(0);
    let raw = stored.email.unwrap();
    assert!(!raw.contains("example.com"), "{raw}");
    assert_eq!(
        stored.email_hash.as_deref(),
        Some(User::hash_email("sealed@example.com").as_str())
    );

    let user = User::query().filter(User::name.eq("Sealed")).first().await?.unwrap();
    assert_eq!(user.email.as_deref().map(String::as_str), Some("sealed@example.com"));

    // Found by its hash in any case, for signing in.
    app.post("/login")
        .form([("login", "SEALED@example.com"), ("password", "a long enough password")])
        .await
        .assert_redirect_to("/dashboard");

    // Taken, though the stored values never match as text.
    app.post("/register")
        .form([
            ("name", "Second"),
            ("email", "sealed@example.com"),
            ("password", "a long enough password"),
        ])
        .await
        .assert_invalid(&["email"]);

    Ok(())
}
