//! What Rustream really uses: its own process plus the WebView2 processes working for it.
//! Memory is the private working set, the number Task Manager shows.

use std::{collections::HashMap, mem::size_of, time::Instant};

type Handle = isize;

#[repr(C)]
struct Entry {
    size: u32,
    usage: u32,
    pid: u32,
    heap: usize,
    module: u32,
    threads: u32,
    parent: u32,
    priority: i32,
    flags: u32,
    name: [u16; 260],
}

/// PROCESS_MEMORY_COUNTERS_EX2
#[repr(C)]
#[derive(Default)]
struct Memory {
    size: u32,
    faults: u32,
    sizes: [usize; 8],
    private_bytes: usize,
    private_working_set: usize,
    shared_commit: u64,
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
    fn Process32FirstW(snapshot: Handle, entry: *mut Entry) -> i32;
    fn Process32NextW(snapshot: Handle, entry: *mut Entry) -> i32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn CloseHandle(handle: Handle) -> i32;
    fn GetProcessTimes(process: Handle, created: *mut u64, exited: *mut u64, kernel: *mut u64, user: *mut u64) -> i32;
    fn K32GetProcessMemoryInfo(process: Handle, memory: *mut Memory, size: u32) -> i32;
}

/// Name, id and parent of everything that is running.
fn each(mut tell: impl FnMut(&str, u32, u32)) {
    const PROCESSES: u32 = 2;
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(PROCESSES, 0);
        if snapshot == -1 {
            return;
        }
        let mut entry: Entry = std::mem::zeroed();
        entry.size = size_of::<Entry>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            let len = entry.name.iter().position(|c| *c == 0).unwrap_or(entry.name.len());
            tell(&String::from_utf16_lossy(&entry.name[..len]), entry.pid, entry.parent);
            more = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
}

pub fn named(names: &[&str]) -> Vec<u32> {
    let mut found = vec![];
    each(|name, pid, _| if names.iter().any(|n| n.eq_ignore_ascii_case(name)) { found.push(pid) });
    found
}

/// This process and every WebView2 process below it.
fn family() -> Vec<u32> {
    let mut found = vec![std::process::id()];
    let mut web = Vec::new();
    each(|name, pid, parent| if name.eq_ignore_ascii_case("msedgewebview2.exe") { web.push((pid, parent)) });
    let mut next = 0;
    while next < found.len() {
        let parent = found[next];
        found.extend(web.iter().filter(|(_, p)| *p == parent).map(|(id, _)| *id));
        next += 1;
    }
    found
}

pub struct Usage {
    cpu: HashMap<u32, u64>,
    at: Instant,
}

impl Usage {
    pub fn new() -> Self {
        Self { cpu: HashMap::new(), at: Instant::now() }
    }

    /// Bytes in use, and percent of the whole CPU since the last call.
    pub fn read(&mut self) -> (usize, f64) {
        const QUERY_LIMITED: u32 = 0x1000;
        let (mut bytes, mut busy, mut cpu) = (0, 0, HashMap::new());
        for pid in family() {
            unsafe {
                let process = OpenProcess(QUERY_LIMITED, 0, pid);
                if process == 0 {
                    continue;
                }
                let mut memory = Memory::default();
                memory.size = size_of::<Memory>() as u32;
                if K32GetProcessMemoryInfo(process, &mut memory, memory.size) != 0 {
                    bytes += memory.private_working_set;
                } else {
                    // Before Windows 10 22H2 only the private bytes are available.
                    memory.size = (size_of::<Memory>() - 16) as u32;
                    if K32GetProcessMemoryInfo(process, &mut memory, memory.size) != 0 {
                        bytes += memory.private_bytes;
                    }
                }
                let (mut created, mut exited, mut kernel, mut user) = (0, 0, 0, 0);
                if GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user) != 0 {
                    let total = kernel + user;
                    busy += self.cpu.get(&pid).map_or(0, |before| total.saturating_sub(*before));
                    cpu.insert(pid, total);
                }
                CloseHandle(process);
            }
        }
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
        let elapsed = self.at.elapsed().as_secs_f64().max(0.001);
        self.cpu = cpu;
        self.at = Instant::now();
        (bytes, busy as f64 / 1e7 / elapsed / cores as f64 * 100.0)
    }
}
