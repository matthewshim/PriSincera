/**
 * 시험용 가짜 Firestore — 작업 일지와 보고서 시험이 같이 쓴다(쓰는 만큼만). 실제 저장소에 닿지 않는다.
 * 트랜잭션은 진짜처럼 굴린다: 읽은 문서가 커밋 전에 바뀌면 버리고 다시 하며(최대 5번), 쓰기 뒤의 읽기는 거절한다.
 * reads 에 읽은 기록 [저장소, id, 칸들|null]이 쌓인다 — 본문 칸을 읽었는지 시험에서 본다.
 * failOn(저장소, id) 가 true 면 그 읽기는 오류다.
 */
export function fakeDb() {
  const cols = new Map(); const rev = new Map(); const reads = []; let seq = 0;
  const db = { _cols: cols, reads, failOn: null, beforeCommit: null };
  const col = (n) => { if (!cols.has(n)) cols.set(n, new Map()); return cols.get(n); };
  const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const key = (r) => `${r.col}/${r.id}`;
  const bump = (n, id) => rev.set(`${n}/${id}`, (rev.get(`${n}/${id}`) || 0) + 1);
  const pick = (d, fields) => (fields && d ? Object.fromEntries(fields.filter((f) => f in d).map((f) => [f, d[f]])) : d);
  const read = (n, id, fields = null) => {
    reads.push([n, id, fields]);
    if (db.failOn && db.failOn(n, id)) throw new Error('UNAVAILABLE');
    const d = structuredClone(pick(col(n).get(id), fields));
    return { id, exists: col(n).has(id), data: () => structuredClone(d) };
  };
  const applyUpdate = (cur, upd) => {
    const next = structuredClone(cur);
    for (const [k, v] of Object.entries(upd)) {
      const parts = k.split('.'); let o = next;
      for (const p of parts.slice(0, -1)) { o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}; o = o[p]; }
      o[parts.at(-1)] = structuredClone(v);
    }
    return next;
  };
  const write = {
    update: (n, id, u) => { if (!col(n).has(id)) throw new Error('NOT_FOUND'); col(n).set(id, applyUpdate(col(n).get(id), u)); bump(n, id); },
    set: (n, id, d) => { col(n).set(id, structuredClone(d)); bump(n, id); },
  };
  const docRef = (n, id) => ({
    id, col: n,
    get: async () => read(n, id),
    update: async (u) => write.update(n, id, u),
    set: async (d) => write.set(n, id, d),
  });
  const query = (n, filters = [], o = {}) => ({
    where: (f, op, v) => query(n, [...filters, [f, op, v]], o),
    select: (...fields) => query(n, filters, { ...o, fields }),
    orderBy: (f, dir = 'asc') => query(n, filters, { ...o, order: [f, dir] }),
    limit: (k) => query(n, filters, { ...o, limit: k }),
    get: async () => {
      let rows = [...col(n).entries()]
        .filter(([, d]) => filters.every(([f, op, v]) => {
          const x = get(d, f);
          return op === '==' ? x === v : op === '>=' ? x >= v : op === '<=' ? x <= v : false;
        }));
      if (o.order) { const [f, dir] = o.order; rows.sort((a, b) => (get(a[1], f) < get(b[1], f) ? -1 : 1) * (dir === 'desc' ? -1 : 1)); }
      if (o.limit) rows = rows.slice(0, o.limit);
      return { docs: rows.map(([id]) => read(n, id, o.fields || null)) };
    },
  });
  const getAll = async (...a) => {
    const opt = a.at(-1) && a.at(-1).fieldMask ? a.pop() : {};
    return a.map((r) => read(r.col, r.id, opt.fieldMask || null));
  };
  return Object.assign(db, {
    getAll,
    collection: (n) => ({
      ...query(n),
      doc: (id) => docRef(n, id),
      add: async (d) => { const id = `WlItem${String(++seq).padStart(14, '0')}`; /* 운영과 같은 20자 영숫자 */ col(n).set(id, structuredClone(d)); bump(n, id); return { id }; },
    }),
    runTransaction: async (fn) => {
      for (let attempt = 1; ; attempt += 1) {
        const writes = []; const seen = new Map();
        const note = (ref) => {
          if (writes.length) throw new Error('트랜잭션에서는 쓰기 전에 모두 읽어야 합니다');
          if (!seen.has(key(ref))) seen.set(key(ref), rev.get(key(ref)) || 0);
        };
        const r = await fn({
          get: async (ref) => { note(ref); return ref.get(); },
          getAll: async (...a) => { a.filter((x) => x.col).forEach(note); return getAll(...a); },
          update: (ref, u) => { writes.push(['update', ref, structuredClone(u)]); },
          set: (ref, d) => { writes.push(['set', ref, structuredClone(d)]); },
        });
        if (db.beforeCommit) await db.beforeCommit(attempt);
        if ([...seen].some(([k, v]) => (rev.get(k) || 0) !== v)) { if (attempt >= 5) throw new Error('ABORTED'); continue; }
        // 확인과 쓰기를 await 없이 한 번에 — 그 사이에 다른 트랜잭션이 끼어들지 못한다
        for (const [k, ref] of writes) if (k === 'update' && !col(ref.col).has(ref.id)) throw new Error('NOT_FOUND');
        for (const [k, ref, d] of writes) write[k](ref.col, ref.id, d);
        return r;
      }
    },
  });
}
