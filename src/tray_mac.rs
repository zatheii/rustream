//! Notifications, shortcuts and opening at login. The Mac keeps a closed app in the Dock and opens it only once by itself.

use std::{cell::RefCell, ffi::c_void, fs, path::{Path, PathBuf}};

use block2::{DynBlock, RcBlock};
use objc2::{define_class, msg_send, rc::Retained, runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject}, AllocAnyThread, DefinedClass};
use objc2_foundation::{NSActivityOptions, NSError, NSProcessInfo, NSString};
use objc2_user_notifications::*;
use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;

pub struct State {
    proxy: EventLoopProxy<Value>,
}

define_class!(
    // SAFETY: NSObject has no rules for subclasses, and Delegate doesn't implement Drop.
    #[unsafe(super(NSObject))]
    #[name = "RustreamNotifications"]
    #[ivars = State]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl UNUserNotificationCenterDelegate for Delegate {
        /// Without this, nothing appears while Rustream is the app in front.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
            done.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn clicked(&self, _: &UNUserNotificationCenter, response: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
            let go = response.notification().request().identifier().to_string();
            let _ = self.ivars().proxy.send_event(json!({ "cmd": "notified", "go": go }));
            done.call(());
        }
    }
);

/// Carbon's shortcuts are old, but the only ones that work everywhere without asking to watch the keyboard.
#[repr(C)]
#[derive(Clone, Copy)]
struct KeyId {
    app: u32,
    id: u32,
}
#[link(name = "Carbon", kind = "framework")]
extern "C" {
    fn GetApplicationEventTarget() -> *mut c_void;
    fn InstallEventHandler(target: *mut c_void, handler: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> i32, count: usize, kinds: *const [u32; 2], data: *mut c_void, out: *mut *mut c_void) -> i32;
    fn RegisterEventHotKey(key: u32, mods: u32, id: KeyId, target: *mut c_void, options: u32, out: *mut *mut c_void) -> i32;
    fn UnregisterEventHotKey(key: *mut c_void) -> i32;
    fn GetEventParameter(event: *mut c_void, name: u32, kind: u32, got: *mut u32, size: usize, len: *mut usize, data: *mut c_void) -> i32;
}

extern "C" fn on_shortcut(_: *mut c_void, event: *mut c_void, proxy: *mut c_void) -> i32 {
    const DIRECT: u32 = u32::from_be_bytes(*b"----");
    const KEY_ID: u32 = u32::from_be_bytes(*b"hkid");
    let mut key = KeyId { app: 0, id: 0 };
    unsafe {
        if GetEventParameter(event, DIRECT, KEY_ID, std::ptr::null_mut(), size_of::<KeyId>(), std::ptr::null_mut(), (&raw mut key).cast()) == 0 {
            let _ = (*proxy.cast::<EventLoopProxy<Value>>()).send_event(json!({ "cmd": "key", "i": key.id }));
        }
    }
    0
}

pub fn already_open(_: &Path, _: bool) -> bool {
    false
}

pub struct Tray {
    center: Retained<UNUserNotificationCenter>,
    /// The system only keeps a weak reference.
    _delegate: Retained<Delegate>,
    keys: RefCell<Vec<*mut c_void>>,
}

impl Tray {
    pub fn new(_: &Path, proxy: &EventLoopProxy<Value>) -> Self {
        let delegate = Delegate::alloc().set_ivars(State { proxy: proxy.clone() });
        let delegate: Retained<Delegate> = unsafe { msg_send![super(delegate), init] };
        let center = UNUserNotificationCenter::currentNotificationCenter();
        center.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        // Otherwise macOS slows a hidden app down so far that it checks for streams late.
        let awake = NSProcessInfo::processInfo().beginActivityWithOptions_reason(NSActivityOptions::UserInitiatedAllowingIdleSystemSleep, &NSString::from_str("Checking who is live"));
        std::mem::forget(awake);
        // Lives as long as the app.
        let data = Box::into_raw(Box::new(proxy.clone())).cast();
        let pressed = [u32::from_be_bytes(*b"keyb"), 5];
        unsafe { InstallEventHandler(GetApplicationEventTarget(), on_shortcut, 1, &pressed, data, std::ptr::null_mut()) };
        Self { center, _delegate: delegate, keys: RefCell::default() }
    }

    /// Shortcuts that also work while another app is in front. Gives back the ones another app already has.
    pub fn shortcuts(&self, keys: &[Value]) -> Vec<usize> {
        for key in self.keys.take() {
            unsafe { UnregisterEventHotKey(key) };
        }
        keys.iter().enumerate().filter(|(i, key)| {
            let Some(code) = key["key"].as_u64() else { return false };
            let with = key["mods"].as_str().unwrap_or("");
            let mods = [('m', 0x100), ('s', 0x200), ('a', 0x800), ('c', 0x1000)].iter().filter(|(c, _)| with.contains(*c)).map(|(_, bit)| bit).sum();
            let mut made = std::ptr::null_mut();
            let failed = unsafe { RegisterEventHotKey(code as u32, mods, KeyId { app: u32::from_be_bytes(*b"Rstr"), id: *i as u32 }, GetApplicationEventTarget(), 0, &mut made) } != 0;
            if !failed {
                self.keys.borrow_mut().push(made);
            }
            failed
        }).map(|(i, _)| i).collect()
    }

    pub fn notify(&mut self, title: &str, text: &str, go: &Value, _png: Option<&[u8]>) {
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(text));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(go.as_str().filter(|g| !g.is_empty()).unwrap_or("home")), &content, None);
        thread_local!(static ASKED: RefCell<bool> = const { RefCell::new(false) });
        let center = self.center.clone();
        let send = move || {
            center.addNotificationRequest_withCompletionHandler(&request, Some(&RcBlock::new(|error: *mut NSError| report("notification", error))));
        };
        if ASKED.replace(true) {
            return send();
        }
        // macOS asks the first time whether Rustream may do this, and remembers the answer.
        self.center.requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &RcBlock::new(move |ok: Bool, error: *mut NSError| {
                report("permission", error);
                if ok.as_bool() {
                    send();
                }
            }),
        );
    }
}

fn report(_what: &str, _error: *mut NSError) {
    #[cfg(feature = "selftest")]
    crate::selftest::log(&format!("{_what}: {}", unsafe { _error.as_ref() }.map_or("ok".into(), |e| e.localizedDescription().to_string())));
}

const ID: &str = "io.github.zatheii.rustream";

fn agent() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("HOME")?).join(format!("Library/LaunchAgents/{ID}.plist")))
}

pub fn starts_with_computer(_: &Path) -> bool {
    agent().is_some_and(|file| file.exists())
}

pub fn start_with_computer(_: &Path, on: bool) {
    let Some(file) = agent() else { return };
    if !on {
        let _ = fs::remove_file(file);
        return;
    }
    let _ = file.parent().map(fs::create_dir_all);
    // By name rather than by place, so it still works after the app is moved or updated.
    let words = ["/usr/bin/open", "-g", "-b", ID, "--args", "--background"].map(|w| format!("<string>{w}</string>")).concat();
    let _ = fs::write(file, format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict><key>Label</key><string>{ID}</string><key>ProgramArguments</key><array>{words}</array><key>RunAtLoad</key><true/></dict></plist>\n"));
}
