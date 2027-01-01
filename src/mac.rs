//! Everything the Mac does differently from Windows.

use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    process::Command,
    ptr::NonNull,
    sync::Arc,
    thread,
    time::Duration,
};

use muda::{Menu, PredefinedMenuItem, Submenu};
use objc2::{msg_send, runtime::NSObjectProtocol, sel};
use security_framework::passwords::{delete_generic_password, get_generic_password, set_generic_password};
use tao::{dpi::{LogicalPosition, PhysicalSize}, platform::macos::WindowBuilderExtMacOS, window::{Window, WindowBuilder}};
use wry::{
    raw_window_handle::{AppKitWindowHandle, HandleError, HasWindowHandle, RawWindowHandle, WindowHandle},
    BackgroundThrottlingPolicy, WebView, WebViewBuilder, WebViewBuilderExtDarwin, WebViewExtMacOS,
};

use crate::{File, CSP};

const KEYCHAIN: (&str, &str) = ("Rustream", "Twitch sign-in");

pub fn shell_open(target: impl AsRef<std::ffi::OsStr>) {
    let _ = Command::new("/usr/bin/open").arg(target).spawn();
}

pub fn fail(message: &str) -> ! {
    let _ = Command::new("/usr/bin/osascript")
        .args(["-e", "on run a", "-e", "display alert \"Rustream\" message (item 1 of a) as critical", "-e", "end run", message])
        .status();
    std::process::exit(1)
}

pub fn data_dir() -> PathBuf {
    let dir = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Library/Application Support/Rustream"));
    dir.filter(|d| fs::create_dir_all(d).is_ok()).unwrap_or_else(|| fail("Rustream couldn't create its data folder."))
}

pub fn prepare(_: &Path) {}

pub fn save_secret(_: &Path, text: &str) {
    let _ = set_generic_password(KEYCHAIN.0, KEYCHAIN.1, text.as_bytes());
}

pub fn load_secret(_: &Path) -> Option<String> {
    String::from_utf8(get_generic_password(KEYCHAIN.0, KEYCHAIN.1).ok()?).ok()
}

pub fn clear_secret(_: &Path) {
    let _ = delete_generic_password(KEYCHAIN.0, KEYCHAIN.1);
}

/// Without a menu bar, Command-C, Command-V and Command-Q do nothing on a Mac.
pub fn menu() -> Menu {
    use PredefinedMenuItem as Item;
    let menu = Menu::new();
    let app = Submenu::with_items("Rustream", true, &[&Item::hide(None), &Item::hide_others(None), &Item::show_all(None), &Item::separator(), &Item::quit(None)]);
    let edit = Submenu::with_items("Edit", true, &[&Item::undo(None), &Item::redo(None), &Item::separator(), &Item::cut(None), &Item::copy(None), &Item::paste(None), &Item::select_all(None)]);
    let window = Submenu::with_items("Window", true, &[&Item::minimize(None), &Item::close_window(None)]);
    for part in [app, edit, window].into_iter().flatten() {
        let _ = menu.append(&part);
    }
    menu.init_for_nsapp();
    menu
}

/// The page fills the whole window. Its inner size can't be used: that is of the original view, which the page replaced.
pub fn size(window: &Window) -> PhysicalSize<u32> {
    window.outer_size()
}

/// The Mac's own buttons and rounded corners, with Rustream's page reaching up behind them.
pub fn style(window: WindowBuilder) -> WindowBuilder {
    window.with_titlebar_transparent(true).with_title_hidden(true).with_fullsize_content_view(true)
}

/// Shows Rustream's page, and returns the address commands may come from.
///
/// Twitch only lets its player into pages on http(s)://localhost, so the page comes from a tiny server.
/// Only this Mac can reach it, and the random folder keeps websites and other apps from reading it.
pub fn page(builder: WebViewBuilder, file: impl Fn(&str) -> Option<File> + Send + Sync + 'static) -> (WebViewBuilder, String) {
    let start = || -> std::io::Result<(TcpListener, u16, String)> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let port = listener.local_addr()?.port();
        let mut random = [0u8; 16];
        fs::File::open("/dev/urandom")?.read_exact(&mut random)?;
        Ok((listener, port, random.iter().map(|b| format!("{b:02x}")).collect()))
    };
    let (listener, port, folder) = start().unwrap_or_else(|e| fail(&format!("Rustream couldn't start its page.\n\n{e}")));
    let host = format!("localhost:{port}");
    let home = format!("http://{host}/{folder}/");
    let (file, root) = (Arc::new(file), format!("/{folder}"));
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (file, root, host) = (file.clone(), root.clone(), host.clone());
            thread::spawn(move || answer(stream, &root, &host, &*file));
        }
    });
    let own = home.clone();
    let builder = builder
        .with_traffic_light_inset(LogicalPosition::new(16.0, 18.0))
        // Keeps checking who is live while the window is closed.
        .with_background_throttling(BackgroundThrottlingPolicy::Disabled)
        // The Mac also asks about every frame inside the page, so Twitch's have to pass. Commands
        // are only accepted from our own address, whatever is on screen.
        .with_navigation_handler(move |url| url.starts_with(&own) || url.starts_with("https://") || url.starts_with("about:") || url.starts_with("blob:"))
        .with_url(&home);
    (builder, home)
}

fn answer(mut stream: TcpStream, root: &str, host: &str, file: &dyn Fn(&str) -> Option<File>) -> Option<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut lines = BufReader::new(stream.try_clone().ok()?.take(32 << 10)).lines();
    let first = lines.next()?.ok()?;
    let mut asked = String::new();
    for line in lines {
        let line = line.ok()?;
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("host") {
                asked = value.trim().into();
            }
        }
    }
    let path = first.strip_prefix("GET ")?.split([' ', '?']).next()?;
    let found = path.strip_prefix(root).filter(|_| asked == host).and_then(file);
    let (status, mime, body) = match &found {
        Some((mime, body)) => ("200 OK", *mime, &body[..]),
        None => ("404 Not Found", "text/plain", &b""[..]),
    };
    write!(stream, "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nContent-Security-Policy: {CSP}\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: same-origin\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n", body.len()).ok()?;
    stream.write_all(body).ok()
}

/// Twitch's player and chat are embedded frames. Safari's engine hides their cookies by default, so
/// they would never know you are signed in. This changes only Rustream's own web view.
pub fn let_twitch_frames_sign_in(webview: &WebView) -> Option<()> {
    unsafe {
        let store = webview.webview().configuration().websiteDataStore();
        let switch = sel!(_setResourceLoadStatisticsEnabled:);
        store.respondsToSelector(switch).then(|| { let _: () = msg_send![&store, _setResourceLoadStatisticsEnabled: false]; })
    }
}

/// The Mac manages this by itself.
pub fn save_memory(_: &WebView, _low: bool) {}

/// Web views on a Mac share their sign-ins already.
pub fn share<'a>(builder: WebViewBuilder<'a>, _main: &WebView) -> WebViewBuilder<'a> {
    builder
}

/// The main page has replaced the window's original view, so other views go next to it.
pub struct Parent(NonNull<std::ffi::c_void>);
impl HasWindowHandle for Parent {
    fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
        Ok(unsafe { WindowHandle::borrow_raw(RawWindowHandle::AppKit(AppKitWindowHandle::new(self.0))) })
    }
}
pub fn parent(main: &WebView, window: &Window) -> Parent {
    use tao::platform::macos::WindowExtMacOS;
    let view = unsafe { main.webview().superview() }.map(|v| objc2::rc::Retained::as_ptr(&v) as *mut std::ffi::c_void);
    Parent(NonNull::new(view.unwrap_or_else(|| window.ns_view())).expect("the window has a view"))
}
