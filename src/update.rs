//! Updates from GitHub Releases. On Windows an update is only installed if it was signed by release.ps1
//! with the private key that belongs to assets/update-key.pub. On the Mac the download opens in the browser.

#[cfg_attr(target_os = "macos", path = "update_mac.rs")]
#[cfg_attr(windows, path = "update_windows.rs")]
mod os;

use std::{sync::atomic::{AtomicBool, Ordering}, thread};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;

use os::get;
pub use os::{finish, install, restart};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
/// `repository` in Cargo.toml. Updates are off while it is missing.
const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");
/// Only set when building the updater's own test, which runs against a local server.
const TEST_SERVER: Option<&str> = option_env!("RUSTREAM_UPDATE_TEST");
const OFFLINE: &str = "Couldn't reach GitHub. Check your connection and try again.";
static BUSY: AtomicBool = AtomicBool::new(false);

/// Exactly "1.2.3": this also ends up in a URL, so nothing else may pass.
fn parse(version: &str) -> Option<[u32; 3]> {
    if !version.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return None;
    }
    let parts = version.split('.').map(|p| p.parse().ok()).collect::<Option<Vec<u32>>>()?;
    parts.try_into().ok()
}

fn repo() -> Option<&'static str> {
    REPOSITORY.strip_prefix("https://github.com/").map(|r| r.trim_end_matches('/')).filter(|r| r.split('/').count() == 2)
}

pub fn enabled() -> bool {
    repo().is_some()
}

fn look() -> Result<Value, &'static str> {
    let api = TEST_SERVER.unwrap_or("https://api.github.com");
    let url = format!("{api}/repos/{}/releases/latest", repo().ok_or("Updates aren't set up in this version.")?);
    let (status, body) = get(&url).ok_or(OFFLINE)?;
    match status {
        200 => {}
        404 => return Ok(json!({ "state": "latest" })), // nothing published yet
        403 | 429 => return Err("GitHub is limiting checks from your network. Try again in an hour."),
        _ => return Err("GitHub had a problem. Try again later."),
    }
    let release: Value = serde_json::from_slice(&body).map_err(|_| OFFLINE)?;
    let version = release["tag_name"].as_str().map(|t| t.trim_start_matches('v')).unwrap_or("");
    let newest = parse(version).ok_or("The newest release has a version Rustream can't read.")?;
    // The Mac download is added a few minutes after the Windows one.
    let ready = cfg!(windows) || release["assets"].as_array().is_some_and(|a| a.iter().any(|a| a["name"] == "Rustream-mac.zip"));
    Ok(if ready && Some(newest) > parse(VERSION) { json!({ "state": "available", "version": version }) } else { json!({ "state": "latest" }) })
}

fn work(proxy: &EventLoopProxy<Value>, job: impl FnOnce() -> Result<Value, &'static str> + Send + 'static) {
    if BUSY.swap(true, Ordering::SeqCst) {
        return;
    }
    let proxy = proxy.clone();
    thread::spawn(move || {
        let mut event = job().unwrap_or_else(|text| json!({ "state": "error", "text": text }));
        if event["cmd"].is_null() {
            event["cmd"] = json!("update");
        }
        BUSY.store(false, Ordering::SeqCst);
        let _ = proxy.send_event(event);
    });
}

pub fn check(proxy: &EventLoopProxy<Value>) {
    work(proxy, look);
}
