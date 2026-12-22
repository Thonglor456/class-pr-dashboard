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
    setMonths: (ms) => { dash.months = ms; pickMonths(); run(); },
    data: (id) => state === 'ok' ? {status: 'ok', data: compute(id)} : {status: state, data: null},
    onData: (fn) => hooks.push(fn),
    draw: (name, fn) => { if (fn) draws.push([name, fn]); else run(name); }
  };
  // Only the chosen months stay in dash.raw, so every figure on the page follows the choice.
  const pickMonths = () => {
    const {codes, ads, daily} = dash.all, on = (r) => dash.months.includes(r.m), ids = new Set(codes.filter(on).map((c) => c.ad_id));
    dash.raw = {...dash.all, codes: codes.filter(on), ads: ads.filter((a) => ids.has(a.ad_id)), daily: daily.filter(on)};
    for (const k in cache) delete cache[k];
  };
  const go = () => { hooks.forEach((f) => f()); run(); };
  addEventListener('DOMContentLoaded', async () => {
    try {
      const r = await fetch('data.json?t=' + Date.now());
      if (!r.ok) throw new Error(r.status);
      dash.all = await r.json(); dash.months = [Math.max(...dash.all.codes.map((c) => c.m))]; pickMonths(); state = 'ok';
    } catch (e) { state = 'error'; }
    if (state === 'ok') go();
    else { document.querySelectorAll('.load-error').forEach((e) => { e.hidden = false; }); draws.filter(([n]) => n !== 'stamp' && n !== 'until').forEach(([n]) => run(n)); }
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
          item: c.item || '',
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
  const $ = (s) => document.querySelector(s);
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const colorOf = (g) => dash.colors[F.groups.indexOf(g) % dash.colors.length];
  const cover = (r) => {
    if (!r.cover) return make('div', 'ph');
    const img = make('img'); img.src = r.cover; img.alt = 'ปกคลิป ' + r.name; img.loading = 'lazy'; return img;
  };
  const postUrl = (r) => 'https://www.tiktok.com/@/' + (isPhoto(r.group) ? 'photo/' : 'video/') + r.item;
  const day = (s) => s ? 'เริ่ม ' + (+s.slice(8, 10)) + ' ธ.ค.' : '';
  const fallback = (el, d, msg) => { el.replaceChildren(make('p', 'pc-empty', d.status === 'error' ? msg : '—')); };
  const isPhoto = (g) => g === 'โพสต์รูป';

  dash.draw('stamp', (el) => {
    const d = new Date(dash.raw.updated), tz = {timeZone: 'Asia/Bangkok'};
    el.textContent = d.toLocaleDateString('th-TH', {day: 'numeric', month: 'short', ...tz}) + ' เวลา ' + d.toLocaleTimeString('th-TH', {hour: '2-digit', minute: '2-digit', ...tz}) + ' น.';
  });

  // Ads that use the same cover are one clip. With a group chosen, only that group's ads count, so clips add up to the totals.
  const NUM = ['spend', 'impressions', 'video_plays', 'engaged_view', 'likes', 'follows'];
  const clipsOf = (g) => {
    const m = new Map();
    for (const r of dash.data('board').data.filter((x) => !g || x.group === g).sort((a, b) => b.spend - a.spend)) {
      const k = r.cover || r.ad_id, c = m.get(k);
      if (!c) { m.set(k, {...r, key: k, groups: [r.group], photo: isPhoto(r.group)}); continue; }
      for (const f of NUM) c[f] += r[f];
      if (r.spend > 0 && !c.groups.includes(r.group)) c.groups.push(r.group);
      if (r.started && r.started < c.started) c.started = r.started;
    }
    return [...m.values()].map((c) => ({...c, cpv: !c.photo && c.engaged_view > 0 ? c.spend / c.engaged_view : null}));
  };

  const SORTS = {
    video_plays: {cmp: (a, c) => c.video_plays - a.video_plays, show: (r) => r.photo ? [F.int(r.impressions), 'ครั้งที่เห็นแอด'] : [F.int(r.video_plays), 'วิว']},
    spend: {cmp: (a, c) => c.spend - a.spend, show: (r) => [F.baht(r.spend), 'บาท']},
    engaged_view: {cmp: (a, c) => (c.photo ? -1 : c.engaged_view) - (a.photo ? -1 : a.engaged_view), show: (r) => r.photo ? ['–', 'โพสต์รูปไม่นับ'] : [F.int(r.engaged_view), 'วิว 6 วิ']},
    cpv: {cmp: (a, c) => (a.cpv ?? 1e9) - (c.cpv ?? 1e9), show: (r) => r.cpv == null ? ['–', 'ยังเทียบไม่ได้'] : [F.cpv(r.cpv), 'บาทต่อวิว 6 วิ']},
    follows: {cmp: (a, c) => c.follows - a.follows, show: (r) => [F.int(r.follows), 'ติดตามใหม่']},
    started: {cmp: (a, c) => c.started.localeCompare(a.started) || c.spend - a.spend, show: (r) => [r.started ? +r.started.slice(8, 10) + ' ธ.ค.' : '–', 'วันที่เริ่ม']}
  };
  let group = '', sort = 'video_plays', picked = null;
  const ready = () => dash.data('board').status === 'ok';
  const rows = () => clipsOf(group).filter((r) => r.spend > 0).sort(SORTS[sort].cmp);
  const sheet = $('#sheet'), small = matchMedia('(max-width: 1023px)');

  const MONTHS = {11: 'พฤศจิกายน', 12: 'ธันวาคม'};
  dash.draw('months', (el) => {
    if (!ready() || el.options.length) return;
    const count = (ms) => new Set(dash.all.codes.filter((c) => ms.includes(c.m)).map((c) => c.cover || c.ad_id)).size;
    const ms = [...new Set(dash.all.codes.map((c) => c.m))].sort((a, b) => b - a);
    const opts = [...ms.map((m) => [String(m), MONTHS[m], [m]]), ['all', 'ทุกเดือน', ms]];
    el.replaceChildren(...opts.map(([v, label, set]) => { const o = make('option', '', label + ' (' + count(set) + ' คลิป)'); o.value = v; return o; }));
    el.value = String(dash.months[0]);
    el.addEventListener('change', () => { picked = null; dash.setMonths(opts.find(([v]) => v === el.value)[2]); });
  });
  dash.draw('reel', (el) => {
    if (!ready() || el.childElementCount) return;
    const pics = [...new Set(dash.all.codes.filter((c) => c.m === 12 && c.cover).map((c) => c.cover))].slice(0, 24);
    el.replaceChildren(...pics.map((src) => { const i = make('img'); i.src = src; i.alt = ''; return i; }));
  });

  dash.draw('chips', (el) => {
    if (!ready()) return;
    if (group && !clipsOf(group).some((r) => r.spend > 0)) group = '';
    const gs = ['', ...F.groups.filter((g) => clipsOf(g).some((r) => r.spend > 0))];
    el.replaceChildren(...gs.map((g) => {
      const b = make('button', 'chip', g || 'ทุกกลุ่ม'); b.type = 'button'; b.setAttribute('aria-pressed', String(g === group));
      b.addEventListener('click', () => {
        group = g; picked = null;
        el.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        for (const n of ['totals', 'wall-title', 'wall', 'panel']) dash.draw(n);
      });
      return b;
    }));
  });

  dash.draw('totals', (el) => {
    const ads = ready() ? dash.data('board').data.filter((r) => !group || r.group === group) : null;
    const sum = (f) => ads.reduce((t, r) => t + r[f], 0);
    const photo = isPhoto(group);
    const items = [
      ['ค่าแอด', ads && F.baht(sum('spend')), 'บาท'],
      photo ? ['เห็นแอด', ads && F.int(sum('impressions')), 'ครั้ง'] : ['วิวทั้งหมด', ads && F.int(sum('video_plays')), 'วิว'],
      ...(photo ? [] : [['ดูถึง 6 วินาที', ads && F.int(sum('engaged_view')), 'วิว']]),
      ['ผู้ติดตามใหม่', ads && F.int(sum('follows')), 'คน']
    ];
    el.replaceChildren(...items.map(([label, v, unit]) => {
      const w = make('div'), dd = make('dd', '', v ?? '—'); if (v) dd.append(make('small', '', ' ' + unit));
      w.append(make('dt', '', label), dd); return w;
    }));
  });

  dash.draw('wall-title', (el) => { el.textContent = (group || 'คลิปทั้งหมด') + (ready() ? ' ' + rows().length + ' คลิป' : ''); });

  dash.draw('wall', (el) => {
    const d = dash.data('board');
    if (d.status !== 'ok') { fallback(el, d, 'โหลดรายการคลิปไม่สำเร็จ'); return; }
    const list = rows();
    if (!list.length) { el.replaceChildren(make('p', 'pc-empty', 'ยังไม่มีคลิปที่ใช้เงินในกลุ่มนี้')); return; }
    if (!list.some((r) => r.key === picked)) picked = list[0].key;
    el.replaceChildren(...list.map((r) => {
      const b = make('button', 'tile'); b.type = 'button'; b.dataset.key = r.key; b.setAttribute('aria-pressed', String(r.key === picked));
      const [v, unit] = SORTS[sort].show(r), n = make('span', 'num', v); n.append(make('small', '', ' ' + unit));
      b.append(cover(r), n, make('span', 'name', r.name));
      b.addEventListener('click', () => { pick(r.key); if (small.matches) sheet.showModal(); });
      return b;
    }));
  });

  const pick = (key) => {
    picked = key;
    document.querySelectorAll('.tile').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.key === key)));
    dash.draw('panel');
  };

  const fill = (el, inSheet) => {
    const list = rows(), i = list.findIndex((r) => r.key === picked), r = list[i];
    if (!r) { el.replaceChildren(); return; }
    const had = el.contains(document.activeElement) ? document.activeElement.dataset.act : null;
    const pic = make('div', 'pic'), info = make('div', 'info'), lead = make('p', 'lead'), dl = make('dl');
    const img = cover(r); img.loading = 'eager'; pic.append(img);
    lead.append(make('b', '', F.int(r.photo ? r.impressions : r.video_plays)), ' ' + (r.photo ? 'ครั้งที่เห็นแอด' : 'วิว'));
    const add = (k, v) => { const w = make('div'); w.append(make('dt', '', k), make('dd', '', v)); dl.append(w); };
    add('ค่าแอด', F.baht(r.spend) + ' บาท');
    if (!r.photo) { add('ดูถึง 6 วินาที', F.int(r.engaged_view) + ' วิว'); add('ต่อวิว 6 วิ', r.cpv == null ? '–' : F.cpv(r.cpv) + ' บาท'); }
    add('ติดตามใหม่', F.int(r.follows) + ' คน'); add('ไลก์', F.int(r.likes));
    const nav = make('div', 'nav');
    const go = (act, label, to) => {
      const b = make('button', 'step', label); b.type = 'button'; b.dataset.act = act; b.disabled = !list[to];
      b.addEventListener('click', () => { pick(list[to].key); $('.tile[aria-pressed="true"]').scrollIntoView({block: 'nearest'}); });
      nav.append(b);
    };
    go('prev', 'ก่อนหน้า', i - 1); go('next', 'ถัดไป', i + 1);
    if (inSheet) { const x = make('button', 'step close', 'ปิด'); x.type = 'button'; x.dataset.act = 'close'; x.addEventListener('click', () => sheet.close()); nav.append(x); }
    info.append(make('h3', '', r.name), make('p', 'who', [r.groups.join(' + '), day(r.started)].filter(Boolean).join(', ')), lead);
    pic.append(dl);
    const post = make('a', 'post', r.photo ? 'เปิดโพสต์บน TikTok' : 'เปิดคลิปบน TikTok'); post.dataset.act = 'post';
    if (r.item) { post.href = postUrl(r); post.target = '_blank'; post.rel = 'noopener noreferrer'; } else post.hidden = true;
    el.replaceChildren(info, pic, post, nav);
    if (had) (el.querySelector('[data-act="' + had + '"]:not(:disabled)') || el.querySelector('.step:not(:disabled)'))?.focus();
  };
  dash.draw('panel', (el) => { if (!ready()) { el.replaceChildren(); return; } fill(el, false); fill(sheet, true); });
  // Closing returns to the clip last viewed, which may differ from the one tapped.
  sheet.addEventListener('close', () => $('.tile[aria-pressed="true"]')?.focus());
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  small.addEventListener('change', () => { if (!small.matches && sheet.open) sheet.close(); });
  $('#f-sort').addEventListener('change', (e) => { sort = e.target.value; picked = null; dash.draw('wall'); dash.draw('panel'); });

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

  dash.draw('n-wait', (el) => { el.textContent = ready() ? clipsOf('').filter((r) => !(r.spend > 0)).length : '—'; });
  dash.draw('waiting', (el) => {
    const d = dash.data('board');
    if (d.status !== 'ok') { fallback(el, d, 'โหลดรายการคลิปไม่สำเร็จ'); return; }
    const list = clipsOf('').filter((r) => !(r.spend > 0)).sort((a, c) => a.started.localeCompare(c.started));
    if (!list.length) { el.replaceChildren(make('p', 'pc-empty', 'ไม่มี ทุกคลิปได้ใช้เงินแล้ว')); return; }
    el.replaceChildren(...list.map((r) => {
      const it = make('div', 'wait-item'), t = make('div');
      t.append(make('div', 'name', r.name), make('div', 'meta', [r.groups[0], day(r.started)].filter(Boolean).join(', ')));
      if (r.item) { const a = make('a', 'post-link', 'เปิดบน TikTok'); a.href = postUrl(r); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', 'เปิด ' + r.name + ' บน TikTok'); t.append(a); }
      it.append(cover(r), t); return it;
    }));
  });
})();
