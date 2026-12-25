use std::{env, path::Path, process::Command};

fn main() {
    println!("cargo:rerun-if-changed=assets");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let out = env::var("OUT_DIR").unwrap();
    let res = Path::new(&out).join("app.res.o");
    let ok = Command::new("x86_64-w64-mingw32-windres")
        .args(["assets/app.rc", "-O", "coff", "-o"])
        .arg(&res)
        .status()
        .expect("windres not found: build with build.ps1")
        .success();
    assert!(ok, "resource compile failed");
    println!("cargo:rustc-link-arg={}", res.display());
    // main() unpacks the loader first, so its import must resolve on first call, not at launch.
    println!("cargo:rustc-link-arg=-Wl,-Xlink=-delayload:WebView2Loader.dll");
    println!("cargo:rustc-link-arg=-ldelayimp");
}
