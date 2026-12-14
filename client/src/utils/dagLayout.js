/**
 * Layered layout for a dependency graph (GitHub Actions `needs:`, or module imports).
 * Column = length of the longest dependency chain before the node; nodes without dependencies are in column 0.
 * Rows inside a column are ordered by the average row of their dependencies to reduce crossing edges.
 *
 * Cycles (e.g. two modules importing each other) are allowed: a depth-first search finds the
 * back-edges that close each cycle and ignores them for placement only — `edges` still lists them.
 */
export function layoutDag(jobs) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const deps = new Map(jobs.map((j) => [j.id, [...new Set((j.needs ?? []).filter((n) => byId.has(n) && n !== j.id))]]));

  // 1. Drop back-edges so what's left is acyclic (iterative DFS: no recursion limits on big graphs).
  const state = new Map(); // undefined = new, 1 = on the current path, 2 = done
  const acyclic = new Map(jobs.map((j) => [j.id, []]));
  for (const start of jobs) {
    if (state.has(start.id)) continue;
    const stack = [[start.id, 0]];
    state.set(start.id, 1);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const [id, i] = frame;
      const list = deps.get(id);
      if (i >= list.length) {
        state.set(id, 2);
        stack.pop();
        continue;
      }
      frame[1] += 1;
      const dep = list[i];
      if (state.get(dep) === 1) continue; // back-edge: closes a cycle
      acyclic.get(id).push(dep);
      if (!state.has(dep)) {
        state.set(dep, 1);
        stack.push([dep, 0]);
      }
    }
  }

  // 2. Longest-path level per node on the acyclic graph (memoised, iterative).
  const level = new Map();
  for (const job of jobs) {
    const stack = [job.id];
    while (stack.length) {
      const id = stack[stack.length - 1];
      if (level.has(id)) {
        stack.pop();
        continue;
      }
      const pending = acyclic.get(id).filter((d) => !level.has(d));
      if (pending.length) {
        stack.push(...pending);
        continue;
      }
      const ds = acyclic.get(id);
      level.set(id, ds.length ? 1 + Math.max(...ds.map((d) => level.get(d))) : 0);
      stack.pop();
    }
  }

  // 3. Columns (compacted, so there are never empty columns) and rows.
  const columns = [];
  for (const job of jobs) (columns[level.get(job.id)] ??= []).push(job);
  const dense = columns.filter(Boolean);

  const rowOf = new Map();
  dense.forEach((column, c) => {
    if (c > 0) {
      const score = (job) => {
        const rows = deps.get(job.id).filter((n) => rowOf.has(n)).map((n) => rowOf.get(n));
        return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : 0;
      };
      column.sort((a, b) => score(a) - score(b));
    }
    column.forEach((job, r) => rowOf.set(job.id, r));
  });

  return {
    nodes: dense.flatMap((column, c) => column.map((job, r) => ({ ...job, col: c, row: r }))),
    edges: jobs.flatMap((job) => deps.get(job.id).map((n) => ({ from: n, to: job.id }))),
    columnCount: dense.length,
    rowCount: dense.reduce((max, column) => Math.max(max, column.length), 0),
  };
}
