/**
 * Lane layout for a commit graph (like `git log --graph`).
 *
 * Input: commits with { oid, parents, committedAt }. Output rows, newest first, each with:
 *   lane      — the column the commit's dot sits in
 *   segments  — lines from this row down to the next: { fromLane, toLane, lane }
 *               (`lane` is the lane the line belongs to, used for its color)
 *
 * Algorithm: walk commits in topological order (children before parents). Each lane "expects"
 * the next commit it leads to. A commit takes the lane expecting it (or a free one); other lanes
 * expecting it merge into it. Its first parent continues in its lane; extra parents (merges)
 * open new lanes. Lines are drawn row by row from each lane's expectations.
 */
export function layoutCommitGraph(commits, maxRows = Infinity) {
  const ordered = topologicalOrder(commits).slice(0, maxRows);
  const inGraph = new Set(ordered.map((c) => c.oid));
  const lanes = []; // lanes[i] = oid that lane i is heading to, or null when free

  const takeFreeLane = () => {
    const free = lanes.indexOf(null);
    return free === -1 ? lanes.push(null) - 1 : free;
  };

  const rows = ordered.map((commit) => {
    let lane = lanes.indexOf(commit.oid);
    if (lane === -1) lane = takeFreeLane();

    // Other lanes that were heading to this commit end here (branches converging).
    for (let i = 0; i < lanes.length; i++) if (i !== lane && lanes[i] === commit.oid) lanes[i] = null;

    const parents = commit.parents.filter((p) => inGraph.has(p));
    lanes[lane] = parents[0] ?? null;
    for (const parent of parents.slice(1)) {
      if (!lanes.includes(parent)) lanes[takeFreeLane()] = parent;
    }
    return { commit, lane, parents, after: [...lanes] };
  });

  // Draw: from row r to row r+1, every lane with an expectation gets a line.
  rows.forEach((row, r) => {
    const next = rows[r + 1];
    row.segments = [];
    if (!next) return;
    row.after.forEach((target, lane) => {
      if (target == null) return;
      const fromLane = row.parents.includes(target) ? row.lane : lane;
      const toLane = target === next.commit.oid ? next.lane : lane;
      row.segments.push({ fromLane, toLane, lane });
    });
  });

  const laneCount = Math.max(1, ...rows.map((r) => r.after.length), ...rows.map((r) => r.lane + 1));
  return { rows: rows.map(({ commit, lane, segments }) => ({ commit, lane, segments })), laneCount };
}

/** Children always before parents; among ready commits, newest first. */
export function topologicalOrder(commits) {
  const byOid = new Map(commits.map((c) => [c.oid, c]));
  const pendingChildren = new Map(commits.map((c) => [c.oid, 0]));
  for (const c of commits) {
    for (const p of c.parents) if (byOid.has(p)) pendingChildren.set(p, pendingChildren.get(p) + 1);
  }

  const time = (c) => new Date(c.committedAt).getTime();
  const ready = commits.filter((c) => pendingChildren.get(c.oid) === 0);
  const result = [];
  while (ready.length) {
    ready.sort((a, b) => time(b) - time(a));
    const next = ready.shift();
    result.push(next);
    for (const p of next.parents) {
      if (!byOid.has(p)) continue;
      const left = pendingChildren.get(p) - 1;
      pendingChildren.set(p, left);
      if (left === 0) ready.push(byOid.get(p));
    }
  }
  return result;
}
