#![windows_subsystem = "windows"]

mod drops;
mod update;
mod usage;

use std::{borrow::Cow, fs, os::windows::ffi::OsStrExt, path::{Path, PathBuf}};

use serde_json::{json, Value};
use tao::{
    dpi::LogicalSize,
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, DeviceEventFilter, EventLoopBuilder},
    platform::windows::{IconExtWindows, WindowBuilderExtWindows},
    window::{Fullscreen, Icon, ResizeDirection, Window, WindowBuilder},
};
use wry::{
    http::{header, Request, Response},
    MemoryUsageLevel, NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows,
};

const HTML: &str = include_str!("../ui/index.html");
const CSS: &str = include_str!("../ui/style.css");
const JS: &str = include_str!("../ui/app.js");
/// Microsoft's WebView2 loader, unpacked at startup so the app ships as one file.
const LOADER: &[u8] = include_bytes!("../assets/WebView2Loader.dll");

const CSP: &str = "default-src 'none'; \
    script-src 'self' https://player.twitch.tv https://embed.twitch.tv; \
    style-src 'self' 'unsafe-inline'; \
    img-src 'self' data: https://static-cdn.jtvnw.net; \
    connect-src https://id.twitch.tv https://api.twitch.tv https://decapi.me https://static-cdn.jtvnw.net wss://irc-ws.chat.twitch.tv; \
    frame-src https://player.twitch.tv https://embed.twitch.tv https://www.twitch.tv; \
    base-uri 'none'; form-action 'none'";

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryW(name: *const u16) -> isize;
}
#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteW(hwnd: isize, op: *const u16, file: *const u16, args: *const u16, dir: *const u16, show: i32) -> isize;
}
/// Windows' DPAPI blob: data encrypted for the signed-in Windows user only.
#[repr(C)]
struct Blob {
    len: u32,
    data: *mut u8,
}
#[link(name = "crypt32")]
extern "system" {
    fn CryptProtectData(input: *const Blob, name: *const u16, entropy: *const Blob, reserved: *const u8, prompt: *const u8, flags: u32, output: *mut Blob) -> i32;
    fn CryptUnprotectData(input: *const Blob, name: *mut *mut u16, entropy: *const Blob, reserved: *const u8, prompt: *const u8, flags: u32, output: *mut Blob) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn LocalFree(ptr: *mut u8) -> *mut u8;
}
#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, kind: u32) -> i32;
}

fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain(Some(0)).collect()
}

fn shell_open(target: impl AsRef<std::ffi::OsStr>) {
    let (op, file) = (wide("open"), wide(target));
    unsafe { ShellExecuteW(0, op.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
}

fn fail(message: &str) -> ! {
    let (text, caption) = (wide(message), wide("Rustream"));
    unsafe { MessageBoxW(0, text.as_ptr(), caption.as_ptr(), 0x10) };
    std::process::exit(1)
}

fn writable(dir: &Path) -> bool {
    let probe = dir.join(".write-test");
    let ok = fs::create_dir_all(dir).is_ok() && fs::write(&probe, b"").is_ok();
    let _ = fs::remove_file(probe);
    ok
}

/// Everything lives beside the exe. Read-only locations fall back to %LOCALAPPDATA%.
fn data_dir() -> PathBuf {
    let beside = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("Rustream-data")));
    let local = std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("Rustream"));
    beside.into_iter().chain(local).find(|d| writable(d))
        .unwrap_or_else(|| fail("Rustream couldn't create its data folder. Move the app to a folder you can write to and open it again."))
}

fn load_webview2(dir: &Path) {
    let path = dir.join("WebView2Loader.dll");
    if fs::read(&path).map_or(true, |b| b != LOADER) {
        let _ = fs::write(&path, LOADER);
    }
    if unsafe { LoadLibraryW(wide(&path).as_ptr()) } == 0 {
        fail("Rustream couldn't load WebView2Loader.dll from its data folder.");
    }
}

fn read_json(path: &Path) -> Value {
    fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

fn write_json(path: &Path, value: &Value) {
    let tmp = path.with_extension("tmp");
    if fs::write(&tmp, value.to_string()).is_ok() {
        let _ = fs::rename(tmp, path);
    }
}

fn dpapi(data: &[u8], encrypt: bool) -> Option<Vec<u8>> {
    const NO_UI: u32 = 1;
    let input = Blob { len: data.len() as u32, data: data.as_ptr() as *mut u8 };
    let mut out = Blob { len: 0, data: std::ptr::null_mut() };
    let (none, null) = (std::ptr::null(), std::ptr::null());
    unsafe {
        let ok = if encrypt {
            CryptProtectData(&input, std::ptr::null(), none, null, null, NO_UI, &mut out)
        } else {
            CryptUnprotectData(&input, std::ptr::null_mut(), none, null, null, NO_UI, &mut out)
        };
        if ok == 0 || out.data.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(out.data, out.len as usize).to_vec();
        LocalFree(out.data);
        Some(bytes)
    }
}

fn save_secret(path: &Path, text: &str) {
    let tmp = path.with_extension("tmp");
    if let Some(bytes) = dpapi(text.as_bytes(), true) {
        if fs::write(&tmp, bytes).is_ok() {
            let _ = fs::rename(tmp, path);
        }
    }
}

fn load_secret(path: &Path) -> Option<String> {
    String::from_utf8(dpapi(&fs::read(path).ok()?, false)?).ok()
}

fn respond(mime: &str, body: Cow<'static, [u8]>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_SECURITY_POLICY, CSP)
        .header(header::CACHE_CONTROL, "no-store")
        .body(body)
        .unwrap()
}

/// Twitch's player and chat are embedded frames. WebView2 hides their cookies by default, so they
/// would never know you are signed in. This changes only Rustream's own browser profile.
fn let_twitch_frames_sign_in(webview: &WebView) -> windows_core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use windows_core::Interface;
    unsafe {
        webview.webview().cast::<ICoreWebView2_13>()?.Profile()?.cast::<ICoreWebView2Profile3>()?
            .SetPreferredTrackingPreventionLevel(COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE)
    }
}

fn is_twitch_login(url: &str) -> bool {
    ["https://www.twitch.tv/activate", "https://www.twitch.tv/login", "https://www.twitch.tv/signup", "https://id.twitch.tv/", "https://passport.twitch.tv/"]
        .iter()
        .any(|p| url.starts_with(p))
}

fn save_window(window: &Window, path: &Path) {
    if window.is_minimized() {
        return;
    }
    let mut state = read_json(path);
    if !state.is_object() {
        state = json!({});
    }
    let max = window.is_maximized();
    state["max"] = json!(max);
    if !max && window.fullscreen().is_none() {
        let size = window.inner_size().to_logical::<f64>(window.scale_factor());
        state["w"] = json!(size.width);
        state["h"] = json!(size.height);
    }
    write_json(path, &state);
}

/// Lets WebView2 hand back memory it is only keeping for speed. Pages keep running.
fn save_memory(webview: &WebView, low: bool) {
    let _ = webview.set_memory_usage_level(if low { MemoryUsageLevel::Low } else { MemoryUsageLevel::Normal });
}

fn main() {
    let exe = std::env::current_exe().unwrap_or_default();
    let updated = update::finish(&exe);
    let dir = data_dir();
    load_webview2(&dir);
    let (state_file, window_file) = (dir.join("settings.json"), dir.join("window.json"));
    let auth_file = dir.join("twitch-login.bin");

    let event_loop = EventLoopBuilder::<Value>::with_user_event().build();
    // Raw mouse and keyboard events aren't used, so don't wake up for every mouse move.
    event_loop.set_device_event_filter(DeviceEventFilter::Always);
    let proxy = event_loop.create_proxy();

    let win = read_json(&window_file);
    let size = LogicalSize::new(
        win["w"].as_f64().unwrap_or(1420.0).clamp(940.0, 7680.0),
        win["h"].as_f64().unwrap_or(860.0).clamp(620.0, 4320.0),
    );
    let window = WindowBuilder::new()
        .with_title("Rustream")
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_window_icon(Icon::from_resource(1, None).ok())
        .with_background_color((24, 18, 32, 255))
        .with_inner_size(size)
        .with_min_inner_size(LogicalSize::new(940.0, 620.0))
        .with_maximized(win["max"].as_bool().unwrap_or(false))
        .build(&event_loop)
        .unwrap_or_else(|e| fail(&format!("Rustream couldn't open its window.\n\n{e}")));

    let page_state = state_file.clone();
    let (drops_proxy, update_proxy) = (proxy.clone(), proxy.clone());
    let app = json!({ "version": update::VERSION, "updates": update::enabled(), "updated": updated });
    let mut context = WebContext::new(Some(dir.join("browser")));
    let webview = WebViewBuilder::new_with_web_context(&mut context)
        .with_https_scheme(true)
        .with_background_color((24, 18, 32, 255))
        .with_autoplay(true)
        .with_hotkeys_zoom(false)
        .with_browser_accelerator_keys(false)
        .with_custom_protocol("app".into(), move |_, req| match req.uri().path() {
            "/" => respond("text/html; charset=utf-8", HTML.as_bytes().into()),
            "/style.css" => respond("text/css; charset=utf-8", CSS.as_bytes().into()),
            "/app.js" => respond("text/javascript; charset=utf-8", JS.as_bytes().into()),
            "/state.js" => respond(
                "text/javascript; charset=utf-8",
                // Loaded before the page is drawn, so the loading screen already has the chosen design.
                format!("window.APP={app};window.SAVED={};{}", read_json(&page_state), "{const s=window.SAVED?.settings||{},r=document.documentElement;r.dataset.design=s.design||'glass';if(s.accent)r.style.setProperty('--accent',s.accent)}").into_bytes().into(),
            ),
            _ => Response::builder().status(404).body(Cow::Borrowed(&b""[..])).unwrap(),
        })
        // Only our own page may navigate this window.
        .with_navigation_handler(|url| url.starts_with("https://app.localhost/") || url.starts_with("app://localhost"))
        .with_new_window_req_handler(|url, _| {
            if is_twitch_login(&url) {
                return NewWindowResponse::Allow;
            }
            if url.starts_with("https://") {
                shell_open(&url);
            }
            NewWindowResponse::Deny
        })
        .with_ipc_handler(move |req: Request<String>| {
            // Ignore anything an embedded frame might send.
            if req.uri().host() == Some("app.localhost") {
                if let Ok(msg) = serde_json::from_str(req.body()) {
                    let _ = proxy.send_event(msg);
                }
            }
        })
        .with_url("app://localhost/")
        .build(&window)
        .unwrap_or_else(|e| fail(&format!("Rustream needs Microsoft's WebView2 Runtime, which comes with Windows 11.\n\n{e}")));

    let _ = let_twitch_frames_sign_in(&webview);

    let mut last = (false, false);
    let mut usage = usage::Usage::new();
    let mut drops: Option<drops::Drops> = None;
    let mut newer: Option<String> = None;
    event_loop.run(move |event, _, flow| {
        let _ = &context;
        match event {
            Event::NewEvents(StartCause::Init) => *flow = ControlFlow::Wait,
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                save_window(&window, &window_file);
                *flow = ControlFlow::Exit;
            }
            Event::WindowEvent { event: WindowEvent::Resized(_), .. } => {
                let now = (window.is_minimized(), window.is_maximized());
                if now != last {
                    if now.0 != last.0 {
                        save_memory(&webview, now.0);
                    }
                    last = now;
                    let _ = webview.evaluate_script(&format!("window.onWindowState?.({},{})", now.0, now.1));
                }
            }
            Event::UserEvent(msg) => match msg["cmd"].as_str().unwrap_or("") {
                "drag" => { let _ = window.drag_window(); }
                "resize" => {
                    use ResizeDirection::*;
                    let direction = match msg["dir"].as_str().unwrap_or("") {
                        "n" => North, "s" => South, "e" => East, "w" => West,
                        "ne" => NorthEast, "nw" => NorthWest, "se" => SouthEast, "sw" => SouthWest,
                        _ => return,
                    };
                    let _ = window.drag_resize_window(direction);
                }
                "min" => window.set_minimized(true),
                "max" => window.set_maximized(!window.is_maximized()),
                "close" => {
                    save_window(&window, &window_file);
                    *flow = ControlFlow::Exit;
                }
                "fullscreen" => window.set_fullscreen(
                    msg["on"].as_bool().unwrap_or(false).then(|| Fullscreen::Borderless(None)),
                ),
                "top" => window.set_always_on_top(msg["on"].as_bool().unwrap_or(false)),
                "open" => {
                    if let Some(url) = msg["url"].as_str().filter(|u| u.starts_with("https://")) {
                        shell_open(url);
                    }
                }
                "window" => {
                    let (min, max) = (window.is_minimized(), window.is_maximized());
                    let _ = webview.evaluate_script(&format!("window.onWindowState?.({min},{max})"));
                }
                "usage" => {
                    let (bytes, cpu) = usage.read();
                    let _ = webview.evaluate_script(&format!("window.onUsage?.({bytes},{cpu:.2})"));
                }
                "memory" => save_memory(&webview, msg["low"].as_bool().unwrap_or(false) || window.is_minimized()),
                "drops" => match &mut drops {
                    Some(open) => open.update(&msg),
                    None => match drops::Drops::open(&webview, &window, &drops_proxy, &msg) {
                        Ok(view) => drops = Some(view),
                        Err(_) => { let _ = webview.evaluate_script("window.onDrops?.('failed')"); }
                    },
                },
                "drops-ready" => if let Some(open) = &drops {
                    open.show();
                    let _ = webview.evaluate_script("window.onDrops?.('ready')");
                },
                "drops-reload" => if let Some(open) = &drops { open.reload() },
                "drops-close" => drops = None,
                "drops-watch" => {
                    let _ = webview.evaluate_script(&format!("window.onDrops?.('watch',{})", msg["name"]));
                }
                "update-check" => update::check(&update_proxy),
                "update-install" => if let Some(version) = &newer {
                    update::install(&update_proxy, version.clone(), exe.clone());
                },
                "update" => {
                    if let Some(version) = msg["version"].as_str() {
                        newer = Some(version.into());
                    }
                    let _ = webview.evaluate_script(&format!("window.onUpdate?.({msg})"));
                }
                "update-restart" => {
                    save_window(&window, &window_file);
                    if update::restart(&exe) {
                        *flow = ControlFlow::Exit;
                    } else {
                        let _ = webview.evaluate_script("window.onUpdate?.({state:'error',text:'The update is installed. Close Rustream and open it again to use it.'})");
                    }
                }
                "data" => shell_open(&dir),
                // The sign-in never goes through settings.json or a URL that an embedded frame could load.
                "auth-load" => {
                    let auth = json!(load_secret(&auth_file)).to_string();
                    let _ = webview.evaluate_script(&format!("window.onAuth?.({auth})"));
                }
                "auth-save" => {
                    if let Some(text) = msg["data"].as_str() {
                        save_secret(&auth_file, text);
                    }
                }
                "auth-clear" => {
                    let _ = fs::remove_file(&auth_file);
                    let _ = webview.clear_all_browsing_data();
                }
                "save" if msg["state"].is_object() => write_json(&state_file, &msg["state"]),
                _ => {}
            },
            _ => {}
        }
    });
}
