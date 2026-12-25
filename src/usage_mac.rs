//! What Rustream really uses: its own process plus the WebKit processes working for it.
//! Memory is the footprint, the number Activity Monitor shows.

use std::{collections::HashMap, ffi::{c_char, c_int, c_void}, time::Instant};

/// rusage_info_v0
#[repr(C)]
#[derive(Default)]
struct Info {
    uuid: [u8; 16],
    user: u64,
    system: u64,
    wakeups: [u64; 2],
    pageins: u64,
    wired: u64,
    resident: u64,
    footprint: u64,
    started: u64,
    exited: u64,
}

extern "C" {
    fn proc_listallpids(buffer: *mut c_int, size: c_int) -> c_int;
    fn proc_pidpath(pid: c_int, buffer: *mut c_char, size: u32) -> c_int;
    fn proc_pid_rusage(pid: c_int, flavor: c_int, info: *mut Info) -> c_int;
    fn mach_timebase_info(info: *mut [u32; 2]) -> c_int;
    fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
}

type Responsible = unsafe extern "C" fn(c_int) -> c_int;

/// WebKit's processes belong to the system, not to us, but macOS knows which app they work for.
fn family(responsible: Option<Responsible>) -> Vec<c_int> {
    let me = std::process::id() as c_int;
    let mut found = vec![me];
    let Some(responsible) = responsible else { return found };
    let mut pids = vec![0; 8192];
    unsafe {
        let count = proc_listallpids(pids.as_mut_ptr(), (pids.len() * 4) as c_int).max(0) as usize;
        let app = responsible(me);
        found.extend(pids.iter().take(count).copied().filter(|&pid| {
            if pid == me || pid <= 0 || responsible(pid) != app {
                return false;
            }
            let mut path = [0u8; 4096];
            let len = proc_pidpath(pid, path.as_mut_ptr().cast(), 4096).max(0) as usize;
            String::from_utf8_lossy(&path[..len]).contains("com.apple.WebKit")
        }));
    }
    found
}

pub struct Usage {
    cpu: HashMap<c_int, u64>,
    at: Instant,
    tick: f64,
    responsible: Option<Responsible>,
}

impl Usage {
    pub fn new() -> Self {
        const ANY: *mut c_void = -2isize as *mut c_void;
        let mut base = [1u32; 2];
        let responsible = unsafe {
            mach_timebase_info(&mut base);
            std::mem::transmute::<*mut c_void, Option<Responsible>>(dlsym(ANY, c"responsibility_get_pid_responsible_for_pid".as_ptr()))
        };
        Self { cpu: HashMap::new(), at: Instant::now(), tick: base[0] as f64 / base[1].max(1) as f64 / 1e9, responsible }
    }

    /// Bytes in use, and percent of the whole CPU since the last call.
    pub fn read(&mut self) -> (usize, f64) {
        let (mut bytes, mut busy, mut cpu) = (0, 0, HashMap::new());
        for pid in family(self.responsible) {
            let mut info = Info::default();
            if unsafe { proc_pid_rusage(pid, 0, &mut info) } == 0 {
                bytes += info.footprint as usize;
                let total = info.user + info.system;
                busy += self.cpu.get(&pid).map_or(0, |before| total.saturating_sub(*before));
                cpu.insert(pid, total);
            }
        }
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
        let elapsed = self.at.elapsed().as_secs_f64().max(0.001);
        self.cpu = cpu;
        self.at = Instant::now();
        (bytes, busy as f64 * self.tick / elapsed / cores as f64 * 100.0)
    }
}
