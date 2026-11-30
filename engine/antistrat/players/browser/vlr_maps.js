// Per-map stats from vlr.gg/stats. Paste into the DevTools console of a www.vlr.gg tab.
// Downloads vm26_vlr_maps.json, then: python -m antistrat.players.ingest maps <file>
// ~1.5 h (13 maps x 2 tiers, Challengers lists run ~58 pages, 3 s between pages).
// MAPS = vlr map_id values; add new maps here (the id is in the map filter of /stats).
(async () => {
  const FROM = '2025-01-01', TO = '2026-10-20';
  const MAPS = { 13: 'Abyss', 1: 'Bind', 14: 'Corrode', 2: 'Haven', 11: 'Lotus', 16: 'Summit', 12: 'Sunset',
                 5: 'Ascent', 8: 'Breeze', 9: 'Fracture', 6: 'Icebox', 10: 'Pearl', 3: 'Split' };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const sets = {};
  for (const [mid, name] of Object.entries(MAPS)) for (const tier of ['vct', 'vcl']) {
    const rows = (sets[`${name}_${tier}`] = []);
    for (let page = 1; page < 100; page++) {
      const u = `/stats/?tier[]=${tier}&map_id[]=${mid}&span=custom&from=${FROM}&to=${TO}&min_rounds=0&min_rating=0&agent=all&page=${page}`;
      let html;
      try { html = await fetch(u).then(r => r.text()); } catch (e) { await sleep(10000); page--; continue; }
      const trs = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('table tbody tr');
      for (const tr of trs) {
        const c = [...tr.children];
        const m = c[0].querySelector('a')?.getAttribute('href').match(/player\/(\d+)/);
        rows.push({ id: m && m[1], name: c[0].querySelector('.st-pl-name')?.textContent.trim(),
          agents: [...c[1].querySelectorAll('.st-agent')].map(s => [s.querySelector('img').src.split('/').pop().replace('.png', ''), s.querySelector('.st-agent-n')?.textContent.trim()]),
          v: c.slice(2).map(x => x.textContent.trim()) });
      }
      console.log(name, tier, 'page', page, trs.length);
      await sleep(3000);
      if (trs.length < 100) break;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), range: `${FROM}..${TO}`, sets })], { type: 'application/json' }));
  a.download = 'vm26_vlr_maps.json'; document.body.appendChild(a); a.click();
})();
