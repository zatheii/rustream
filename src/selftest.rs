//! Runs a script in Rustream's page and writes down what happens, for machines nobody is sitting at.
//! Only in builds with the "selftest" feature, which releases never have.

use std::{fs, io::Write, process::Command, thread, time::Duration};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;
use wry::{http::Request, WebView};

/// Lets the embedded Twitch frames report on themselves.
pub const FRAMES: &str = r#"if (window.top !== window) setInterval(() => {
  const v = document.querySelector('video'), at = location.host + location.pathname;
  window.webkit?.messageHandlers?.ipc?.postMessage(JSON.stringify({ cmd: 'test', frame: at, cookies: document.cookie.split(';').filter(Boolean).length,
    video: v && [v.currentTime.toFixed(1), v.videoHeight, v.paused, v.readyState, v.error?.message || ''], text: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 160) }));
}, 5000);"#;

fn log(text: &str) {
    let path = std::env::var("RUSTREAM_SELFTEST_LOG").unwrap_or_else(|_| "selftest.log".into());
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{text}");
    }
}

pub fn from_frame(req: &Request<String>, proxy: &EventLoopProxy<Value>) {
    if let Ok(msg) = serde_json::from_str::<Value>(req.body()) {
        if msg["cmd"] == "test" && msg["frame"].is_string() {
            let _ = proxy.send_event(msg);
        }
    }
}

pub fn start(proxy: EventLoopProxy<Value>) {
    let Some(script) = std::env::var("RUSTREAM_SELFTEST").ok().and_then(|f| fs::read_to_string(f).ok()) else { return };
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(6));
        let _ = proxy.send_event(json!({ "cmd": "test", "run": script }));
    });
}

pub fn handle(msg: &Value, main: &WebView, drops: Option<&WebView>) {
    if let Some(script) = msg["run"].as_str() {
        let _ = main.evaluate_script(script);
    } else if let Some(script) = msg["drops"].as_str() {
        match drops {
            Some(view) => { let _ = view.evaluate_script_with_callback(script, |answer| log(&format!("drops: {answer}"))); }
            None => log("drops: no view"),
        }
    } else if let Some(name) = msg["shot"].as_str() {
        let ok = Command::new("/usr/sbin/screencapture").args(["-x", &format!("{name}.png")]).status().is_ok_and(|s| s.success());
        log(&format!("shot {name}: {ok}"));
    } else if msg["frame"].is_string() {
        log(&format!("frame: {msg}"));
    } else {
        log(msg["text"].as_str().unwrap_or("?"));
    }
}
