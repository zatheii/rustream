use std::{env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=assets");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let version = env::var("CARGO_PKG_VERSION").unwrap();
    let rc = fs::read_to_string("assets/app.rc").unwrap()
        .replace("{ASSETS}", &format!("{}/assets", env::var("CARGO_MANIFEST_DIR").unwrap().replace(std::path::MAIN_SEPARATOR, "/")))
        .replace("{NUMBERS}", &format!("{},0", version.replace('.', ",")))
        .replace("{VERSION}", &version);
    let file = Path::new(&env::var("OUT_DIR").unwrap()).join("app.rc");
    fs::write(&file, rc).unwrap();
    embed_resource::compile(&file, embed_resource::NONE).manifest_required().unwrap();
    if env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu") {
        // main() unpacks the loader first, so its import must resolve on first call, not at launch.
        println!("cargo:rustc-link-arg=-Wl,-Xlink=-delayload:WebView2Loader.dll");
        println!("cargo:rustc-link-arg=-ldelayimp");
    }
}
