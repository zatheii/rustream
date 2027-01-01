<div align="center">

<img src="assets/icon.svg" width="96" alt="">

# Rustream

Watch Twitch in a clean, liquid glass desktop app, built with Rust.

<a href="https://github.com/zatheii/rustream/releases/latest/download/Rustream.zip"><img src=".github/images/download-windows.svg" width="290" alt="Download for Windows"></a>
&nbsp;
<a href="https://github.com/zatheii/rustream/releases/latest/download/Rustream-mac.zip"><img src=".github/images/download-mac.svg" width="290" alt="Download for Mac"></a>

[All versions](https://github.com/zatheii/rustream/releases)

<img src="screenshots/home.png" alt="Rustream's home page with live channels">

</div>

## Install

### Windows

1. Download the zip, right-click it and choose **Extract All**.
2. Put `Rustream.exe` in a folder of its own and open it. There is no installer.
3. If Windows says "Windows protected your PC", click **More info**, then **Run anyway**.

### Mac

1. Download the zip, open it, and drag **Rustream** into **Applications**.
2. Open it once. macOS will say it can't check the app. Click **Done**.
3. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. You only do this once per version.

The warnings appear because Rustream isn't signed with a paid Microsoft or Apple certificate.

## What it does

- Your followed channels, chat, a mini player and quality settings, with your favorites on top
- A floating player that stays above your other apps
- Chat right in Rustream with 7TV, BTTV and FFZ emotes, or in Twitch's own chat
- Goes along when your streamer raids someone, if you like
- Tells you when someone you follow goes live, even with the window closed
- Quieter or muted sound during ads, and a notification when the stream is back
- A Drops page with your progress and the campaigns running now, and a notification when a drop is ready if you like
- Shortcuts that work inside games: pause, mute, volume and next channel, with keys you choose
- Remembers the volume for each streamer, and on Windows can turn a stream down while someone talks in Discord
- Five designs: Liquid Glass, Classic, Midnight, Daylight and Arcade
- Tells you when there is a new version. Windows installs it with one click; on a Mac it opens the download

## Build it yourself

Mac, with [Rust](https://rustup.rs) and Xcode's command line tools: `bash mac/bundle.sh`

Windows, with [Rust](https://rustup.rs) and Visual Studio's C++ build tools: `cargo build --release --target x86_64-pc-windows-msvc`. GitHub builds the releases [the same way](.github/workflows/windows.yml).

---

Rustream is an unofficial viewer, independent of Twitch Interactive, Inc.
