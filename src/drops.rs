//! Twitch's own Drops pages, shown inside Rustream's window. Twitch offers no API for a viewer's
//! progress and doesn't allow these pages in a frame, so they get a view of their own. It shares the
//! Twitch sign-in with the player, and has no way to send commands to Rustream except "watch this channel".

use serde_json::{json, Value};
use tao::{event_loop::EventLoopProxy, window::Window};
use wry::{
    dpi::{LogicalPosition, LogicalSize},
    NewWindowResponse, PageLoadEvent, Rect, WebView, WebViewBuilder,
};

use crate::platform::{self, shell_open};

/// Hides Twitch's menus once signed in, and hands channel links to Rustream's player.
const SCRIPT: &str = include_str!("../ui/drops.js");
const WATCH: &str = "https://app.localhost/watch/";

pub struct Drops {
    view: WebView,
    page: String,
}

fn address(page: &str) -> &'static str {
    match page {
        "campaigns" => "https://www.twitch.tv/drops/campaigns",
        _ => "https://www.twitch.tv/drops/inventory",
    }
}

fn host(url: &str) -> &str {
    url.strip_prefix("https://").and_then(|rest| rest.split(['/', '?', '#']).next()).unwrap_or("")
}

fn is_twitch(url: &str) -> bool {
    matches!(host(url), "www.twitch.tv" | "id.twitch.tv" | "passport.twitch.tv")
}

/// The "Continue with ..." buttons on Twitch's login finish in a small window of their own,
/// which Twitch opens blank and then fills in.
fn is_login_window(url: &str) -> bool {
    url == "about:blank" || matches!(host(url), "id.twitch.tv" | "passport.twitch.tv" | "accounts.google.com" | "www.amazon.com" | "appleid.apple.com")
}

fn channel(url: &str) -> Option<&str> {
    url.strip_prefix(WATCH).filter(|name| {
        (2..=25).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
    })
}

fn bounds(msg: &Value) -> Rect {
    let n = |key: &str| msg[key].as_f64().unwrap_or(0.0).max(0.0);
    Rect { position: LogicalPosition::new(n("x"), n("y")).into(), size: LogicalSize::new(n("w"), n("h")).into() }
}

impl Drops {
    pub fn open(main: &WebView, window: &Window, proxy: &EventLoopProxy<Value>, msg: &Value) -> wry::Result<Self> {
        let page = msg["page"].as_str().unwrap_or("").to_string();
        let light = msg["light"].as_bool().unwrap_or(false);
        let (watch, loaded) = (proxy.clone(), proxy.clone());
        let view = platform::share(WebViewBuilder::new(), main)
            .with_bounds(bounds(msg))
            .with_visible(false)
            .with_focused(false)
            .with_hotkeys_zoom(false)
            .with_background_color(if light { (247, 247, 248, 255) } else { (14, 14, 16, 255) })
            .with_initialization_script(SCRIPT.replace("LIGHT", if light { "true" } else { "false" }))
            .with_navigation_handler(move |url| {
                if let Some(name) = channel(&url) {
                    let _ = watch.send_event(json!({ "cmd": "drops-watch", "name": name }));
                    return false;
                }
                // The Mac also asks about frames inside the page, such as the login's robot check.
                if is_twitch(&url) || cfg!(target_os = "macos") {
                    return true;
                }
                if url.starts_with("https://") {
                    shell_open(&url);
                }
                false
            })
            .with_new_window_req_handler(|url, _| {
                if is_login_window(&url) {
                    return NewWindowResponse::Allow;
                }
                if url.starts_with("https://") {
                    shell_open(&url);
                }
                NewWindowResponse::Deny
            })
            .with_on_page_load_handler(move |event, _| {
                if matches!(event, PageLoadEvent::Finished) {
                    let _ = loaded.send_event(json!({ "cmd": "drops-ready" }));
                }
            })
            .with_url(address(&page))
            .build_as_child(&platform::parent(main, window))?;
        Ok(Self { view, page })
    }

    #[cfg(feature = "selftest")]
    pub fn view(&self) -> &WebView {
        &self.view
    }

    /// Follows the page's layout, and switches between progress and available drops.
    pub fn update(&mut self, msg: &Value) {
        let _ = self.view.set_bounds(bounds(msg));
        let page = msg["page"].as_str().unwrap_or("");
        if page != self.page {
            self.page = page.to_string();
            let _ = self.view.set_visible(false);
            let _ = self.view.load_url(address(page));
        }
    }

    pub fn show(&self) {
        let _ = self.view.set_visible(true);
    }

    pub fn reload(&self) {
        let _ = self.view.load_url(address(&self.page));
    }
}
