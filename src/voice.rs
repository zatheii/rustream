//! Hears whether Discord is playing sound, so the stream can make room for whoever is talking.
//! It only reads how loud Discord is right now, the same number as in Windows' volume mixer, never the sound itself.

use std::{sync::{atomic::{AtomicBool, Ordering}, Arc}, thread, time::{Duration, Instant}};

use serde_json::{json, Value};
use tao::event_loop::EventLoopProxy;
use windows::{
    core::{Interface, Result},
    Win32::{
        Media::Audio::{eRender, Endpoints::IAudioMeterInformation, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE},
        System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
    },
};

const APPS: [&str; 3] = ["Discord.exe", "DiscordPTB.exe", "DiscordCanary.exe"];
/// Quieter than this is only background noise.
const HEARD: f32 = 0.006;

pub struct Voice(Arc<AtomicBool>);

impl Drop for Voice {
    fn drop(&mut self) {
        self.0.store(true, Ordering::Relaxed);
    }
}

/// Discord's meters on every headset and speaker, since it may use another one than the stream.
fn meters(devices: &IMMDeviceEnumerator) -> Result<Vec<IAudioMeterInformation>> {
    let discord = crate::usage::named(&APPS);
    let mut found = vec![];
    if discord.is_empty() {
        return Ok(found);
    }
    unsafe {
        let outputs = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for i in 0..outputs.GetCount()? {
            let Ok(sessions) = outputs.Item(i).and_then(|d| d.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)).and_then(|m| m.GetSessionEnumerator()) else { continue };
            for n in 0..sessions.GetCount()? {
                let Ok(session) = sessions.GetSession(n).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                if session.GetProcessId().is_ok_and(|pid| discord.contains(&pid)) {
                    found.extend(session.cast::<IAudioMeterInformation>());
                }
            }
        }
    }
    Ok(found)
}

impl Voice {
    pub fn listen(proxy: &EventLoopProxy<Value>) -> Self {
        let (stop, proxy) = (Arc::new(AtomicBool::new(false)), proxy.clone());
        let stopped = stop.clone();
        thread::spawn(move || {
            unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
            let Ok(devices) = (unsafe { CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) }) else { return };
            let (mut found, mut looked): (Vec<IAudioMeterInformation>, Option<Instant>) = (vec![], None);
            let (mut talking, mut count, mut last) = (false, 0, Instant::now());
            while !stopped.load(Ordering::Relaxed) {
                if looked.is_none_or(|at| at.elapsed() > Duration::from_secs(3)) {
                    found = meters(&devices).unwrap_or_default();
                    looked = Some(Instant::now());
                }
                let loud = found.iter().any(|m| unsafe { m.GetPeakValue() }.is_ok_and(|peak| peak > HEARD));
                // Two in a row, so a single click doesn't count. Then it waits for a real pause.
                count = if loud { count + 1 } else { 0 };
                if loud {
                    last = Instant::now();
                }
                let now = if talking { last.elapsed() < Duration::from_millis(1200) } else { count > 1 };
                if now != talking {
                    talking = now;
                    let _ = proxy.send_event(json!({ "cmd": "voice-heard", "on": talking }));
                }
                thread::sleep(Duration::from_millis(if found.is_empty() { 500 } else { 80 }));
            }
        });
        Self(stop)
    }
}
