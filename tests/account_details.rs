//! A user changing their username or email, each confirmed like a deletion.

mod support;

use app::mail::EmailChanged;
use app::models::User;
use laravel::mail;
use laravel::testing::prelude::*;
use support::*;

#[laravel::test]
async fn a_user_renames_themselves_and_signs_in_with_the_new_name(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let other = support::user().await?;
    let new_name = format!("Renamed {}", user.id);

    // A proof is needed, and a name someone else has (in any case) is refused.
    app.post("/account/username")
        .acting_as(&user)
        .form([("name", new_name.as_str()), ("password", "wrong")])
        .await
        .assert_invalid(&["password"]);
    app.post("/account/username")
        .acting_as(&user)
        .form([("name", other.name.to_uppercase().as_str()), ("password", "password")])
        .await
        .assert_invalid(&["name"]);
    app.post("/account/username")
        .acting_as(&user)
        .form([("name", "no@signs"), ("password", "password")])
        .await
        .assert_invalid(&["name"]);

    app.post("/account/username")
        .acting_as(&user)
        .form([("name", new_name.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/security");
    assert_eq!(User::find(user.id).await?.unwrap().name, new_name);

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
    app.post("/account/username")
        .acting_as(&user)
        .form([("name", shouted.as_str()), ("password", "password")])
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

    app.post("/account/email")
        .acting_as(&user)
        .form([("email", new_email.as_str()), ("password", "wrong")])
        .await
        .assert_invalid(&["password"]);
    app.post("/account/email")
        .acting_as(&user)
        .form([
            ("email", other.email.as_deref().unwrap().as_str()),
            ("password", "password"),
        ])
        .await
        .assert_invalid(&["email"]);
    mail.assert_nothing_sent();

    app.post("/account/email")
        .acting_as(&user)
        .form([("email", new_email.to_uppercase().as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert_eq!(stored.email.as_deref().map(String::as_str), Some(new_email.as_str()));
    assert_eq!(stored.email_hash, Some(User::hash_email(&new_email)));
    mail.assert_queued_where::<EmailChanged>(|queued| !queued.mailable().removed);
    Ok(())
}

#[laravel::test]
async fn a_blank_email_removes_it(app: Application) -> laravel::Result<()> {
    start();
    let mail = mail::fake();
    let user = user().await?;
    app.post("/account/email")
        .acting_as(&user)
        .form([("email", ""), ("password", "password")])
        .await
        .assert_redirect_to("/security");
    let stored = User::find(user.id).await?.unwrap();
    assert!(stored.email.is_none() && stored.email_hash.is_none());
    mail.assert_queued_where::<EmailChanged>(|queued| queued.mailable().removed);

    // Nothing to remove a second time.
    app.post("/account/email")
        .acting_as(&stored)
        .form([("email", ""), ("password", "password")])
        .await
        .assert_invalid(&["email"]);
    Ok(())
}
