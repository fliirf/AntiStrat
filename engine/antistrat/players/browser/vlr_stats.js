// Season stats from vlr.gg/stats. Paste into the DevTools console of a www.vlr.gg tab.
// Downloads vm26_vlr_stats.json, then: python -m antistrat.players.ingest stats <file>
// Edit SETS each new season (dates = event windows on Liquipedia). ~10 min, 2.5 s between pages.
(async () => {
  const R = 'region[]=americas&region[]=emea&region[]=pacific&region[]=china';
  const SETS = { // key: [query, min_rounds]
    '2026_champions': ['tier[]=vct&region[]=intl&span=custom&from=2026-09-24&to=2026-10-18', 10],
    '2026_masters': ['tier[]=vct&region[]=intl&span=custom&from=2026-02-28&to=2026-06-21', 10],
    '2025_champions': ['tier[]=vct&region[]=intl&span=custom&from=2025-09-12&to=2025-10-05', 10],
    '2025_masters': ['tier[]=vct&region[]=intl&span=custom&from=2025-02-20&to=2025-06-22', 10],
    '2024_champions': ['tier[]=vct&span=custom&from=2024-08-01&to=2024-08-25', 10],
    '2024_masters': ['tier[]=vct&region[]=intl&span=custom&from=2024-03-14&to=2024-06-09', 10],
    '2026_league': [`tier[]=vct&${R}&span=custom&from=2026-01-01&to=2026-10-20`, 50],
    '2025_league': [`tier[]=vct&${R}&span=custom&from=2025-01-01&to=2025-10-20`, 50],
    '2024_league': [`tier[]=vct&${R}&span=custom&from=2024-01-01&to=2024-10-20`, 50],
    '2026_vcl': ['tier[]=vcl&span=2026', 100],
    '2025_vcl': ['tier[]=vcl&span=2025', 100],
    '2026_q': ['tier[]=vct&span=custom&from=2026-10-21&to=2026-11-29', 60],
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const parse = html => {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const t = d.querySelector('table');
    if (!t) return [[], 0];
    const rows = [];
    for (const tr of t.querySelectorAll('tbody tr')) {
      const a = tr.querySelector('td.mod-player a');
      if (!a) continue;
      const g = c => tr.querySelector(`td[data-col="${c}"]`)?.textContent.trim() ?? null;
      const cl = tr.querySelector('.st-cl');
      rows.push({
        id: a.getAttribute('href').split('/')[2], name: tr.querySelector('.st-pl-name').textContent.trim(),
        team: tr.querySelector('.st-pl-country')?.textContent.trim() ?? null,
        agents: [...tr.querySelectorAll('.st-agent')].map(s => [s.querySelector('img').getAttribute('src').split('/').pop().replace('.png', ''), s.querySelector('.st-agent-n').textContent.trim()]),
        maps: g('maps'), rnd: g('rnd'), rating: g('rating'), acs: g('acs'), kd: g('kd'), kast: g('kast'), adr: g('adr'),
        kpr: g('kpr'), apr: g('apr'), fkpr: g('fkpr'), fdpr: g('fdpr'), hsp: g('hsp'), kmax: g('kmax'),
        cl: cl ? [cl.querySelector('.st-cl-x').textContent, cl.querySelector('.st-cl-y').textContent] : null,
      });
    }
    const pages = [...d.querySelectorAll('a[href*="page="]')].map(a => +new URL(a.href, location.origin).searchParams.get('page'));
    return [rows, Math.max(1, ...pages)];
  };
  const sets = {};
  for (const [k, [q, mr]] of Object.entries(SETS)) {
    sets[k] = [];
    for (let p = 1, maxp = 1; p <= maxp; p++) {
      const [rows, mp] = parse(await fetch(`/stats/?${q}&side=all&min_rounds=${mr}&min_rating=0&sort=rating&dir=desc&page=${p}`).then(r => r.text()));
      sets[k].push(...rows);
      if (p === 1) maxp = mp;
      console.log(k, 'page', p, '/', maxp);
      await sleep(2500);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), sets })], { type: 'application/json' }));
  a.download = 'vm26_vlr_stats.json'; document.body.appendChild(a); a.click();
})();
