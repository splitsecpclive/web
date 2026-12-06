mod support;

use laravel::testing::prelude::*;
use support::*;

#[laravel::test]
async fn anyone_may_see_the_match_history(app: Application) {
    start();
    app.get("/matches").await.assert_ok().assert_see("Matches");
}

#[laravel::test]
async fn the_page_shows_the_map_mode_and_cars(app: Application) {
    start();
    app.get("/matches")
        .await
        .assert_see(r#""track":4"#)
        .assert_see(r#""car":"Musclecar_01""#)
        .assert_see(r#""name":"Racer_Two""#);
}

#[laravel::test]
async fn a_match_has_a_replay_page(app: Application) {
    start();
    app.get("/matches/1").await.assert_ok().assert_see(r#""car":7"#);
}
