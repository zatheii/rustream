// Runs inside Twitch's player, which can't be reached from Rustream's own page.
if (location.hostname === 'player.twitch.tv' && parent !== self) {
  const tell = what => parent.postMessage({ rustream: what }, '*');
  // Twitch asks the audience first for some streams. That choice stays with the viewer.
  const asking = () => !!document.querySelector('[data-a-target^="content-classification-gate"]');
  // Twitch's full screen button switches Rustream's full screen instead of asking the browser for another one.
  let last = 0;
  const full = function () {
    if (Date.now() - last > 300) { last = Date.now(); tell('full'); }
    return Promise.resolve();
  };
  for (const name of ['requestFullscreen', 'webkitRequestFullscreen', 'webkitRequestFullScreen']) if (name in Element.prototype) Element.prototype[name] = full;
  if ('webkitEnterFullscreen' in HTMLVideoElement.prototype) HTMLVideoElement.prototype.webkitEnterFullscreen = full;
  // In full screen nothing fits beside the video, and Twitch pauses it when something covers it.
  // So the button that opens the chat is one more button in the player's own row, next to full screen.
  let chat = null, timer = 0;
  const chatButton = on => {
    clearInterval(timer);
    if (!on) { chat?.remove(); chat = null; return; }
    const place = () => {
      if (chat?.isConnected) return;
      const next = document.querySelector('[data-a-target="player-fullscreen-button"]'), row = next?.closest('.player-controls__right-control-group');
      if (!row) return;
      let box = next; while (box.parentElement !== row) box = box.parentElement;
      chat = box.cloneNode(true);   // looks like the others
      const button = chat.querySelector('button'), svg = chat.querySelector('svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      button.removeAttribute('data-a-target'); button.removeAttribute('aria-haspopup');
      button.title = 'Open chat (C)'; button.setAttribute('aria-label', button.title);
      for (const [k, v] of Object.entries({ d: 'M19.500 5v14M15.500 12H4M9 7l-5 5 5 5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2 })) path.setAttribute(k, v);
      svg.replaceChildren(path);
      button.onclick = e => { e.stopPropagation(); tell('chat'); };
      row.insertBefore(chat, box);
    };
    place(); timer = setInterval(place, 500);   // Twitch may draw the row later, or again
  };
  addEventListener('pointerdown', e => { if (e.isTrusted && !asking() && !chat?.contains(e.target)) tell('touch'); }, true);
  addEventListener('message', e => {
    if (e.source !== parent) return;
    const what = e.data?.rustream;
    if (what === 'ask') tell(asking() ? 'asking' : 'clear');
    else if (what === 'chat-button') chatButton(!!e.data.on);
  });
  tell('hello');
}
