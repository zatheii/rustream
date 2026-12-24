// Runs on Twitch's Drops pages. LIGHT is filled in by drops.rs.
if (location.host === 'www.twitch.tv') {
  try { localStorage.setItem('twilight.theme', LIGHT ? '0' : '1'); } catch {}
  // Signed out, Twitch's menus stay, because that is where its Log In button is.
  if (/(?:^|; )login=/.test(document.cookie)) {
    const css = new CSSStyleSheet();
    css.replaceSync('.top-nav,[data-a-target="top-nav-container"],.side-nav,#side-nav{display:none!important}');
    document.adoptedStyleSheets = [css];
  }
  const PAGES = /^(?:drops|directory|settings|login|signup|logout|turbo|downloads|jobs|search|prime|wallet|subscriptions|inventory|store|friends|privacy|videos|activate|bits|team|user|about|legal|broadcast|collections)$/i;
  addEventListener('click', e => {
    const a = e.target.closest?.('a[href]'); if (!a) return;
    const u = new URL(a.href, location.href), name = (u.pathname.match(/^\/(\w{2,25})\/?$/) || [])[1];
    if (u.host !== 'www.twitch.tv' || !name || PAGES.test(name)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    location.href = 'https://app.localhost/watch/' + name;
  }, true);
}
