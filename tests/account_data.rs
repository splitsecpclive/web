//! A user downloading all their data, and deleting their account.

mod support;

use app::mail::DeletionScheduled;
use app::models::User;
use laravel::mail;
use laravel::testing::prelude::*;
use support::*;

#[laravel::test]
async fn a_user_downloads_all_their_data(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let pid = 1_700_000 + user.id as i32;
    state().add(pid, &format!("Data {}", user.id), "pw", Some(user.id as i64));

    let response = app.get("/account/data").acting_as(&user).await;
    response
        .assert_ok()
        .assert_header(
            "content-disposition",
            format!(r#"attachment; filename="splitsecpclive-data-{}.json""#, user.id).as_str(),
        )
        .assert_see(&user.name)
        .assert_see(user.email.as_deref().unwrap().as_str())
        .assert_see(&format!(r#""username": "Data {}""#, user.id));
    // No secret leaves: not the password hash, nor the two-factor secret.
    response.assert_dont_see("$argon2").assert_dont_see("totp");
    Ok(())
}

#[laravel::test]
async fn guests_have_no_data_to_download(app: Application) {
    app.get("/account/data").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn deleting_needs_the_username_and_a_proof(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;

    app.post("/account/delete")
        .acting_as(&user)
        .form([("confirm_name", "someone else"), ("password", "password")])
        .await
        .assert_invalid(&["confirm_name"]);
    app.post("/account/delete")
        .acting_as(&user)
        .form([("confirm_name", user.name.as_str()), ("password", "wrong")])
        .await
        .assert_invalid(&["password"]);
    app.post("/account/delete")
        .acting_as(&user)
        .form([("confirm_name", user.name.as_str())])
        .await
        .assert_invalid(&["password"]);
    assert!(User::find(user.id).await?.unwrap().delete_after.is_none());
    Ok(())
}

async fn schedule_deletion(app: &Application, user: &User) {
    app.post("/account/delete")
        .acting_as(user)
        .form([("confirm_name", user.name.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/");
}

#[laravel::test]
async fn deleting_schedules_it_and_emails_a_link_to_keep_it(app: Application) -> laravel::Result<()> {
    start();
    let mail = mail::fake();
    let user = user().await?;
    schedule_deletion(&app, &user).await;

    let stored = User::find(user.id).await?.unwrap();
    assert!(stored.delete_after.is_some());
    mail.assert_queued_where::<DeletionScheduled>(|queued| queued.mailable().url.contains("/account/restore/"));

    // The link keeps the account, without signing in.
    let url = std::sync::Mutex::new(String::new());
    mail.assert_queued_where::<DeletionScheduled>(|queued| {
        *url.lock().unwrap() = queued.mailable().url.clone();
        true
    });
    let url = url.into_inner().unwrap();
    let path = &url[url.find("/account/restore/").unwrap()..];
    app.get(path).await.assert_redirect_to("/login");
    assert!(User::find(user.id).await?.unwrap().delete_after.is_none());

    // A link that was tampered with does nothing.
    app.get(format!("/account/restore/{}?signature=forged", user.id))
        .await
        .assert_status(403);
    Ok(())
}

#[laravel::test]
async fn signing_in_shows_the_scheduled_deletion_and_can_cancel_it(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    schedule_deletion(&app, &user).await;
    let user = User::find(user.id).await?.unwrap();

    app.get("/dashboard")
        .acting_as(&user)
        .await
        .assert_redirect_to("/account/scheduled");
    app.get("/account/scheduled")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_inertia()
        .component("ScheduledDeletion");
    app.post("/account/keep")
        .acting_as(&user)
        .await
        .assert_redirect_to("/dashboard");
    let user = User::find(user.id).await?.unwrap();
    assert!(user.delete_after.is_none());
    app.get("/dashboard").acting_as(&user).await.assert_ok();
    Ok(())
}

#[laravel::test]
async fn a_scheduled_account_is_purged_after_14_days(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let pid = 1_800_000 + user.id as i32;
    let name = format!("Gone {}", user.id);
    state().add(pid, &name, "pw", Some(user.id as i64));
    state().block(pid, 42);
    schedule_deletion(&app, &user).await;

    // Not before the 14 days are over.
    app.travel(13.days());
    app::http::handlers::account::purge().await?;
    assert!(User::find(user.id).await?.is_some());
    assert_eq!(state().pid_of(&name), Some(pid));

    app.travel(2.days());
    app::http::handlers::account::purge().await?;
    assert!(User::find(user.id).await?.is_none());
    assert_eq!(state().pid_of(&name), None);
    assert!(state().pid_of(&format!("Deleted #{pid}")).is_some());
    assert_eq!(state().owner_of(&format!("Deleted #{pid}")), None);
    assert!(!state().blocks.contains(&(pid, 42)));
    Ok(())
}

#[laravel::test]
async fn deleting_a_game_account_needs_a_proof(app: Application) -> laravel::Result<()> {
    start();
    let user = user().await?;
    let pid = 1_900_000 + user.id as i32;
    let name = format!("Alt {}", user.id);
    state().add(pid, &name, "pw", Some(user.id as i64));
    let pid_text = pid.to_string();

    app.post("/game-accounts/delete")
        .acting_as(&user)
        .form([("pid", pid_text.as_str()), ("password", "wrong")])
        .await
        .assert_invalid(&["password"]);
    assert_eq!(state().pid_of(&name), Some(pid));

    app.post("/game-accounts/delete")
        .acting_as(&user)
        .form([("pid", pid_text.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/dashboard");
    assert_eq!(state().pid_of(&name), None);
    assert_eq!(state().owned(user.id as i64), 0);
    Ok(())
}

#[laravel::test]
async fn nobody_deletes_another_users_game_account(app: Application) -> laravel::Result<()> {
    start();
    let (owner, other) = (user().await?, user().await?);
    let pid = 2_000_000 + owner.id as i32;
    let name = format!("Mine {}", owner.id);
    state().add(pid, &name, "pw", Some(owner.id as i64));

    app.post("/game-accounts/delete")
        .acting_as(&other)
        .form([("pid", pid.to_string().as_str()), ("password", "password")])
        .await
        .assert_status(404);
    assert_eq!(state().pid_of(&name), Some(pid));
    Ok(())
}
