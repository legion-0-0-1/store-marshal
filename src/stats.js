// The counter behind the private stats page. Each event is a short name and a few plain words,
// with no address that was checked, no IP address and nothing that tells one visitor from another.
// On Cloudflare the counts go to Workers Analytics Engine. On your computer they stay in memory until the server stops.

export const EVENTS = ['view', 'check_start', 'report_ready', 'check_failed', 'speed_failed', 'computer_ready', 'computer_failed', 'floor', 'download', 'developer', 'mode', 'present'];
export const DATASET = 'store_marshal_events';

// Turns what the browser sent into a data point: blob1 name, blob2 detail, blob3 page, blob4 the site
// that sent the visitor, blob5 country, blob6 device, double1 a number such as seconds taken.
export function toPoint(e, country = '') {
  if (!e || !EVENTS.includes(e.name)) return null;
  const word = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N} ._/:-]/gu, '').slice(0, n);
  const value = Number(e.value);
  return {
    blobs: [e.name, word(e.detail, 60), word(e.page, 30), word(e.from, 80), word(country, 2), word(e.device, 10)],
    doubles: [Number.isFinite(value) ? Math.min(Math.max(value, 0), 1e6) : 0],
    indexes: [e.name],
  };
}

const EMPTY = { totals: [], daily: [], from: [], country: [], device: [] };

// Reads the counts from Workers Analytics Engine with Cloudflare's SQL API.
export function analyticsEngine({ account, token, fetch }) {
  const sql = async (text) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/analytics_engine/sql`, {
      method: 'POST', headers: { authorization: `Bearer ${token}` }, body: `${text} FORMAT JSON`, signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const why = (await res.text()).replace(/\s+/g, ' ').slice(0, 300);
      // Nothing has been counted yet, so the table doesn't exist. Anything else is a real problem worth showing.
      if (new RegExp(`${DATASET}.*(does not exist|doesn't exist|unknown|not found)|(does not exist|unknown table)[^.]*${DATASET}`, 'i').test(why)) throw new Error('empty');
      const e = new Error(res.status === 401 || res.status === 403 ? 'token' : 'failed');
      e.detail = `Cloudflare answered ${res.status}: ${why}`;
      throw e;
    }
    // Totals can arrive as text, so every number is made a number here.
    return (await res.json()).data ?? [];
  };
  const num = (v) => Number(v) || 0;
  return async (days) => {
    const since = `timestamp > NOW() - INTERVAL '${days}' DAY`;
    const top = async (blob) => (await sql(`SELECT ${blob} AS label, SUM(_sample_interval) AS hits FROM ${DATASET} WHERE ${since} AND blob1 = 'view' GROUP BY label ORDER BY hits DESC LIMIT 12`)).map((r) => ({ key: r.label, n: num(r.hits) }));
    try {
      const [totals, daily, from, country, device] = await Promise.all([
        sql(`SELECT blob1 AS event_name, blob2 AS event_detail, SUM(_sample_interval) AS hits, SUM(_sample_interval * double1) AS value_sum FROM ${DATASET} WHERE ${since} GROUP BY event_name, event_detail`)
          .then((rows) => rows.map((r) => ({ name: r.event_name, detail: r.event_detail, n: num(r.hits), total: num(r.value_sum) }))),
        sql(`SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS bucket, blob1 AS event_name, SUM(_sample_interval) AS hits FROM ${DATASET} WHERE ${since} AND blob1 IN ('view', 'check_start', 'report_ready') GROUP BY bucket, event_name ORDER BY bucket`)
          .then((rows) => rows.map((r) => ({ day: String(r.bucket).slice(0, 10), name: r.event_name, n: num(r.hits) }))),
        top('blob4'), top('blob5'), top('blob6')]);
      return { totals, daily, from, country, device };
    } catch (e) {
      if (e.message === 'empty') return EMPTY;
      throw e;
    }
  };
}

// The same answers from memory, for running the site on your computer.
export function memoryStore() {
  const points = [];
  const tally = (list, pick) => {
    const groups = new Map();
    for (const p of list) {
      const row = pick(p), id = JSON.stringify(row), g = groups.get(id) ?? { ...row, n: 0, total: 0 };
      g.n++;
      g.total += p.doubles[0];
      groups.set(id, g);
    }
    return [...groups.values()].sort((a, b) => b.n - a.n);
  };
  return {
    record(point) { points.push({ ...point, at: Date.now() }); if (points.length > 50_000) points.shift(); },
    async query(days) {
      const recent = points.filter((p) => p.at > Date.now() - days * 86_400_000), views = recent.filter((p) => p.blobs[0] === 'view');
      const top = (i) => tally(views, (p) => ({ key: p.blobs[i] })).slice(0, 12).map(({ key, n }) => ({ key, n }));
      return {
        totals: tally(recent, (p) => ({ name: p.blobs[0], detail: p.blobs[1] })),
        daily: tally(recent.filter((p) => ['view', 'check_start', 'report_ready'].includes(p.blobs[0])), (p) => ({ day: new Date(p.at).toISOString().slice(0, 10), name: p.blobs[0] }))
          .map(({ day, name, n }) => ({ day, name, n })).sort((a, b) => a.day.localeCompare(b.day)),
        from: top(3), country: top(4), device: top(5),
      };
    },
  };
}
