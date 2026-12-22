// Small runtime: data.json -> calculations -> drawings.
(() => {
  const calcs = {}, draws = [], hooks = [], cache = {};
  let state = 'loading';
  const css = getComputedStyle(document.documentElement);
  const run = (name) => { for (const [n, fn] of draws) if (!name || n === name) document.querySelectorAll('[data-draw="' + n + '"]').forEach((el) => fn(el)); };
  const compute = (id) => {
    if (id in cache) return cache[id];
    if (id in dash.raw) return (cache[id] = dash.raw[id]);
    return (cache[id] = calcs[id].fn(...calcs[id].inputs.map(compute)));
  };
  window.dash = {
    raw: {},
    colors: [1, 2, 3, 4, 5].map((i) => 'var(--series-' + i + ')'),
    calc: (id, o) => { calcs[id] = o; },
    data: (id) => state === 'ok' ? {status: 'ok', data: compute(id)} : {status: state, data: null},
    onData: (fn) => hooks.push(fn),
    draw: (name, fn) => { if (fn) draws.push([name, fn]); else run(name); }
  };
  const go = () => { hooks.forEach((f) => f()); run(); };
  addEventListener('DOMContentLoaded', async () => {
    try {
      const r = await fetch('data.json?t=' + Date.now());
      if (!r.ok) throw new Error(r.status);
      dash.raw = await r.json(); state = 'ok';
    } catch (e) { state = 'error'; }
    if (state === 'ok') go();
    else { document.querySelectorAll('.pc-load-error').forEach((e) => { e.hidden = false; }); draws.filter(([n]) => n !== 'stamp' && n !== 'until').forEach(([n]) => run(n)); }
    let w = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; run('daily'); } });
  });
})();

(() => {
  dash.calc('board', {
    title: 'แต่ละโค้ด (ตัวเลข + รูปปก)',
    description: 'ตัวเลขรายแอดจาก TikTok จับคู่กับรายการโค้ดด้วย ad_id; บาท/วิว = ค่าแอด ÷ วิว 6 วิ',
    inputs: ['ads', 'codes'],
    fn: (ads, codes) => {
      const meta = new Map(codes.map((c) => [String(c.ad_id), c]));
      return ads.map((a) => {
        const c = meta.get(a.ad_id) || {};
        return {
          ad_id: a.ad_id,
          name: c.name || a.ad_name,
          group: c.group || 'อื่น ๆ',
          started: c.started || '',
          cover: c.cover || '',
          campaign_name: a.campaign_name,
          spend: a.spend,
          video_plays: a.video_plays,
          impressions: a.impressions,
          engaged_view: a.engaged_view,
          cost_per_view: a.engaged_view > 0 ? Math.round(a.spend / a.engaged_view * 1000) / 1000 : null,
          likes: a.likes,
          follows: a.follows,
          shares: a.shares
        };
      });
    }
  });

  dash.calc('clips', {
    title: 'แต่ละคลิป (รวมทุกแคมเปญ)',
    description: 'รวมแอดที่ใช้คลิปเดียวกัน (รูปปกเดียวกัน) เป็นแถวเดียว ชื่อกลุ่มแสดงเฉพาะกลุ่มที่ใช้เงินแล้ว; บาท/วิว = ค่าแอด ÷ วิว 6 วิ; วิวต่อ 100 บาท = วิว 6 วิ ÷ ค่าแอด × 100 (ไม่คิดกับโพสต์รูป)',
    inputs: ['board'],
    fn: (board) => {
      const m = new Map();
      for (const r of board.slice().sort((a, b) => b.spend - a.spend)) {
        const k = r.cover || r.ad_id;
        const c = m.get(k);
        if (!c) { m.set(k, {clip: r.ad_id, name: r.name, group: r.group, groups: r.group, started: r.started, cover: r.cover, photo: r.group === 'โพสต์รูป' ? 1 : 0, spend: r.spend, impressions: r.impressions, video_plays: r.video_plays, engaged_view: r.engaged_view, likes: r.likes, follows: r.follows}); continue; }
        for (const f of ['spend', 'impressions', 'video_plays', 'engaged_view', 'likes', 'follows']) c[f] += r[f];
        if (r.spend > 0 && !c.groups.split(' + ').includes(r.group)) c.groups += ' + ' + r.group;
        if (r.started && r.started < c.started) c.started = r.started;
      }
      return [...m.values()].map((c) => ({...c,
        spend: Math.round(c.spend * 100) / 100,
        cost_per_view: !c.photo && c.engaged_view > 0 ? Math.round(c.spend / c.engaged_view * 1000) / 1000 : null,
        per100: !c.photo && c.spend > 0 ? Math.round(c.engaged_view / c.spend * 100) : null
      }));
    }
  });

  dash.calc('best', {
    title: 'ค่าเฉลี่ยและคลิปคุ้มสุด',
    description: 'ค่าเฉลี่ยวิว 6 วิ ต่อ 100 บาท ของคลิปวิดีโอทั้งหมด และคลิปที่ได้มากสุดในกลุ่มที่ใช้เงินตั้งแต่ 100 บาท',
    inputs: ['clips'],
    fn: (clips) => {
      const v = clips.filter((c) => !c.photo);
      const sum = (k) => v.reduce((t, c) => t + c[k], 0);
      const top = v.filter((c) => c.spend >= 100).sort((a, b) => b.per100 - a.per100)[0];
      return [{clips: clips.length, avg100: sum('spend') > 0 ? Math.round(sum('engaged_view') / sum('spend') * 100) : null, top: top ? top.name : null, top100: top ? top.per100 : null}];
    }
  });

  dash.calc('totals', {
    title: 'รวมทุกโค้ด',
    description: 'ผลรวมของทุกแอดในแคมเปญ PR/KOL ธ.ค.; บาท/วิว = ค่าแอดรวม ÷ วิว 6 วิ รวม',
    inputs: ['ads'],
    fn: (ads) => {
      const s = (k) => ads.reduce((t, a) => t + a[k], 0);
      const spend = Math.round(s('spend') * 100) / 100;
      const ev = s('engaged_view');
      return [{
        codes: ads.length,
        spend,
        video_plays: s('video_plays'),
        engaged_view: ev,
        cost_per_view: ev > 0 ? Math.round(spend / ev * 1000) / 1000 : null,
        likes: s('likes'),
        follows: s('follows')
      }];
    }
  });

  dash.calc('bygroup', {
    title: 'แยกตามกลุ่มโค้ด',
    description: 'รวมตัวเลขรายแอดตามกลุ่มในรายการโค้ด',
    inputs: ['board'],
    fn: (board) => {
      const order = ['KOL ตัวใหญ่', 'PR ปกติ', 'Class Go', 'โพสต์รูป', 'อื่น ๆ'];
      const m = new Map();
      for (const r of board) {
        const g = m.get(r.group) || {group: r.group, codes: 0, spend: 0, video_plays: 0, engaged_view: 0, likes: 0, follows: 0};
        g.codes += 1; g.spend += r.spend; g.video_plays += r.video_plays; g.engaged_view += r.engaged_view; g.likes += r.likes; g.follows += r.follows;
        m.set(r.group, g);
      }
      return order.filter((k) => m.has(k)).map((k) => {
        const g = m.get(k);
        g.spend = Math.round(g.spend * 100) / 100;
        g.cost_per_view = g.group !== 'โพสต์รูป' && g.engaged_view > 0 ? Math.round(g.spend / g.engaged_view * 1000) / 1000 : null;
        return g;
      });
    }
  });

  dash.calc('dailygroups', {
    title: 'ค่าแอดรายวันแยกกลุ่ม',
    description: 'ค่าแอดรายวันรายแคมเปญ รวมเป็นกลุ่ม: PR v2 = PR ปกติ, KOL Moss/ไข่มุก/ผักบุ้ง = KOL ตัวใหญ่, Class Go KOL = Class Go, Photo KOL = โพสต์รูป',
    inputs: ['daily'],
    fn: (daily) => {
      const m = new Map();
      for (const r of daily) {
        const g = r.group;
        const k = r.date + '|' + g;
        const cur = m.get(k) || {date: r.date, group: g, spend: 0};
        cur.spend += r.spend;
        m.set(k, cur);
      }
      return [...m.values()].map((r) => ({...r, spend: Math.round(r.spend * 100) / 100}))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
  });

  window.pcFmt = {
    int: d3.format(',.0f'),
    baht: d3.format(',.0f'),
    cpv: (v) => v == null ? '–' : d3.format(',.3f')(v),
    groups: ['KOL ตัวใหญ่', 'PR ปกติ', 'Class Go', 'โพสต์รูป', 'อื่น ๆ']
  };
})();


(() => {
  const F = window.pcFmt;
  const LIMIT = Infinity;
  const one = (name, id, field, fmt) => dash.draw(name, (el) => {
    const d = dash.data(id);
    if (d.status !== 'loading') el.classList.remove('dash-skeleton');
    if (d.status !== 'ok' || !d.data || !d.data[0] || d.data[0][field] == null) { el.textContent = '—'; return; }
    el.textContent = fmt(d.data[0][field]);
  });
  one('t-n', 'best', 'clips', F.int);
  one('t-top', 'best', 'top', String);
  one('t-top100', 'best', 'top100', F.int);
  one('t-avg', 'best', 'avg100', F.int);
  one('k-spend', 'totals', 'spend', F.baht);
  one('k-vp', 'totals', 'video_plays', F.int);
  one('k-ev', 'totals', 'engaged_view', F.int);
  one('k-cpv', 'totals', 'cost_per_view', F.cpv);
  one('k-fol', 'totals', 'follows', F.int);

  const stamp = (full) => (el) => {
    const d = new Date(dash.raw.updated);
    const day = d.toLocaleDateString('th-TH', {day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok'});
    el.textContent = full ? day + ' เวลา ' + d.toLocaleTimeString('th-TH', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok'}) + ' น.' : day;
  };
  dash.draw('stamp', stamp(true));
  dash.draw('until', stamp(false));

  const colorOf = (g) => dash.colors[F.groups.indexOf(g) % dash.colors.length];
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const cover = (r) => {
    if (!(r.cover && r.cover)) return make('div', 'pc-ph');
    const img = make('img'); img.src = r.cover; img.alt = 'ปกคลิป ' + r.name; img.loading = 'lazy'; return img;
  };
  const mark = (e) => e;
  const day = (s) => s ? 'เริ่ม ' + (+s.slice(8, 10)) + ' ธ.ค.' : '';
  const fallback = (el, d, msg) => { el.replaceChildren(make('p', 'pc-empty', d.status === 'error' ? msg : '—')); };

  dash.draw('rank', (el) => {
    const d = dash.data('clips'), b = dash.data('best');
    if (d.status !== 'ok' || b.status !== 'ok') { fallback(el, d, 'โหลดอันดับคลิปไม่สำเร็จ'); return; }
    const rows = d.data.filter((r) => !r.photo && r.spend >= 100).sort((a, c) => c.per100 - a.per100);
    if (!rows.length) { el.replaceChildren(make('p', 'pc-empty', 'ยังไม่มีคลิปที่ใช้เงินถึง 100 บาท')); return; }
    const max = rows[0].per100 || 1, avg = b.data[0].avg100;
    el.replaceChildren(...rows.map((r) => {
      const row = make('div', 'pc-row' + (r.per100 >= avg ? ' pc-good' : ''));
      const who = make('div'); who.append(make('div', 'pc-name', r.name), make('div', 'pc-meta', r.groups));
      const track = make('div', 'pc-track'); const bar = make('div', 'pc-bar'); bar.style.width = (r.per100 / max * 100) + '%';
      const line = make('div', 'pc-avg'); line.style.left = (avg / max * 100) + '%';
      track.append(bar, line);
      const num = make('div', 'pc-num'); const v = make('div');
      v.append(mark(make('strong', '', F.int(r.per100)), r, 'per100'), make('span', 'pc-meta', ' วิว'));
      const sp = make('div', 'pc-meta'); sp.append('ใช้ไป ', mark(make('span', '', F.baht(r.spend)), r, 'spend'), ' บาท');
      num.append(v, sp);
      row.append(cover(r), who, track, num);
      return row;
    }));
  });

  dash.draw('groups', (tbody) => {
    const d = dash.data('bygroup');
    if (d.status !== 'ok') {
      const tr = make('tr'), td = make('td', 'pc-empty', d.status === 'error' ? 'โหลดตารางไม่สำเร็จ' : '—');
      td.colSpan = 7; tr.append(td); tbody.replaceChildren(tr); return;
    }
    tbody.replaceChildren(...d.data.map((r) => {
      const tr = make('tr'); tr.setAttribute('data-key', r.group);
      const g = make('td'); const dot = make('i', 'pc-dot'); dot.style.background = colorOf(r.group); g.append(dot, r.group);
      tr.append(g, ...[F.int(r.codes), F.baht(r.spend), r.video_plays ? F.int(r.video_plays) : '–', F.int(r.engaged_view), F.cpv(r.cost_per_view), F.int(r.follows)].map((c) => make('td', '', c)));
      return tr;
    }));
  });

  dash.draw('daily', (el) => {
    const d = dash.data('dailygroups');
    el.replaceChildren();
    if (d.status !== 'ok') {
      const p = document.createElement('p'); p.className = 'pc-empty';
      p.textContent = d.status === 'error' ? 'โหลดกราฟไม่สำเร็จ' : '—';
      el.appendChild(p); return;
    }
    const groups = F.groups.filter((g) => d.data.some((r) => r.group === g));
    const dates = [...new Set(d.data.map((r) => r.date))].sort();
    const wide = dates.map((dt) => {
      const o = {date: dt};
      for (const g of groups) o[g] = 0;
      for (const r of d.data) if (r.date === dt) o[r.group] += r.spend;
      o.total = groups.reduce((t, g) => t + o[g], 0);
      return o;
    });
    const stack = d3.stack().keys(groups)(wide);
    const W = Math.max(280, el.clientWidth), H = 230;
    const m = {top: 10, right: 8, bottom: 28, left: 44};
    const x = d3.scaleBand().domain(dates).range([m.left, W - m.right]).padding(0.2);
    const y = d3.scaleLinear().domain([0, d3.max(wide, (r) => r.total) || 1]).nice().range([H - m.bottom, m.top]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H)
      .attr('role', 'img').attr('aria-label', 'ค่าแอดรายวันแยกตามกลุ่มโค้ด');
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.left - m.right)).tickFormat('')).call((g) => g.select('.domain').remove());
    svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(',.0f')))
      .call((g) => g.select('.domain').remove());
    const fmtDay = (s) => +s.slice(8, 10) + '';
    const every = Math.ceil(dates.length / Math.max(1, Math.floor((W - m.left) / 32)));
    svg.append('g').attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).tickValues(dates.filter((_, i) => i % every === 0)).tickFormat(fmtDay));
    const tip = document.createElement('div'); tip.className = 'pc-tip'; tip.hidden = true; el.appendChild(tip);
    svg.append('g').selectAll('g').data(stack).join('g').style('fill', (s) => colorOf(s.key))
      .selectAll('rect').data((s) => s.map((p) => ({p, key: s.key}))).join('rect')
      .attr('x', (q) => x(q.p.data.date)).attr('width', x.bandwidth())
      .attr('y', (q) => y(q.p[1])).attr('height', (q) => Math.max(0, y(q.p[0]) - y(q.p[1])));
    svg.append('g').selectAll('rect').data(wide).join('rect')
      .attr('x', (r) => x(r.date)).attr('width', x.bandwidth()).attr('y', m.top).attr('height', H - m.top - m.bottom)
      .style('fill', 'transparent')
      .on('pointerenter pointermove', (ev, r) => {
        tip.replaceChildren();
        const h = document.createElement('strong'); h.textContent = r.date.slice(8, 10) + ' ธ.ค. · ' + F.baht(r.total) + ' บาท'; tip.appendChild(h);
        for (const g of groups) if (r[g] > 0) { const dv = document.createElement('div'); dv.textContent = g + ': ' + F.baht(r[g]); tip.appendChild(dv); }
        tip.hidden = false;
        const [px, py] = d3.pointer(ev, el);
        tip.style.left = Math.min(px + 12, el.clientWidth - tip.offsetWidth - 4) + 'px';
        tip.style.top = Math.max(0, py - 10) + 'px';
      })
      .on('pointerleave', () => { tip.hidden = true; });
  });

  let group = '', sortKey = 'spend', all = false;
  const spent = () => { const d = dash.data('clips'); return d.status === 'ok' ? d.data.filter((r) => r.spend > 0 && (!group || r.groups.split(' + ').includes(group))) : []; };
  const syncMore = () => { const n = spent().length; for (const m of document.querySelectorAll('.pc-more')) m.hidden = all || n <= LIMIT; };
  dash.onData(syncMore);
  const redraw = () => { syncMore(); dash.draw('gallery'); };
  const chips = document.querySelectorAll('.pc-chip[data-g]');
  for (const c of chips) c.addEventListener('click', () => {
    group = c.dataset.g; all = false;
    for (const o of chips) o.setAttribute('aria-pressed', String(o === c));
    redraw();
  });
  for (const s of document.querySelectorAll('#f-sort')) s.addEventListener('change', () => { sortKey = s.value; redraw(); });
  for (const b of document.querySelectorAll('#more')) b.addEventListener('click', () => { all = true; redraw(); });

  dash.draw('gallery', (el) => {
    const d = dash.data('clips');
    if (d.status !== 'ok') { fallback(el, d, 'โหลดรายการคลิปไม่สำเร็จ'); return; }
    const cmp = {
      cpv: (a, c) => (a.cost_per_view ?? 1e9) - (c.cost_per_view ?? 1e9),
      started: (a, c) => c.started.localeCompare(a.started) || c.spend - a.spend
    }[sortKey] || ((a, c) => c[sortKey] - a[sortKey]);
    const rows = spent().sort(cmp);
    if (!rows.length) { el.replaceChildren(make('p', 'pc-empty', 'ยังไม่มีคลิปที่ใช้เงินในกลุ่มนี้')); return; }
    el.replaceChildren(...(all ? rows : rows.slice(0, LIMIT)).map((r) => {
      const card = make('article', 'pc-card'), body = make('div', 'pc-card-body'), st = make('div', 'pc-stats');
      const add = (label, field, text) => { const w = make('div'); w.append(make('span', '', label), mark(make('b', '', text), r, field)); st.append(w); };
      add('ค่าแอด (บาท)', 'spend', F.baht(r.spend));
      if (r.photo) add('เห็นแอด (ครั้ง)', 'impressions', F.int(r.impressions));
      else { add('วิว 6 วิ ต่อ 100 บาท', 'per100', r.per100 == null ? '–' : F.int(r.per100)); add('วิวทั้งหมด', 'video_plays', F.int(r.video_plays)); add('วิว 6 วิ', 'engaged_view', F.int(r.engaged_view)); }
      add('ไลก์', 'likes', F.int(r.likes));
      add('ติดตามใหม่', 'follows', F.int(r.follows));
      body.append(make('div', 'pc-name', r.name), make('div', 'pc-meta', r.groups), make('div', 'pc-meta', day(r.started)), st);
      card.append(cover(r), body);
      return card;
    }));
  });

  const count = (test) => (el) => { const d = dash.data('clips'); el.textContent = d.status === 'ok' ? d.data.filter(test).length : '—'; };
  dash.draw('n-spent', count((r) => r.spend > 0));
  dash.draw('n-wait', count((r) => !(r.spend > 0)));

  dash.draw('waiting', (el) => {
    const d = dash.data('clips');
    if (d.status !== 'ok') { fallback(el, d, 'โหลดรายการคลิปไม่สำเร็จ'); return; }
    const rows = d.data.filter((r) => !(r.spend > 0)).sort((a, c) => a.started.localeCompare(c.started));
    if (!rows.length) { el.replaceChildren(make('p', 'pc-empty', 'ไม่มี ทุกคลิปได้ใช้เงินแล้ว')); return; }
    el.replaceChildren(...rows.map((r) => {
      const it = make('div', 'pc-wait-item'), t = make('div');
      t.append(make('div', 'pc-name', r.name), make('div', 'pc-meta', [r.groups, day(r.started)].filter(Boolean).join(' · ')));
      it.append(cover(r), t); return it;
    }));
  });
})();
