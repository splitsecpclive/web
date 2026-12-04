mod support;

use laravel::testing::prelude::*;
use support::*;

#[laravel::test]
async fn anyone_may_see_the_statistics(app: Application) {
    start();
    app.get("/statistics").await.assert_ok().assert_see("peakPlayers");
}

#[laravel::test]
async fn the_page_shows_the_game_servers_numbers(app: Application) {
    start();
    app.get("/statistics").await.assert_see(r#""players":2"#);
}

#[laravel::test]
async fn the_page_shows_the_modes_and_the_capacity(app: Application) {
    start();
    app.get("/statistics")
        .await
        .assert_see(r#""capacity":224"#)
        .assert_see(r#""survival":{"public":1,"private":0}"#);
}
