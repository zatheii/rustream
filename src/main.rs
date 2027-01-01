#![windows_subsystem = "windows"]

mod drops;
#[cfg(feature = "selftest")]
mod selftest;
#[cfg_attr(target_os = "macos", path = "tray_mac.rs")]
mod tray;
mod update;
#[cfg_attr(target_os = "macos", path = "usage_mac.rs")]
mod usage;
#[cfg_attr(target_os = "macos", path = "voice_mac.rs")]
mod voice;
#[cfg(target_os = "macos")]
#[path = "mac.rs"]
mod platform;
#[cfg(windows)]
#[path = "windows.rs"]
mod platform;

use std::{borrow::Cow, fs, path::Path};

use platform::{data_dir, fail, save_memory, shell_open};

use serde_json::{json, Value};
use tao::{
    dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, DeviceEventFilter, EventLoopBuilder},
    window::{Fullscreen, ResizeDirection, Window, WindowBuilder},
};
use wry::{http::Request, NewWindowResponse, WebContext, WebView, WebViewBuilder};

/// Type and contents of one of the page's files.
type File = (&'static str, Cow<'static, [u8]>);

const HTML: &str = include_str!("../ui/index.html");
const CSS: &str = include_str!("../ui/style.css");
const JS: &str = include_str!("../ui/app.js");
const FRAME: &str = include_str!("../ui/frame.js");
const CSP: &str = "default-src 'none'; \
    script-src 'self' https://player.twitch.tv https://embed.twitch.tv; \
    style-src 'self' 'unsafe-inline'; \
    img-src 'self' data: https://static-cdn.jtvnw.net https://cdn.7tv.app https://cdn.betterttv.net https://cdn.frankerfacez.com; \
    connect-src https://id.twitch.tv https://api.twitch.tv https://decapi.me https://static-cdn.jtvnw.net wss://irc-ws.chat.twitch.tv wss://eventsub.wss.twitch.tv https://7tv.io https://api.betterttv.net https://api.frankerfacez.com; \
    frame-src https://player.twitch.tv https://embed.twitch.tv https://www.twitch.tv; \
    base-uri 'none'; form-action 'none'";

fn read_json(path: &Path) -> Value {
    fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

fn write_json(path: &Path, value: &Value) {
    let tmp = path.with_extension("tmp");
    if fs::write(&tmp, value.to_string()).is_ok() {
        let _ = fs::rename(tmp, path);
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
        let size = platform::size(window).to_logical::<f64>(window.scale_factor());
        state["w"] = json!(size.width);
        state["h"] = json!(size.height);
    }
    write_json(path, &state);
}

const MIN_SIZE: LogicalSize<f64> = LogicalSize::new(940.0, 620.0);

/// The floating player: the same window, small and above other apps. This is what it goes back to.
struct Float {
    max: bool,
    place: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
}

/// The bar above the video and the edge around it, as in style.css.
fn float_size(width: f64) -> LogicalSize<f64> {
    let width = width.clamp(360.0, 1600.0).round();
    LogicalSize::new(width, ((width - 10.0) * 9.0 / 16.0 + 45.0).round())
}

impl Float {
    fn start(window: &Window, path: &Path) -> Self {
        window.set_fullscreen(None);
        save_window(window, path);
        let max = window.is_maximized();
        #[cfg(windows)]
        if max {
            window.set_maximized(false);
        }
        // A Mac leaves the maximized size slowly, so there the saved size is used.
        let place = (!max || cfg!(windows)).then(|| window.outer_position().ok().map(|at| (at, platform::size(window)))).flatten();
        let last = read_json(path)["float"].clone();
        let size = float_size(last["w"].as_f64().unwrap_or(480.0));
        let scale = window.scale_factor();
        let big = size.to_physical::<i32>(scale);
        let on_screen = |p: &PhysicalPosition<i32>| {
            let (x, y) = (p.x + big.width / 2, p.y + big.height / 2);
            window.available_monitors().any(|m| {
                let (at, size) = (m.position(), m.size());
                x >= at.x && y >= at.y && x < at.x + size.width as i32 && y < at.y + size.height as i32
            })
        };
        let at = last["x"].as_i64().zip(last["y"].as_i64()).map(|(x, y)| PhysicalPosition::new(x as i32, y as i32)).filter(on_screen).or_else(|| {
            // The first time: bottom right, above the taskbar
            let (screen, gap) = (window.current_monitor()?, LogicalPosition::new(24.0, 72.0).to_physical::<i32>(scale));
            let (at, size) = (screen.position(), screen.size());
            Some(PhysicalPosition::new(at.x + size.width as i32 - big.width - gap.x, at.y + size.height as i32 - big.height - gap.y))
        });
        window.set_min_inner_size(Some(float_size(0.0)));
        window.set_inner_size(size);
        if let Some(at) = at {
            window.set_outer_position(at);
        }
        window.set_always_on_top(true);
        window.set_visible_on_all_workspaces(true);
        Self { max, place }
    }

    /// Remembers where it was for the next time.
    fn save(window: &Window, path: &Path) {
        if window.is_minimized() || window.is_maximized() {
            return;
        }
        if let Ok(at) = window.outer_position() {
            let mut state = read_json(path);
            if !state.is_object() {
                state = json!({});
            }
            state["float"] = json!({ "x": at.x, "y": at.y, "w": platform::size(window).to_logical::<f64>(window.scale_factor()).width });
            write_json(path, &state);
        }
    }

    fn end(self, window: &Window, path: &Path, top: bool) {
        Self::save(window, path);
        if window.is_maximized() {
            window.set_maximized(false);
        }
        window.set_visible_on_all_workspaces(false);
        window.set_always_on_top(top);
        match self.place {
            Some((at, size)) => {
                window.set_outer_position(at);
                window.set_inner_size(size);
            }
            None => window.set_inner_size(window_size(&read_json(path))),
        }
        window.set_min_inner_size(Some(MIN_SIZE));
        if self.max {
            window.set_maximized(true);
        }
    }
}

fn window_size(saved: &Value) -> LogicalSize<f64> {
    LogicalSize::new(
        saved["w"].as_f64().unwrap_or(1420.0).clamp(940.0, 7680.0),
        saved["h"].as_f64().unwrap_or(860.0).clamp(620.0, 4320.0),
    )
}

/// Closing the window only hides it while Rustream keeps running in the background.
fn show(window: &Window, webview: &WebView, on: bool) {
    let _ = webview.set_visible(on);
    window.set_visible(on);
    if on {
        if window.is_minimized() {
            window.set_minimized(false);
        }
        window.set_focus();
        save_memory(webview, false);
    }
    let _ = webview.evaluate_script(&format!("window.onHidden?.({})", !on));
}

fn main() {
    let exe = std::env::current_exe().unwrap_or_default();
    let updated = update::finish(&exe);
    let dir = data_dir();
    // Started together with the computer
    let mut hidden = std::env::args().any(|a| a == "--background");
    if tray::already_open(&dir, !hidden) {
        return;
    }
    platform::prepare(&dir);
    let (state_file, window_file) = (dir.join("settings.json"), dir.join("window.json"));
    let auth_file = dir.join("twitch-login.bin");

    let event_loop = EventLoopBuilder::<Value>::with_user_event().build();
    #[cfg(target_os = "macos")]
    let _menu = platform::menu();
    // Raw mouse and keyboard events aren't used, so don't wake up for every mouse move.
    event_loop.set_device_event_filter(DeviceEventFilter::Always);
    let proxy = event_loop.create_proxy();

    let mut tray = Some(tray::Tray::new(&dir, &proxy));

    let win = read_json(&window_file);
    let window = platform::style(WindowBuilder::new())
        .with_title("Rustream")
        .with_background_color((24, 18, 32, 255))
        .with_inner_size(window_size(&win))
        .with_min_inner_size(MIN_SIZE)
        .with_maximized(win["max"].as_bool().unwrap_or(false))
        .with_visible(!hidden)
        .build(&event_loop)
        .unwrap_or_else(|e| fail(&format!("Rustream couldn't open its window.\n\n{e}")));

    let page_state = state_file.clone();
    let (drops_proxy, update_proxy) = (proxy.clone(), proxy.clone());
    let app = json!({ "version": update::VERSION, "updates": update::enabled(), "updated": updated, "mac": cfg!(target_os = "macos"), "hidden": hidden, "autostart": tray::starts_with_computer(&exe) });
    let mut context = WebContext::new(Some(dir.join("browser")));
    let file = move |path: &str| -> Option<File> {
        Some(match path {
            "/" => ("text/html; charset=utf-8", HTML.as_bytes().into()),
            "/style.css" => ("text/css; charset=utf-8", CSS.as_bytes().into()),
            "/app.js" => ("text/javascript; charset=utf-8", JS.as_bytes().into()),
            "/state.js" => (
                "text/javascript; charset=utf-8",
                // Loaded before the page is drawn, so the loading screen already has the chosen design.
                format!("window.APP={app};window.SAVED={};{}", read_json(&page_state), "{const s=window.SAVED?.settings||{},r=document.documentElement;r.dataset.design=s.design||'glass';if(APP.mac)r.dataset.os='mac';if(s.accent)r.style.setProperty('--accent',s.accent)}").into_bytes().into(),
            ),
            _ => return None,
        })
    };
    let (builder, home) = platform::page(WebViewBuilder::new_with_web_context(&mut context), file);
    let builder = builder
        .with_background_color((24, 18, 32, 255))
        .with_autoplay(true)
        .with_initialization_script_for_main_only(FRAME, false)
        .with_hotkeys_zoom(false);
    #[cfg(feature = "selftest")]
    let builder = builder.with_initialization_script_for_main_only(selftest::FRAMES, false);
    let webview = builder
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
            #[cfg(feature = "selftest")]
            selftest::from_frame(&req, &proxy);
            // Ignore anything an embedded frame might send.
            if req.uri().to_string().starts_with(&home) {
                if let Ok(msg) = serde_json::from_str(req.body()) {
                    let _ = proxy.send_event(msg);
                }
            }
        })
        .build(&window)
        .unwrap_or_else(|e| fail(&format!("Rustream couldn't start its web view. On Windows it needs Microsoft's WebView2 Runtime, which comes with Windows 11.\n\n{e}")));

    let _signs_in = platform::let_twitch_frames_sign_in(&webview);
    #[cfg(feature = "selftest")]
    selftest::log(&format!("frames may sign in: {}", format!("{:?}", _signs_in)));
    #[cfg(feature = "selftest")]
    selftest::start(update_proxy.clone());

    if hidden {
        let _ = webview.set_visible(false);
        save_memory(&webview, true);
    }
    // Whether closing the window keeps Rustream running. The page sends the setting.
    let mut stay = false;
    let mut last = (false, false);
    let mut float: Option<Float> = None;
    let mut usage = usage::Usage::new();
    let mut drops: Option<drops::Drops> = None;
    let mut check: Option<WebView> = None;
    let mut listening: Option<voice::Voice> = None;
    let mut newer: Option<String> = None;
    event_loop.run(move |event, _, flow| {
        let _ = &context;
        match event {
            Event::NewEvents(StartCause::Init) => *flow = ControlFlow::Wait,
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                let _ = update_proxy.send_event(json!({ "cmd": "close" }));
            }
            Event::LoopDestroyed => {
                if float.is_some() {
                    Float::save(&window, &window_file);
                } else if !hidden {
                    save_window(&window, &window_file);
                }
                tray = None;
            }
            // A click on the Dock icon
            #[cfg(target_os = "macos")]
            Event::Reopen { .. } => {
                hidden = false;
                show(&window, &webview, true);
            }
            Event::WindowEvent { event: WindowEvent::Resized(_), .. } => {
                let now = (window.is_minimized(), window.is_maximized());
                if now != last {
                    if now.0 != last.0 && !hidden {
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
                "close" if stay => {
                    #[cfg(target_os = "macos")]
                    if window.fullscreen().is_some() {
                        // Leaving full screen is animated, and hiding halfway leaves a black screen behind.
                        window.set_fullscreen(None);
                        let again = update_proxy.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(1200));
                            let _ = again.send_event(json!({ "cmd": "close" }));
                        });
                        return;
                    }
                    window.set_fullscreen(None);
                    if float.is_none() {
                        save_window(&window, &window_file);
                    }
                    hidden = true;
                    show(&window, &webview, false);
                }
                "close" | "quit" => *flow = ControlFlow::Exit,
                "show" | "notified" => {
                    hidden = false;
                    show(&window, &webview, true);
                    if msg["cmd"] == "notified" {
                        let _ = webview.evaluate_script(&format!("window.onNotified?.({})", msg["go"]));
                    }
                }
                "stay" => stay = msg["on"].as_bool().unwrap_or(false),
                "autostart" => tray::start_with_computer(&exe, msg["on"].as_bool().unwrap_or(false)),
                "notify" => if let Some(tray) = &mut tray {
                    let icon: Option<Vec<u8>> = msg["icon"].as_array().map(|a| a.iter().filter_map(|b| b.as_u64().map(|b| b as u8)).collect());
                    tray.notify(msg["title"].as_str().unwrap_or("Rustream"), msg["text"].as_str().unwrap_or(""), &msg["go"], icon.as_deref());
                },
                "fullscreen" => window.set_fullscreen(
                    msg["on"].as_bool().unwrap_or(false).then(|| Fullscreen::Borderless(None)),
                ),
                "float" => if msg["on"].as_bool().unwrap_or(false) {
                    if float.is_none() {
                        float = Some(Float::start(&window, &window_file));
                    }
                } else if let Some(open) = float.take() {
                    open.end(&window, &window_file, msg["top"].as_bool().unwrap_or(false));
                },
                "float-fit" => if float.is_some() {
                    window.set_inner_size(float_size(platform::size(&window).to_logical::<f64>(window.scale_factor()).width));
                },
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
                "memory" => save_memory(&webview, msg["low"].as_bool().unwrap_or(false) || hidden || window.is_minimized()),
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
                "drops-check" => if check.is_none() {
                    check = drops::check(&webview, &window, &drops_proxy).ok();
                },
                "drops-check-end" => check = None,
                "drops-found" => {
                    check = None;
                    let _ = webview.evaluate_script(&format!("window.onDropsFound?.({})", msg["list"]));
                }
                "keys" => if let Some(tray) = &tray {
                    let taken = tray.shortcuts(msg["list"].as_array().map_or(&[], |l| l));
                    let _ = webview.evaluate_script(&format!("window.onKeysTaken?.({taken:?})"));
                },
                "key" => { let _ = webview.evaluate_script(&format!("window.onKey?.({})", msg["i"])); }
                "voice" => {
                    let on = msg["on"].as_bool().unwrap_or(false);
                    if on != listening.is_some() {
                        listening = on.then(|| voice::Voice::listen(&update_proxy));
                    }
                }
                "voice-heard" => if listening.is_some() {
                    let _ = webview.evaluate_script(&format!("window.onVoice?.({})", msg["on"]));
                },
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
                    if update::restart(&exe) {
                        *flow = ControlFlow::Exit;
                    } else {
                        let _ = webview.evaluate_script("window.onUpdate?.({state:'error',text:'The update is installed. Close Rustream and open it again to use it.'})");
                    }
                }
                #[cfg(feature = "selftest")]
                "test" => selftest::handle(&msg, &webview, drops.as_ref().map(|d| d.view())),
                "data" => shell_open(&dir),
                // The sign-in never goes through settings.json or a URL that an embedded frame could load.
                "auth-load" => {
                    let auth = json!(platform::load_secret(&auth_file)).to_string();
                    let _ = webview.evaluate_script(&format!("window.onAuth?.({auth})"));
                }
                "auth-save" => {
                    if let Some(text) = msg["data"].as_str() {
                        platform::save_secret(&auth_file, text);
                    }
                }
                "auth-clear" => {
                    platform::clear_secret(&auth_file);
                    let _ = webview.clear_all_browsing_data();
                }
                "save" if msg["state"].is_object() => write_json(&state_file, &msg["state"]),
                _ => {}
            },
            _ => {}
        }
    });
}
