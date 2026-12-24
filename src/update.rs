//! Updates from GitHub Releases, using Windows' own HTTP and crypto. An update is only installed
//! if it was signed by release.ps1 with the private key that belongs to assets/update-key.pub.

use std::{fs, path::{Path, PathBuf}, process::Command, ptr::null, sync::atomic::{AtomicBool, Ordering}, thread, time::Duration};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;

use crate::wide;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
/// `repository` in Cargo.toml. Updates are off while it is missing.
const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");
const PUBLIC_KEY: &[u8] = include_bytes!("../assets/update-key.pub");
/// Only set when building the updater's own test, which runs against a local server.
const TEST_SERVER: Option<&str> = option_env!("RUSTREAM_UPDATE_TEST");
const MAX_SIZE: usize = 64 << 20;

const OFFLINE: &str = "Couldn't reach GitHub. Check your connection and try again.";
const BAD: &str = "This update didn't pass the security check, so it wasn't installed.";
const LOCKED: &str = "Rustream can't replace its own file here. Close other Rustream windows, or move the app to a folder like Documents, and try again.";

static BUSY: AtomicBool = AtomicBool::new(false);

#[link(name = "winhttp")]
extern "system" {
    fn WinHttpOpen(agent: *const u16, access: u32, proxy: *const u16, bypass: *const u16, flags: u32) -> isize;
    fn WinHttpSetTimeouts(handle: isize, resolve: i32, connect: i32, send: i32, receive: i32) -> i32;
    fn WinHttpConnect(session: isize, host: *const u16, port: u16, reserved: u32) -> isize;
    fn WinHttpOpenRequest(connection: isize, verb: *const u16, path: *const u16, version: *const u16, referrer: *const u16, accept: *const *const u16, flags: u32) -> isize;
    fn WinHttpSendRequest(request: isize, headers: *const u16, len: u32, body: *const u8, body_len: u32, total: u32, context: usize) -> i32;
    fn WinHttpReceiveResponse(request: isize, reserved: *const u8) -> i32;
    fn WinHttpQueryHeaders(request: isize, info: u32, name: *const u16, out: *mut u32, len: *mut u32, index: *mut u32) -> i32;
    fn WinHttpReadData(request: isize, out: *mut u8, len: u32, read: *mut u32) -> i32;
    fn WinHttpCloseHandle(handle: isize) -> i32;
}
#[link(name = "bcrypt")]
extern "system" {
    fn BCryptOpenAlgorithmProvider(out: *mut isize, id: *const u16, provider: *const u16, flags: u32) -> i32;
    fn BCryptCloseAlgorithmProvider(alg: isize, flags: u32) -> i32;
    fn BCryptImportKeyPair(alg: isize, import: isize, kind: *const u16, key: *mut isize, blob: *const u8, len: u32, flags: u32) -> i32;
    fn BCryptDestroyKey(key: isize) -> i32;
    fn BCryptVerifySignature(key: isize, padding: *const u8, hash: *const u8, hash_len: u32, sig: *const u8, sig_len: u32, flags: u32) -> i32;
    fn BCryptHash(alg: isize, secret: *const u8, secret_len: u32, data: *const u8, len: u32, out: *mut u8, out_len: u32) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn WaitForSingleObject(handle: isize, ms: u32) -> u32;
    fn CloseHandle(handle: isize) -> i32;
}

struct Http(isize);
impl Drop for Http {
    fn drop(&mut self) {
        unsafe { WinHttpCloseHandle(self.0) };
    }
}
fn http(handle: isize) -> Option<Http> {
    (handle != 0).then_some(Http(handle))
}

/// Downloads a URL. Redirects are followed, but never from https to http.
fn get(url: &str) -> Option<(u32, Vec<u8>)> {
    const SYSTEM_PROXY: u32 = 4;
    const SECURE: u32 = 0x0080_0000;
    const STATUS_AS_NUMBER: u32 = 19 | 0x2000_0000;
    const LENGTH_AS_NUMBER: u32 = 5 | 0x2000_0000;
    let (secure, rest) = match url.strip_prefix("https://") {
        Some(rest) => (true, rest),
        None if TEST_SERVER.is_some() => (false, url.strip_prefix("http://")?),
        None => return None,
    };
    let (host, path) = rest.split_at(rest.find('/')?);
    let (host, port) = match host.split_once(':') {
        Some((host, port)) => (host, port.parse().ok()?),
        None => (host, 443),
    };
    let (agent, host, verb, path) = (wide(format!("Rustream/{VERSION}")), wide(host), wide("GET"), wide(path));
    unsafe {
        let session = http(WinHttpOpen(agent.as_ptr(), SYSTEM_PROXY, null(), null(), 0))?;
        WinHttpSetTimeouts(session.0, 10_000, 10_000, 15_000, 30_000);
        let connection = http(WinHttpConnect(session.0, host.as_ptr(), port, 0))?;
        let request = http(WinHttpOpenRequest(connection.0, verb.as_ptr(), path.as_ptr(), null(), null(), null(), if secure { SECURE } else { 0 }))?;
        if WinHttpSendRequest(request.0, null(), 0, null(), 0, 0, 0) == 0 || WinHttpReceiveResponse(request.0, null()) == 0 {
            return None;
        }
        let (mut status, mut len) = (0u32, 4u32);
        if WinHttpQueryHeaders(request.0, STATUS_AS_NUMBER, null(), &mut status, &mut len, std::ptr::null_mut()) == 0 {
            return None;
        }
        let (mut size, mut len) = (0u32, 4u32);
        let sized = WinHttpQueryHeaders(request.0, LENGTH_AS_NUMBER, null(), &mut size, &mut len, std::ptr::null_mut()) != 0;
        let (mut body, mut chunk) = (Vec::new(), vec![0u8; 64 << 10]);
        loop {
            let mut read = 0;
            if WinHttpReadData(request.0, chunk.as_mut_ptr(), chunk.len() as u32, &mut read) == 0 || body.len() > MAX_SIZE {
                return None;
            }
            if read == 0 {
                // A dropped connection can look like a normal end.
                return (!sized || body.len() == size as usize).then_some((status, body));
            }
            body.extend_from_slice(&chunk[..read as usize]);
        }
    }
}

fn sha256(data: &[u8]) -> Option<[u8; 32]> {
    const SHA256: isize = 0x41;
    let mut out = [0; 32];
    (unsafe { BCryptHash(SHA256, null(), 0, data.as_ptr(), data.len() as u32, out.as_mut_ptr(), 32) } == 0).then_some(out)
}

/// The signature covers the version too, so an old release can't be passed off as a new one.
fn signed(version: &str, exe: &[u8], signature: &[u8]) -> bool {
    let check = || {
        let hex: String = sha256(exe)?.iter().map(|b| format!("{b:02x}")).collect();
        let hash = sha256(format!("rustream-update\n{version}\n{hex}").as_bytes())?;
        let text = std::str::from_utf8(signature).ok()?.trim();
        if text.len() != 128 || !text.is_ascii() {
            return None;
        }
        let sig = (0..64).map(|i| u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok()).collect::<Option<Vec<u8>>>()?;
        let (id, kind) = (wide("ECDSA_P256"), wide("ECCPUBLICBLOB"));
        let (mut alg, mut key) = (0, 0);
        unsafe {
            if BCryptOpenAlgorithmProvider(&mut alg, id.as_ptr(), null(), 0) != 0 {
                return None;
            }
            let mut ok = false;
            if BCryptImportKeyPair(alg, 0, kind.as_ptr(), &mut key, PUBLIC_KEY.as_ptr(), PUBLIC_KEY.len() as u32, 0) == 0 {
                ok = BCryptVerifySignature(key, null(), hash.as_ptr(), 32, sig.as_ptr(), 64, 0) == 0;
                BCryptDestroyKey(key);
            }
            BCryptCloseAlgorithmProvider(alg, 0);
            Some(ok)
        }
    };
    check() == Some(true)
}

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
    Ok(if Some(newest) > parse(VERSION) { json!({ "state": "available", "version": version }) } else { json!({ "state": "latest" }) })
}

/// Windows won't overwrite a running exe but will rename it.
fn swap(exe: &Path, new: &[u8]) -> std::io::Result<()> {
    let (fresh, old) = (exe.with_extension("new.exe"), exe.with_extension("old.exe"));
    let result = fs::write(&fresh, new).and_then(|_| {
        if old.exists() {
            fs::remove_file(&old)?;
        }
        fs::rename(exe, &old)?;
        fs::rename(&fresh, exe).inspect_err(|_| { let _ = fs::rename(&old, exe); })
    });
    if result.is_err() {
        let _ = fs::remove_file(&fresh);
    }
    result
}

fn fetch(version: &str, exe: &Path) -> Result<Value, &'static str> {
    if parse(version) <= parse(VERSION) {
        return Err(BAD);
    }
    let site = TEST_SERVER.unwrap_or("https://github.com");
    let file = |name: &str| match get(&format!("{site}/{}/releases/download/v{version}/{name}", repo().unwrap_or(""))) {
        Some((200, body)) => Ok(body),
        Some((404, _)) => Err("This release is missing a file. Try again later."),
        _ => Err("The download didn't finish. Check your connection and try again."),
    };
    let signature = file("Rustream.exe.sig")?;
    let new = file("Rustream.exe")?;
    if !signed(version, &new, &signature) {
        return Err(BAD);
    }
    swap(exe, &new).map_err(|_| LOCKED)?;
    Ok(json!({ "cmd": "update-restart" }))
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

pub fn install(proxy: &EventLoopProxy<Value>, version: String, exe: PathBuf) {
    work(proxy, move || fetch(&version, &exe));
}

pub fn restart(exe: &Path) -> bool {
    Command::new(exe).args(["--updated", &std::process::id().to_string()]).spawn().is_ok()
}

/// Runs first: waits for the replaced copy to close, then removes it. True right after an update.
pub fn finish(exe: &Path) -> bool {
    const SYNCHRONIZE: u32 = 0x0010_0000;
    let mut args = std::env::args().skip(1);
    let old_pid = (args.next().as_deref() == Some("--updated")).then(|| args.next()?.parse::<u32>().ok()).flatten();
    if let Some(pid) = old_pid {
        unsafe {
            let process = OpenProcess(SYNCHRONIZE, 0, pid);
            if process != 0 {
                WaitForSingleObject(process, 10_000);
                CloseHandle(process);
            }
        }
    }
    let old = exe.with_extension("old.exe");
    for _ in 0..if old_pid.is_some() { 20 } else { 1 } {
        if !old.exists() || fs::remove_file(&old).is_ok() {
            break;
        }
        thread::sleep(Duration::from_millis(100));
    }
    old_pid.is_some()
}
