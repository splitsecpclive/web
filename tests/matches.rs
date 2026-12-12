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

#[laravel::test]
async fn a_replay_downloads_as_the_decoded_file(app: Application) {
    start();
    let response = app.get("/matches/1/replay.json").await;
    response
        .assert_ok()
        .assert_header(
            "content-disposition",
            r#"attachment; filename="splitsecpclive-match-00000000-0000-4000-8000-000000000001.json""#,
        )
        .assert_see(r#""format":"splitsecpclive-replay","version":2"#)
        .assert_see(r#""car":7"#);
}

#[laravel::test]
async fn a_replay_file_carries_its_own_schema_and_meets_it(app: Application) {
    start();
    let file: serde_json::Value = serde_json::from_str(&app.get("/matches/1/replay.json").await.text()).unwrap();
    let schema = &file["schema"];
    assert_eq!(schema["$schema"], "https://json-schema.org/draft/2020-12/schema");
    assert_eq!(schema["properties"]["version"]["const"], file["version"]);
    assert_eq!(schema["properties"]["format"]["const"], file["format"]);
    // Every field the schema requires is there, at the top and in each frame.
    for key in schema["required"].as_array().unwrap() {
        assert!(file.get(key.as_str().unwrap()).is_some(), "missing {key}");
    }
    let frame = &file["frames"][0];
    for key in schema["properties"]["frames"]["items"]["required"].as_array().unwrap() {
        assert!(frame.get(key.as_str().unwrap()).is_some(), "frame missing {key}");
    }
    // And nothing at the top that the schema does not describe.
    for key in file.as_object().unwrap().keys() {
        assert!(schema["properties"].get(key).is_some(), "undescribed {key}");
    }
}

#[laravel::test]
async fn the_history_lists_the_match_being_raced(app: Application) {
    start();
    // The heading and link render in the browser; the server sends the match.
    app.get("/matches")
        .await
        .assert_ok()
        .assert_see(r#""live_matches":[{"id":"123e4567-e89b-42d3-a456-426614174000""#);
}

#[laravel::test]
async fn a_match_under_way_opens_its_live_page(app: Application) {
    start();
    // The stand-in's live match has no replay yet.
    app.get("/matches/123e4567-e89b-42d3-a456-426614174000")
        .await
        .assert_ok()
        .assert_inertia()
        .component("LiveReplay");
}

#[laravel::test]
async fn anyone_may_open_the_replay_player(app: Application) {
    app.get("/replays/player")
        .await
        .assert_ok()
        .assert_inertia()
        .component("ReplayPlayer");
}

#[laravel::test]
async fn the_history_is_paged(app: Application) {
    start();
    // The stand-in has 60 matches: three pages of 25, and each page's first match tells its offset.
    app.get("/matches")
        .await
        .assert_ok()
        .assert_see(r#""page":1"#)
        .assert_see(r#""pages":3"#)
        .assert_see(r#""total":60"#)
        .assert_see(r#""id":"00000000-0000-4000-8000-000000000001","#);
    app.get("/matches?page=2")
        .await
        .assert_ok()
        .assert_see(r#""page":2"#)
        .assert_see(r#""id":"00000000-0000-4000-8000-00000000001a","#);
    // Nonsense pages are the first.
    app.get("/matches?page=0").await.assert_ok().assert_see(r#""page":1"#);
    app.get("/matches?page=abc").await.assert_ok().assert_see(r#""page":1"#);
}
