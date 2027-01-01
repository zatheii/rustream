//! Everything Windows does differently from the Mac.

use std::{borrow::Cow, fs, os::windows::ffi::OsStrExt, path::{Path, PathBuf}};

use tao::{dpi::PhysicalSize, platform::windows::{IconExtWindows, WindowBuilderExtWindows}, window::{Icon, Window, WindowBuilder}};
use wry::{
    http::{header, Response},
    MemoryUsageLevel, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows,
};

use crate::{File, CSP};

/// Microsoft's WebView2 loader. Releases have it built in. The local toolchain can't do that,
/// so local builds unpack it at startup to stay one file.
#[cfg(target_env = "gnu")]
const LOADER: &[u8] = include_bytes!("../assets/WebView2Loader.dll");

/// Where Rustream's own page lives. Only this page may send commands.
const HOME: &str = "https://app.localhost/";

#[cfg(target_env = "gnu")]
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

pub fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain(Some(0)).collect()
}

pub fn shell_open(target: impl AsRef<std::ffi::OsStr>) {
    let (op, file) = (wide("open"), wide(target));
    unsafe { ShellExecuteW(0, op.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
}

pub fn fail(message: &str) -> ! {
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
pub fn data_dir() -> PathBuf {
    let beside = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("Rustream-data")));
    let local = std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("Rustream"));
    beside.into_iter().chain(local).find(|d| writable(d))
        .unwrap_or_else(|| fail("Rustream couldn't create its data folder. Move the app to a folder you can write to and open it again."))
}

#[cfg(not(target_env = "gnu"))]
pub fn prepare(dir: &Path) {
    // Left behind by versions up to 0.5.5
    let _ = fs::remove_file(dir.join("WebView2Loader.dll"));
}

#[cfg(target_env = "gnu")]
pub fn prepare(dir: &Path) {
    let path = dir.join("WebView2Loader.dll");
    if fs::read(&path).map_or(true, |b| b != LOADER) {
        let _ = fs::write(&path, LOADER);
    }
    if unsafe { LoadLibraryW(wide(&path).as_ptr()) } == 0 {
        fail("Rustream couldn't load WebView2Loader.dll from its data folder.");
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

pub fn save_secret(path: &Path, text: &str) {
    let tmp = path.with_extension("tmp");
    if let Some(bytes) = dpapi(text.as_bytes(), true) {
        if fs::write(&tmp, bytes).is_ok() {
            let _ = fs::rename(tmp, path);
        }
    }
}

pub fn load_secret(path: &Path) -> Option<String> {
    String::from_utf8(dpapi(&fs::read(path).ok()?, false)?).ok()
}

pub fn clear_secret(path: &Path) {
    let _ = fs::remove_file(path);
}

pub fn size(window: &Window) -> PhysicalSize<u32> {
    window.inner_size()
}

pub fn style(window: WindowBuilder) -> WindowBuilder {
    let icon = |size: u32| Icon::from_resource(1, Some((size, size).into())).ok();   // title bar size, and taskbar and Alt+Tab
    window.with_decorations(false).with_undecorated_shadow(true).with_window_icon(icon(32)).with_taskbar_icon(icon(256))
}

/// Shows Rustream's page, and returns the address commands may come from.
pub fn page(builder: WebViewBuilder, file: impl Fn(&str) -> Option<File> + Send + Sync + 'static) -> (WebViewBuilder, String) {
    let builder = builder
        .with_https_scheme(true)
        .with_browser_accelerator_keys(false)
        .with_custom_protocol("app".into(), move |_, req| match file(req.uri().path()) {
            Some((mime, body)) => Response::builder()
                .header(header::CONTENT_TYPE, mime)
                .header(header::CONTENT_SECURITY_POLICY, CSP)
                .header(header::CACHE_CONTROL, "no-store")
                .body(body)
                .unwrap(),
            None => Response::builder().status(404).body(Cow::Borrowed(&b""[..])).unwrap(),
        })
        // Only our own page may navigate this window.
        .with_navigation_handler(|url| url.starts_with(HOME) || url.starts_with("app://localhost"))
        .with_url("app://localhost/");
    (builder, HOME.into())
}

/// Twitch's player and chat are embedded frames. WebView2 hides their cookies by default, so they
/// would never know you are signed in. This changes only Rustream's own browser profile.
pub fn let_twitch_frames_sign_in(webview: &WebView) -> windows_core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use windows_core::Interface;
    unsafe {
        webview.webview().cast::<ICoreWebView2_13>()?.Profile()?.cast::<ICoreWebView2Profile3>()?
            .SetPreferredTrackingPreventionLevel(COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE)
    }
}

/// Lets WebView2 hand back memory it is only keeping for speed. Pages keep running.
pub fn save_memory(webview: &WebView, low: bool) {
    let _ = webview.set_memory_usage_level(if low { MemoryUsageLevel::Low } else { MemoryUsageLevel::Normal });
}

/// The Drops view uses the same browser, and so the same Twitch sign-in, as the main page.
pub fn share<'a>(builder: WebViewBuilder<'a>, main: &WebView) -> WebViewBuilder<'a> {
    builder.with_environment(main.environment())
}

pub fn parent<'a>(_main: &WebView, window: &'a Window) -> &'a Window {
    window
}
