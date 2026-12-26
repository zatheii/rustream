//! The icon by the clock, notifications, shortcuts, starting with Windows, and opening only once.

use std::{cell::RefCell, path::{Path, PathBuf}, ptr::null};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;

use crate::platform::wide;

type Handle = isize;

/// WNDCLASSW
#[repr(C)]
struct Class {
    style: u32,
    on_message: unsafe extern "system" fn(Handle, u32, usize, isize) -> isize,
    extra: [i32; 2],
    module: Handle,
    icon: Handle,
    cursor: Handle,
    background: Handle,
    menu: *const u16,
    name: *const u16,
}

/// NOTIFYICONDATAW
#[repr(C)]
#[derive(Clone, Copy)]
struct Data {
    size: u32,
    window: Handle,
    id: u32,
    flags: u32,
    message: u32,
    icon: Handle,
    tip: [u16; 128],
    state: [u32; 2],
    text: [u16; 256],
    version: u32,
    title: [u16; 64],
    kind: u32,
    guid: [u32; 4],
    picture: Handle,
}
const _: () = assert!(size_of::<Data>() == 976);

#[link(name = "shell32")]
extern "system" {
    fn Shell_NotifyIconW(action: u32, data: *const Data) -> i32;
}
#[link(name = "user32")]
extern "system" {
    fn RegisterClassW(class: *const Class) -> u16;
    fn RegisterWindowMessageW(name: *const u16) -> u32;
    fn CreateWindowExW(ex: u32, class: *const u16, name: *const u16, style: u32, x: i32, y: i32, w: i32, h: i32, parent: Handle, menu: Handle, module: Handle, param: isize) -> Handle;
    fn DefWindowProcW(window: Handle, message: u32, w: usize, l: isize) -> isize;
    fn FindWindowW(class: *const u16, name: *const u16) -> Handle;
    fn GetWindowThreadProcessId(window: Handle, pid: *mut u32) -> u32;
    fn AllowSetForegroundWindow(pid: u32) -> i32;
    fn SetForegroundWindow(window: Handle) -> i32;
    fn SendMessageTimeoutW(window: Handle, message: u32, w: usize, l: isize, flags: u32, ms: u32, result: *mut usize) -> isize;
    fn LoadImageW(module: Handle, name: usize, kind: u32, w: i32, h: i32, flags: u32) -> Handle;
    fn CreateIconFromResourceEx(bits: *const u8, len: u32, icon: i32, version: u32, w: i32, h: i32, flags: u32) -> Handle;
    fn DestroyIcon(icon: Handle) -> i32;
    fn GetSystemMetrics(index: i32) -> i32;
    fn CreatePopupMenu() -> Handle;
    fn AppendMenuW(menu: Handle, flags: u32, id: usize, text: *const u16) -> i32;
    fn SetMenuDefaultItem(menu: Handle, item: u32, by_position: u32) -> i32;
    fn TrackPopupMenu(menu: Handle, flags: u32, x: i32, y: i32, reserved: i32, window: Handle, rect: isize) -> i32;
    fn DestroyMenu(menu: Handle) -> i32;
    fn RegisterHotKey(window: Handle, id: i32, mods: u32, key: u32) -> i32;
    fn UnregisterHotKey(window: Handle, id: i32) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn GetModuleHandleW(name: *const u16) -> Handle;
}
#[link(name = "advapi32")]
extern "system" {
    fn RegGetValueW(key: isize, path: *const u16, name: *const u16, flags: u32, kind: *mut u32, data: *mut u16, len: *mut u32) -> i32;
    fn RegSetKeyValueW(key: isize, path: *const u16, name: *const u16, kind: u32, data: *const u16, len: u32) -> i32;
    fn RegDeleteKeyValueW(key: isize, path: *const u16, name: *const u16) -> i32;
}

const CLASS: &str = "RustreamTray";
const FROM_ICON: u32 = 0x8001;
const OPEN_AGAIN: u32 = 0x8002;
const ADD: u32 = 0;
const MODIFY: u32 = 1;
const DELETE: u32 = 2;
const SET_VERSION: u32 = 4;

struct State {
    proxy: EventLoopProxy<Value>,
    data: Data,
    /// Explorer sends this after it restarts, when every icon has to be added again.
    taskbar_created: u32,
    /// What the notification on screen is about.
    go: Value,
}
thread_local!(static STATE: RefCell<Option<State>> = const { RefCell::new(None) });

fn add(data: &Data) {
    unsafe {
        Shell_NotifyIconW(ADD, data);
        Shell_NotifyIconW(SET_VERSION, data);
    }
}

fn menu(window: Handle, x: i32, y: i32) -> Option<&'static str> {
    const RETURN_CHOICE: u32 = 0x100;
    const RIGHT_BUTTON: u32 = 2;
    unsafe {
        let menu = CreatePopupMenu();
        AppendMenuW(menu, 0, 1, wide("Open Rustream").as_ptr());
        AppendMenuW(menu, 0, 2, wide("Quit").as_ptr());
        SetMenuDefaultItem(menu, 1, 0);
        // Otherwise the menu stays open when you click somewhere else.
        SetForegroundWindow(window);
        let choice = TrackPopupMenu(menu, RETURN_CHOICE | RIGHT_BUTTON, x, y, 0, window, 0);
        DestroyMenu(menu);
        match choice { 1 => Some("show"), 2 => Some("quit"), _ => None }
    }
}

unsafe extern "system" fn on_message(window: Handle, message: u32, w: usize, l: isize) -> isize {
    const CONTEXT_MENU: u32 = 0x7b;
    const SELECT: u32 = 0x400;
    const KEY_SELECT: u32 = 0x401;
    const NOTIFICATION_CLICKED: u32 = 0x405;
    let say = |event: Value| STATE.with_borrow(|s| if let Some(s) = s { let _ = s.proxy.send_event(event); });
    const SHORTCUT: u32 = 0x312;
    match message {
        SHORTCUT => say(json!({ "cmd": "key", "i": w })),
        OPEN_AGAIN => {
            if w == 1 {
                say(json!({ "cmd": "show" }));
            }
            return 1;
        }
        FROM_ICON => match l as u32 & 0xffff {
            SELECT | KEY_SELECT => say(json!({ "cmd": "show" })),
            NOTIFICATION_CLICKED => {
                let go = STATE.with_borrow(|s| s.as_ref().map(|s| s.go.clone()));
                say(json!({ "cmd": "notified", "go": go }));
            }
            CONTEXT_MENU => if let Some(cmd) = menu(window, w as i16 as i32, (w >> 16) as i16 as i32) {
                say(json!({ "cmd": cmd }));
            },
            _ => {}
        },
        _ => {
            if let Some(data) = STATE.with_borrow(|s| s.as_ref().filter(|s| s.taskbar_created == message).map(|s| s.data)) {
                add(&data);
            }
            return DefWindowProcW(window, message, w, l);
        }
    }
    0
}

/// If Rustream is already running from this folder, brings it up instead.
pub fn already_open(dir: &Path, show: bool) -> bool {
    const ABORT_IF_HUNG: u32 = 2;
    unsafe {
        let window = FindWindowW(wide(CLASS).as_ptr(), wide(dir).as_ptr());
        if window == 0 {
            return false;
        }
        let (mut pid, mut answer) = (0, 0);
        GetWindowThreadProcessId(window, &mut pid);
        AllowSetForegroundWindow(pid);
        SendMessageTimeoutW(window, OPEN_AGAIN, show as usize, 0, ABORT_IF_HUNG, 3000, &mut answer) != 0 && answer == 1
    }
}

fn copy(text: &str, to: &mut [u16]) {
    to.fill(0);
    let mut len = 0;
    for c in text.chars() {
        // Leaves room for the closing zero, and never cuts an emoji in half.
        if len + c.len_utf16() >= to.len() {
            break;
        }
        len += c.encode_utf16(&mut to[len..]).len();
    }
}

pub struct Tray {
    picture: Handle,
}

impl Tray {
    pub fn new(dir: &Path, proxy: &EventLoopProxy<Value>) -> Self {
        const MESSAGE: u32 = 1;
        const ICON: u32 = 2;
        const TIP: u32 = 4;
        const SHOW_TIP: u32 = 0x80;
        unsafe {
            let (module, name) = (GetModuleHandleW(null()), wide(CLASS));
            RegisterClassW(&Class { style: 0, on_message, extra: [0; 2], module, icon: 0, cursor: 0, background: 0, menu: null(), name: name.as_ptr() });
            // Never shown. It has to be an ordinary window, or Explorer's restart message doesn't reach it.
            let window = CreateWindowExW(0, name.as_ptr(), wide(dir).as_ptr(), 0, 0, 0, 0, 0, 0, 0, module, 0);
            let mut data: Data = std::mem::zeroed();
            data.size = size_of::<Data>() as u32;
            data.window = window;
            data.id = 1;
            data.flags = MESSAGE | ICON | TIP | SHOW_TIP;
            data.message = FROM_ICON;
            data.icon = LoadImageW(module, 1, 1, GetSystemMetrics(49), GetSystemMetrics(50), 0);
            data.version = 4;
            copy("Rustream", &mut data.tip);
            add(&data);
            let taskbar_created = RegisterWindowMessageW(wide("TaskbarCreated").as_ptr());
            STATE.set(Some(State { proxy: proxy.clone(), data, taskbar_created, go: Value::Null }));
        }
        Self { picture: 0 }
    }

    /// Shortcuts that also work while another app is in front. Gives back the ones another app already has.
    pub fn shortcuts(&self, keys: &[Value]) -> Vec<usize> {
        let Some(window) = STATE.with_borrow(|s| s.as_ref().map(|s| s.data.window)) else { return vec![] };
        for id in 0..16 {
            unsafe { UnregisterHotKey(window, id) };
        }
        keys.iter().take(16).enumerate().filter(|(i, key)| {
            let Some(code) = key["key"].as_u64().filter(|k| (1..255).contains(k)) else { return false };
            let with = key["mods"].as_str().unwrap_or("");
            let mods = [('a', 1), ('c', 2), ('s', 4), ('m', 8)].iter().filter(|(c, _)| with.contains(*c)).map(|(_, bit)| bit).sum();
            unsafe { RegisterHotKey(window, *i as i32, mods, code as u32) == 0 }
        }).map(|(i, _)| i).collect()
    }

    /// Windows shows this as a normal notification, and holds it back during games and Do Not Disturb.
    pub fn notify(&mut self, title: &str, text: &str, go: &Value, png: Option<&[u8]>) {
        const INFO: u32 = 0x10;
        const OWN_PICTURE: u32 = 4;
        const LARGE: u32 = 0x20;
        const RESPECT_QUIET_TIME: u32 = 0x80;
        let Some(mut data) = STATE.with_borrow_mut(|s| s.as_mut().map(|s| { s.go = go.clone(); s.data })) else { return };
        copy(title, &mut data.title);
        copy(text, &mut data.text);
        unsafe {
            let (w, h) = (GetSystemMetrics(11), GetSystemMetrics(12));
            let before = self.picture;
            self.picture = png.map_or(0, |png| CreateIconFromResourceEx(png.as_ptr(), png.len() as u32, 1, 0x30000, w, h, 0));
            if self.picture == 0 {
                self.picture = LoadImageW(GetModuleHandleW(null()), 1, 1, w, h, 0);
            }
            data.flags |= INFO;
            data.kind = OWN_PICTURE | LARGE | RESPECT_QUIET_TIME;
            data.picture = self.picture;
            Shell_NotifyIconW(MODIFY, &data);
            if before != 0 {
                DestroyIcon(before);
            }
        }
    }
}

impl Drop for Tray {
    fn drop(&mut self) {
        if let Some(state) = STATE.take() {
            unsafe { Shell_NotifyIconW(DELETE, &state.data) };
        }
    }
}

const CURRENT_USER: isize = 0x8000_0001_u32 as i32 as isize;
const RUN: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

fn started_exe() -> Option<PathBuf> {
    const TEXT: u32 = 2;
    let (mut text, mut len) = ([0u16; 1024], 2048);
    let ok = unsafe { RegGetValueW(CURRENT_USER, wide(RUN).as_ptr(), wide("Rustream").as_ptr(), TEXT, std::ptr::null_mut(), text.as_mut_ptr(), &mut len) } == 0;
    ok.then(|| String::from_utf16_lossy(&text).split('"').nth(1).unwrap_or("").into())
}

pub fn starts_with_computer(exe: &Path) -> bool {
    let Some(started) = started_exe() else { return false };
    // The app was moved, so point Windows to where it is now.
    if !started.exists() {
        start_with_computer(exe, true);
    }
    true
}

pub fn start_with_computer(exe: &Path, on: bool) {
    let (path, name) = (wide(RUN), wide("Rustream"));
    unsafe {
        if on {
            let command = wide(format!("\"{}\" --background", exe.display()));
            RegSetKeyValueW(CURRENT_USER, path.as_ptr(), name.as_ptr(), 1, command.as_ptr(), command.len() as u32 * 2);
        } else {
            RegDeleteKeyValueW(CURRENT_USER, path.as_ptr(), name.as_ptr());
        }
    }
}
