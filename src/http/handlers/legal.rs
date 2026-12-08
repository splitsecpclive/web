use laravel::inertia::{self, Page, props};

/// The Terms & Conditions and Privacy Policy (`resources/content/legal.md`).
pub async fn show() -> laravel::Result<Page> {
    Ok(inertia::render("Legal", props! {}))
}
