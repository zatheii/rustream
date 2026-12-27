(async () => {
  const send = (cmd, extra) => window.ipc.postMessage(JSON.stringify({ cmd, ...extra }));
  const say = text => send('test', { text: String(text) }), sleep = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => { send('test', { shot: name }); await sleep(2500); };
  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  addEventListener('error', e => say('ERROR ' + e.message + ' ' + e.lineno));
  addEventListener('securitypolicyviolation', e => say('CSP ' + e.violatedDirective + ' ' + e.blockedURI));
  try {
    say(navigator.userAgent); say('app ' + JSON.stringify(APP) + ' os ' + document.documentElement.dataset.os);
    await sleep(6000);
    say('home: ' + all('#side-list .chan').length + ' channels, ' + all('#side-list .chan').filter(b => !b.innerText.includes('Offline')).length + ' live | meter ' + $('#usage').textContent);
    say('glass: ' + (getComputedStyle($('#sidebar')).backdropFilter || getComputedStyle($('#sidebar')).webkitBackdropFilter));
    say('main stream has its Watch button: ' + !!all('.stage button').find(b => b.innerText.includes('Watch')) + ', about boxes on Home: ' + all('.app-about').length);
    await shot('1-home');
    const live = all('#side-list .chan').filter(b => !b.innerText.includes('Offline'))[0];
    say('open ' + live.title); live.click(); await sleep(35000);
    say('watching | paused button: ' + $('#dock .mid').innerText.replace(/\s+/g, ' ') + ' | chat lines ' + all('#chat-body .msg').length + ' | meter ' + $('#usage').textContent);
    await shot('2-watch');
    const wrap = (n, f = window[n]) => window[n] = (...a) => { say(n + ' ' + JSON.stringify(a).slice(0, 200)); return f(...a); }; ['onKey', 'onKeysTaken', 'onDropsFound'].forEach(n => wrap(n));
    const button = () => $('#dock .tools button').title, was = button(); say('please press the keys'); await sleep(9000); say('sound button before and after the shortcut: ' + was + ', ' + button());
    send('drops-check'); await sleep(12000);
    for (const i of [1, 2]) { $('#tw iframe').contentWindow.postMessage('selftest-full', '*'); await sleep(5000); say('full screen from the Twitch player ' + i + ': ' + document.body.classList.contains('full') + ' ' + innerWidth + 'x' + innerHeight + ' of ' + screen.width + 'x' + screen.height); if (i === 1) await shot('2b-full'); }
    const chat = () => 'chat ' + getComputedStyle($('#chat')).display + ', open button ' + getComputedStyle($('#chat-open')).display + ', ' + ($('#dock .big')?.title === 'Pause' ? 'playing' : 'paused');
    say('after full screen: ' + chat()); $('#chat-close').click(); await sleep(6000); say('closed: ' + chat()); await shot('2c-chat-closed');
    $('#dock .tools button:last-child').click(); await sleep(4000); say('full screen: ' + chat()); say('video fills the screen: ' + ($('#player').offsetWidth === innerWidth && $('#player').offsetHeight === innerHeight)); await shot('2d-full-chat-closed');
    $('#tw iframe').contentWindow.postMessage('selftest-chat', '*'); await sleep(4000); say('chat button in the player: ' + chat() + ', still full: ' + document.body.classList.contains('full'));
    $('#tw iframe').contentWindow.postMessage('selftest-full', '*'); await sleep(4000); say('left full screen: ' + chat()); $('#chat-close').click(); await sleep(500); $('#chat-open').click(); await sleep(500); say('opened with the button: ' + chat());
    $('#chat-mode').click(); await sleep(12000); await shot('3-twitch-chat'); $('#chat-mode').click();
    $('#nav button').click(); await sleep(3000); await shot('4-mini');
    all('#nav button')[3].click(); await sleep(14000);
    send('test', { drops: 'JSON.stringify([location.href, innerWidth, innerHeight, typeof window.ipc, document.cookie.split(";").length, document.body.innerText.replace(/\\s+/g," ").slice(0,140)])' });
    await sleep(1500); await shot('5-drops');
    live.isConnected ? live.click() : all('#side-list .chan')[0].click(); await sleep(3000); $('#chat-mode').click(); await sleep(12000); await shot('5b-twitch-chat-after-drops'); $('#chat-mode').click();
    $('#nav-settings').click(); await sleep(800);
    for (const t of ['Playback', 'Shortcuts', 'Appearance', 'About']) { all('.set-nav button').find(b => b.textContent === t).click(); await sleep(1500); if (t === 'About') { $('.app-about .btn').click(); await sleep(4000); say('about: ' + $('.app-about .state').textContent); } await shot('6-' + t); }
    $('#mini-close').click(); await sleep(1000);
    send('auth-save', { data: '{"test":1}' }); await sleep(1500); window.onAuth = t => say('keychain gives back ' + t); send('auth-load'); await sleep(1500);
    send('auth-clear'); await sleep(1000); window.onAuth = t => say('after clearing ' + t); send('auth-load'); await sleep(1500);
    send('fullscreen', { on: true }); await sleep(4000); say('full screen ' + innerWidth + 'x' + innerHeight + ' of ' + screen.width + 'x' + screen.height); send('fullscreen', { on: false }); await sleep(4000);
    all('#side-list .chan')[0].click(); await sleep(2000); say('chat asks: ' + $('#chat-signin').textContent);
    send('notify', { title: 'Tester is live', text: 'A test title', go: 'lofigirl' }); await sleep(3000); await shot('7-notification');
    send('close'); await sleep(3000); let ticks = 0; const timer = setInterval(() => ticks++, 5000);
    say('closed: ' + document.visibilityState + ', stream gone ' + !$('#tw iframe') + ', page ' + $('#nav .on')?.title); await shot('8-closed');
    await sleep(120000); say('timer ran ' + ticks + ' of 24 times while closed'); clearInterval(timer);
    send('show'); await sleep(2000); say('shown again: ' + document.visibilityState);
    send('fullscreen', { on: true }); await sleep(4000); send('close'); await sleep(5000); say('closed from full screen: ' + document.visibilityState); await shot('9-closed-from-full');
    say('please click the Dock icon'); for (let i = 0; i < 20 && document.visibilityState === 'hidden'; i++) await sleep(500); say('after the Dock: ' + document.visibilityState);
    send('autostart', { on: true }); await sleep(500);
    say('memory at the end ' + $('#usage').textContent);
  } catch (e) { say('ERROR ' + e.stack); }
  say('done');
})();
