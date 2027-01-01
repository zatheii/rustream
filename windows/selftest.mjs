// Opens the finished app on a Windows machine nobody is sitting at, clicks through it, and leaves pictures.
//   node windows/selftest.mjs path\to\Rustream.exe out
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [exe, out] = process.argv.slice(2).map(p => resolve(p)), sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(out + '/app/Rustream-data', { recursive: true });
copyFileSync(exe, out + '/app/Rustream.exe');
writeFileSync(out + '/app/Rustream-data/settings.json', '{"settings":{"startMuted":true}}');

const shell = text => execFileSync('powershell', ['-NoProfile', '-Command', text]).toString().trim();
const WINDOW = `Add-Type 'using System;using System.Runtime.InteropServices;public class R{public struct B{public int L,T,R,D;}[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool IsZoomed(IntPtr h);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out B b);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);[DllImport("user32.dll")]public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int t,bool r);}';[void][R]::SetProcessDPIAware();$h=(Get-Process Rustream).MainWindowHandle;`;
const place = () => shell(WINDOW + `$b=New-Object R+B;[void][R]::GetWindowRect($h,[ref]$b);"$($b.R-$b.L)x$($b.D-$b.T) at $($b.L),$($b.T) | on top $(([R]::GetWindowLong($h,-20) -band 8) -ne 0) | maximized $([R]::IsZoomed($h))"`);
const shot = name => shell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$s=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$b=New-Object Drawing.Bitmap $s.Width,$s.Height;[Drawing.Graphics]::FromImage($b).CopyFromScreen(0,0,0,0,$b.Size);$b.Save('${out.replaceAll('\\', '/')}/${name}.png')`);

const app = spawn(out + '/app/Rustream.exe', { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9333 --autoplay-policy=no-user-gesture-required' } });
let page;
let seen = 'nothing';
for (let i = 0; i < 180 && !page; i++) { await sleep(500); try { const all = await (await fetch('http://127.0.0.1:9333/json')).json(); seen = JSON.stringify(all.map(t => [t.type, t.url])); page = all.find(t => t.type === 'page' && t.url.startsWith('https://app.localhost')); } catch (e) { seen = String(e.cause || e); } }
if (!page) { shot('0-no-page'); console.log('FAILED no page | app exit code', app.exitCode, '|', seen, '|', shell('Get-Process | ? { $_.Name -match "rustream|webview" } | % { $_.Name + " " + $_.MainWindowTitle }')); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let n = 0, failed = 0; const wait = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result); };
const ev = text => new Promise(r => { const id = ++n; wait.set(id, x => r(x?.exceptionDetails ? 'ERROR ' + x.exceptionDetails.exception?.description : x?.result?.value)); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: text, awaitPromise: true, returnByValue: true } })); });
const check = (what, ok, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok    ' : 'FAILED', what, detail); };

const video = () => ev(`(()=>{const r=document.querySelector('#tw iframe').getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round).join(' ')+' in '+innerWidth+'x'+innerHeight})()`);
const button = () => ev(`document.querySelector('#dock .big')?.title`);
const PLAYS = async what => { await sleep(1500); check('  plays ' + what, await button() === 'Pause'); };
const float = () => ev(`[...document.querySelectorAll('#dock .tools button')].find(b=>b.title.startsWith('Floating')).click()`);
const back = () => ev(`document.querySelector('#mini-open').click()`);
const FITS = /^5 40 (\d+) (\d+) in/, fits = v => { const m = v.match(FITS); return !!m && Math.abs(m[1] * 9 / 16 - m[2]) < 3; };

await sleep(8000); console.log('version', await ev('APP.version'), '| screen', await ev('screen.width+"x"+screen.height'));
const first = place(); console.log('window', first); shot('1-home');
await ev(`window.onNotified('lofigirl')`); await sleep(20000); check('stream plays', await button() === 'Pause'); shot('2-watch');

await float(); await sleep(2500); let at = place(), v = await video();
check('floating player', at.includes('on top True') && fits(v), at + ' | video ' + v); shot('3-float'); await PLAYS('floating');
const other = spawn('notepad.exe'); await sleep(3000); shell(`$w=New-Object -ComObject WScript.Shell;[void]$w.AppActivate(${other.pid})`); await sleep(1500); shot('4-over-another-app');
await sleep(4000); check('plays above another app', await button() === 'Pause'); other.kill();
shell(WINDOW + '[void][R]::MoveWindow($h,100,100,760,300,$true)'); await sleep(1800); at = place(); v = await video();
check('odd size gets the shape of the video', fits(v), at + ' | video ' + v); shot('5-resized');
await back(); await sleep(2000); check('back to the same place', place() === first, place() + ' | video ' + await video()); shot('6-back'); await PLAYS('after going back');
await float(); await sleep(2000); check('remembers where it was', place().split(' |')[0] === at.split(' |')[0], place()); await back(); await sleep(1500); await PLAYS('after a wide one');

await ev(`document.querySelector('[data-win=max]').click()`); await sleep(1500); const big = place(); check('maximized', big.includes('maximized True'), big); await PLAYS('maximized');
await float(); await sleep(2000); at = place(); v = await video(); check('floating from maximized', at.includes('maximized False') && fits(v), at + ' | video ' + v);
await back(); await sleep(2000); check('maximized again', place() === big, place()); await PLAYS('maximized again'); await ev(`document.querySelector('[data-win=max]').click()`); await sleep(1500); check('and its normal size is kept', place() === first, place());
await ev(`document.querySelector('#dock .tools button:last-child').click()`); await sleep(2500); await ev(`window.onKey(5)`); await sleep(2500); at = place(); v = await video();
check('floating from full screen, with the shortcut', at.includes('on top True') && fits(v), at + ' | video ' + v); shot('7-from-full'); await PLAYS('from full screen'); await ev(`window.onKey(5)`); await sleep(2000); check('and back', place() === first, place());
check('stream never stopped', await button() === 'Pause');
await float(); await sleep(1500); await ev(`document.querySelector('#mini-close').click()`); await sleep(2500); check('closing the floating player hides it', await ev('document.visibilityState') === 'hidden' && await ev(`!document.querySelector('#tw iframe')`));
ev(`window.ipc.postMessage('{"cmd":"show"}')`); await sleep(2500); check('opens again as the normal window', place() === first, place()); shot('8-opened-again');
ev(`window.ipc.postMessage('{"cmd":"quit"}')`); await sleep(3000); check('quits', app.exitCode === 0, String(app.exitCode));
console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
