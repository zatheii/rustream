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
  addEventListener('pointerdown', e => { if (e.isTrusted && !asking()) tell('touch'); }, true);
  // Full screen shows its button for the chat while the mouse moves. The page moving under a still mouse doesn't count.
  let moved = 0, spot = '';
  addEventListener('pointermove', e => {
    const at = e.screenX + ' ' + e.screenY; if (at === spot) return;
    const first = !spot; spot = at; if (!first && Date.now() - moved > 300) { moved = Date.now(); tell('move'); }
  }, true);
  addEventListener('message', e => { if (e.source === parent && e.data?.rustream === 'ask') tell(asking() ? 'asking' : 'clear'); });
}
