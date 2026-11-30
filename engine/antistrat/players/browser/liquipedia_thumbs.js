// Download small thumbnails of player photos / team logos once per data update (no hotlinking from the game).
// Paste into the DevTools console of a liquipedia.net tab (same-origin requests, 1 per second, ~15 min).
// DATA = where the built data/*.json can be read (the branch on GitHub, or a local server).
// Downloads vm26_media_thumbs.json; unpack with: python -m antistrat.players.ingest thumbs <file> <out_dir>
(async () => {
  const DATA = 'https://raw.githubusercontent.com/fliirf/AntiStrat/claude/project-thread-1ieyq5/engine/antistrat/players/data/';
  const W = 256;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const thumb = m => {
    if (!m || !m.url) return null;
    if ((m.lebar || 0) <= W) return m.url;
    const x = m.url.match(/^(https:\/\/liquipedia\.net\/commons\/images)\/(.+)\/([^/]+)$/);
    return x ? `${x[1]}/thumb/${x[2]}/${x[3]}/${W}px-${x[3]}` : m.url;
  };
  const [P, T] = await Promise.all(['players.json', 'teams.json'].map(f => fetch(DATA + f).then(r => r.json())));
  const list = [];
  for (const p of P.players) if (p.foto) list.push([`pemain/${p.id}`, thumb(p.foto), p.foto.halaman_file]);
  for (const t of T.teams) for (const k of ['terang', 'gelap'])
    if (t.logo && t.logo[k]) list.push([`tim/${t.id}_${k}`, thumb(t.logo[k]), t.logo[k].halaman_file]);
  const files = {}, failed = [];
  window.THUMBS = { total: list.length, n: 0, failed };
  for (const [key, url, credit] of list) {
    const get = async u => {
      const r = await fetch(u);
      if (!r.ok) throw new Error(r.status);
      const b = await r.blob();
      return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
    };
    try {
      let data, src = url;
      try { data = await get(url); } catch (e) {
        // Thumbnail not generated yet (404): ask the API for one, else take the original file.
        const orig = url.replace('/thumb/', '/').replace(/\/\d+px-[^/]+$/, '');
        const j = await fetch('/commons/api.php?action=query&prop=imageinfo&iiprop=url&iiurlwidth=' + W + '&format=json&formatversion=2&titles='
          + encodeURIComponent('File:' + decodeURIComponent(orig.split('/').pop()))).then(r => r.json());
        const ii = j.query?.pages?.[0]?.imageinfo?.[0];
        await sleep(1500);
        try { src = ii.thumburl; data = await get(src); } catch (e2) { src = ii?.url || orig; data = await get(src); }
      }
      files[key] = { data, halaman_file: credit, sumber: src };
    } catch (e) { failed.push([key, url, String(e)]); }
    window.THUMBS.n++;
    if (window.THUMBS.n % 50 === 0) console.log('thumbs', window.THUMBS.n, '/', list.length);
    await sleep(1000);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), lebar: W, files, failed })], { type: 'application/json' }));
  a.download = 'vm26_media_thumbs.json'; document.body.appendChild(a); a.click();
  window.THUMBS.done = true;
})();
