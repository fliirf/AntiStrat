// Player photos / team logos from Liquipedia. Paste into the DevTools console of a liquipedia.net/valorant tab.
// 1. python -m antistrat.players.ingest pages > pages.json   (page titles from the current build)
// 2. Replace PAGES below with the content of pages.json, run, wait (~15 min at 2.2 s per 50 titles).
// 3. Downloads vm26_media.json, then: python -m antistrat.players.ingest media <file>
(async () => {
  const PAGES = { pemain: [], tim: [], staf: [] }; // <- paste here
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const api = q => fetch('/valorant/api.php?format=json&formatversion=2&' + q).then(r => r.json());
  const pick = (txt, k) => (txt.match(new RegExp('\\|\\s*' + k + '\\s*=\\s*([^\\n|}]*)')) || [])[1]?.trim() || null;
  const pages = {}, files = {};
  const all = Object.entries(PAGES).flatMap(([kind, ts]) => ts.map(t => [kind, t]));
  for (let i = 0; i < all.length; i += 50) {
    const chunk = all.slice(i, i + 50), kind = Object.fromEntries(chunk.map(([k, t]) => [t, k]));
    const r = await api('action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&titles=' + encodeURIComponent(chunk.map(c => c[1]).join('|')));
    const back = {};
    for (const x of [...(r.query?.normalized || []), ...(r.query?.redirects || [])]) back[x.to] = back[x.from] || x.from;
    for (const p of r.query?.pages || []) {
      const asked = back[p.title] || p.title, txt = p.revisions?.[0]?.slots?.main?.content || '';
      pages[asked] = { kind: kind[asked] || kind[p.title], image: pick(txt, 'image'), imagedark: pick(txt, 'imagedark') };
    }
    console.log('pages', i + chunk.length, '/', all.length);
    await sleep(2200);
  }
  const names = [...new Set(Object.values(pages).flatMap(p => [p.image, p.imagedark]).filter(Boolean))];
  for (let i = 0; i < names.length; i += 50) {
    const chunk = names.slice(i, i + 50);
    const r = await api('action=query&prop=imageinfo&iiprop=url|size|extmetadata&titles=' + encodeURIComponent(chunk.map(f => 'File:' + f).join('|')));
    const norm = Object.fromEntries((r.query?.normalized || []).map(x => [x.to, x.from]));
    for (const p of r.query?.pages || []) {
      const ii = p.imageinfo?.[0], em = ii?.extmetadata || {}, v = k => em[k]?.value || null;
      files[(norm[p.title] || p.title).replace(/^File:/, '')] = ii ? { url: ii.url, w: ii.width, h: ii.height, desc: ii.descriptionurl,
        license: v('LicenseShortName'), artist: v('Artist'), credit: v('Credit') } : null;
    }
    console.log('files', i + chunk.length, '/', names.length);
    await sleep(2200);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), pages, files })], { type: 'application/json' }));
  a.download = 'vm26_media.json'; document.body.appendChild(a); a.click();
})();
