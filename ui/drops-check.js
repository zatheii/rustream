// Runs out of sight on Twitch's page with your drops, and reports the ones that are ready to claim.
// It only reads what the page itself loads. Claiming stays up to you.
if (location.host === 'www.twitch.tv') {
  let done = false;
  const report = found => { if (!done) { done = true; location.href = 'https://app.localhost/drops-found/' + encodeURIComponent(JSON.stringify(found)); } };
  const ready = campaigns => campaigns.flatMap(c => (c.timeBasedDrops || []).filter(d => d.self?.dropInstanceID && !d.self.isClaimed)
    .map(d => ({ id: String(d.self.dropInstanceID).slice(0, 120), name: String(d.benefitEdges?.[0]?.benefit?.name || d.name || '').slice(0, 80), game: String(c.game?.displayName || c.game?.name || '').slice(0, 60) }))).slice(0, 10);
  const real = window.fetch;
  window.fetch = async function (...args) {
    const answer = await real.apply(this, args);
    try {
      if (String(args[0]?.url || args[0]).startsWith('https://gql.twitch.tv/')) answer.clone().json().then(all => {
        for (const one of [all].flat()) { const list = one?.data?.currentUser?.inventory; if (list && 'dropCampaignsInProgress' in list) report({ ready: ready(list.dropCampaignsInProgress || []) }); }
      }).catch(() => {});
    } catch {}
    return answer;
  };
  if (!/(?:^|; )login=/.test(document.cookie)) setTimeout(() => report({ out: true }), 0);
  setTimeout(() => report({ failed: true }), 40000);
}
