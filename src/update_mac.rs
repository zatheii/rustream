//! Updates on the Mac: checks with the system's curl, then hands the download to the browser.

use std::{path::{Path, PathBuf}, process::Command};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;

use super::{repo, work, VERSION};
use crate::platform::shell_open;

pub fn get(url: &str) -> Option<(u32, Vec<u8>)> {
    let agent = format!("Rustream/{VERSION}");
    let out = Command::new("/usr/bin/curl")
        .args(["--silent", "--location", "--proto", "=https", "--max-time", "20", "--user-agent", &agent, "--write-out", "%{http_code}", url])
        .output()
        .ok()?;
    let mut body = out.stdout;
    if !out.status.success() || body.len() < 3 {
        return None;
    }
    let status = body.split_off(body.len() - 3);
    Some((std::str::from_utf8(&status).ok()?.parse().ok()?, body))
}

pub fn install(proxy: &EventLoopProxy<Value>, version: String, _: PathBuf) {
    work(proxy, move || {
        shell_open(format!("https://github.com/{}/releases/download/v{version}/Rustream-mac.zip", repo().unwrap_or("")));
        Ok(json!({ "state": "opened", "version": version }))
    });
}

/// Only Windows replaces its own file.
pub fn restart(_: &Path) -> bool {
    false
}

pub fn finish(_: &Path) -> bool {
    false
}
