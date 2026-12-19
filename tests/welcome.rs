mod support;

use app::models::User;
use laravel::testing::prelude::*;
use support::*;

#[laravel::test]
async fn the_welcome_page_renders(app: Application) {
    app.get("/").await.assert_ok();
}

#[laravel::test]
async fn the_homepage_has_the_live_lobby_numbers(app: Application) {
    start();
    app.get("/")
        .await
        .assert_see(r#""capacity":224"#)
        .assert_see(r#""modes":{"race""#);
}

#[laravel::test]
async fn the_homepage_shows_the_other_community_servers_when_peering_reports_them(app: Application) {
    start();
    app.get("/")
        .await
        .assert_see(r#""peers":[{"label":"revised","online":true,"players":5,"lobbies":2}"#)
        .assert_see(r#"{"label":"boa","online":false"#);
}

#[laravel::test]
async fn the_welcome_page_knows_who_is_signed_in(app: Application) -> laravel::Result<()> {
    app.get("/").await.assert_see(r#""signedIn":false"#);
    let user = User::factory().create().await?;
    app.get("/").acting_as(&user).await.assert_see(r#""signedIn":true"#);
    Ok(())
}

#[laravel::test]
async fn every_page_names_the_signed_in_user_for_the_menu(app: Application) -> laravel::Result<()> {
    app.get("/legal").await.assert_see(r#""username":null"#);
    let user = User::factory().create().await?;
    app.get("/legal")
        .acting_as(&user)
        .await
        .assert_see(&format!(r#""username":"{}""#, user.name));
    Ok(())
}

#[laravel::test]
async fn links_to_the_site_get_a_picture_with_a_full_address(app: Application) {
    let page = app.get("/").await.text();
    let content = page
        .split_once(r#"<meta property="og:image" content=""#)
        .and_then(|(_, rest)| rest.split_once('"'))
        .map(|(content, _)| content.replace("&#x2f;", "/"))
        .expect("an og:image tag");
    assert_eq!(content, format!("{}/og-image.jpg", laravel::config().app.url));
}
