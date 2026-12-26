//! Notifications and opening at login. The Mac keeps a closed app in the Dock and opens it only once by itself.

use std::{cell::RefCell, fs, path::{Path, PathBuf}};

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

pub fn already_open(_: &Path, _: bool) -> bool {
    false
}

pub struct Tray {
    center: Retained<UNUserNotificationCenter>,
    /// The system only keeps a weak reference.
    _delegate: Retained<Delegate>,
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
        Self { center, _delegate: delegate }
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
