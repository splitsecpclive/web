//! A user changing their username and email, in one form confirmed like a deletion.

mod support;

use app::mail::EmailChanged;
use app::models::User;
use laravel::mail;
use laravel::testing::prelude::*;
use support::*;

fn email_of(user: &User) -> String {
    user.email.as_deref().map(String::to_string).unwrap_or_default()
}

#[laravel::test]
async fn a_user_renames_themselves_and_signs_in_with_the_new_name(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let other = support::user().await?;
    let new_name = format!("Renamed {}", user.id);
    let email = email_of(&user);
    let details = |name: &str, password: &str| {
        app.post("/account/details").acting_as(&user).form([
            ("name", name.to_string()),
            ("email", email.clone()),
            ("password", password.to_string()),
        ])
    };

    // A proof is needed, and a name someone else has (in any case) is refused.
    details(&new_name, "wrong").await.assert_invalid(&["password"]);
    details(&other.name.to_uppercase(), "password")
        .await
        .assert_invalid(&["name"]);
    details("no@signs", "password").await.assert_invalid(&["name"]);
    // Nothing changed is nothing to save.
    details(&user.name, "password").await.assert_invalid(&["name"]);

    details(&new_name, "password").await.assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.name, new_name);
    assert_eq!(email_of(&stored), email);

    app.post("/logout").acting_as(&user).await;
    app.post("/login")
        .form([("login", new_name.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/dashboard");
    Ok(())
}

#[laravel::test]
async fn only_the_case_of_your_own_name_can_change(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let shouted = user.name.to_uppercase();
    app.post("/account/details")
        .acting_as(&user)
        .form([
            ("name", shouted.as_str()),
            ("email", email_of(&user).as_str()),
            ("password", "password"),
        ])
        .await
        .assert_redirect_to("/security");
    assert_eq!(User::find(user.id).await?.unwrap().name, shouted);
    Ok(())
}

#[laravel::test]
async fn changing_the_email_tells_the_old_address(app: Application) -> laravel::Result<()> {
    start();
    let mail = mail::fake();
    let user = user().await?;
    let other = support::user().await?;
    let new_email = format!("new{}@example.com", user.id);
    let details = |email: &str, password: &str| {
        app.post("/account/details").acting_as(&user).form([
            ("name", user.name.clone()),
            ("email", email.to_string()),
            ("password", password.to_string()),
        ])
    };

    details(&new_email, "wrong").await.assert_invalid(&["password"]);
    details(&email_of(&other), "password").await.assert_invalid(&["email"]);
    mail.assert_nothing_sent();

    details(&new_email.to_uppercase(), "password")
        .await
        .assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.name, user.name);
    assert_eq!(email_of(&stored), new_email);
    assert_eq!(stored.email_hash, Some(User::hash_email(&new_email)));
    mail.assert_queued_where::<EmailChanged>(|queued| !queued.mailable().removed);
    Ok(())
}

#[laravel::test]
async fn both_change_with_one_confirmation(app: Application) -> laravel::Result<()> {
    start();
    let mail = mail::fake();
    let user = user().await?;
    let new_name = format!("Both {}", user.id);
    let new_email = format!("both{}@example.com", user.id);
    app.post("/account/details")
        .acting_as(&user)
        .form([
            ("name", new_name.as_str()),
            ("email", new_email.as_str()),
            ("password", "password"),
        ])
        .await
        .assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.name, new_name);
    assert_eq!(email_of(&stored), new_email);
    // The old address hears of it, under the new name.
    mail.assert_queued_where::<EmailChanged>(|queued| queued.mailable().name == new_name);
    Ok(())
}

#[laravel::test]
async fn a_blank_email_removes_it(app: Application) -> laravel::Result<()> {
    start();
    let mail = mail::fake();
    let user = user().await?;
    let remove = |user: &User| {
        app.post("/account/details").acting_as(user).form([
            ("name", user.name.as_str()),
            ("email", ""),
            ("password", "password"),
        ])
    };
    remove(&user).await.assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert!(stored.email.is_none() && stored.email_hash.is_none());
    mail.assert_queued_where::<EmailChanged>(|queued| queued.mailable().removed);

    // Nothing to remove a second time.
    remove(&stored).await.assert_invalid(&["name"]);
    Ok(())
}
