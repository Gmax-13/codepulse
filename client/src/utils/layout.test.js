import { describe, expect, it } from 'vitest';
import { layoutDag } from './dagLayout';
import { layoutCommitGraph, topologicalOrder } from './commitGraphLayout';
import { layoutArchitecture, toMermaid } from './archLayout';

describe('layoutDag', () => {
  it('places jobs in columns by longest needs chain', () => {
    const { nodes, edges, columnCount, rowCount } = layoutDag([
      { id: 'deploy', needs: ['test', 'build'] },
      { id: 'lint', needs: [] },
      { id: 'test', needs: ['lint'] },
      { id: 'build', needs: ['lint'] },
    ]);
    const col = Object.fromEntries(nodes.map((n) => [n.id, n.col]));
    expect(col).toEqual({ lint: 0, test: 1, build: 1, deploy: 2 });
    expect(columnCount).toBe(3);
    expect(rowCount).toBe(2);
    expect(edges).toHaveLength(4);
  });

  it('lays out circular imports with finite positions and no empty columns', () => {
    // Same shape as a real repo: a core module importing helpers that import it back.
    const { nodes, edges, columnCount, rowCount } = layoutDag([
      { id: 'core', needs: ['bridge', 'extension', 'safety'] },
      { id: 'bridge', needs: ['core'] },
      { id: 'extension', needs: ['core', 'bridge', 'focus'] },
      { id: 'focus', needs: ['core', 'safety'] },
      { id: 'safety', needs: ['core'] },
    ]);
    expect(nodes).toHaveLength(5);
    expect(nodes.every((n) => Number.isInteger(n.col) && Number.isInteger(n.row))).toBe(true);
    expect(Number.isInteger(rowCount) && rowCount > 0).toBe(true);
    expect(new Set(nodes.map((n) => n.col)).size).toBe(columnCount); // every column is used
    expect(edges).toHaveLength(10); // every import, including cycle edges, is still drawn
  });

  it('ignores unknown needs and survives cycles', () => {
    const { nodes } = layoutDag([
      { id: 'a', needs: ['b', 'ghost'] },
      { id: 'b', needs: ['a'] },
    ]);
    expect(nodes).toHaveLength(2);
  });
});

const c = (oid, parents, minute) => ({ oid, parents, committedAt: new Date(Date.UTC(2026, 0, 1, 0, minute)) });

describe('topologicalOrder', () => {
  it('puts children before parents even when clocks disagree', () => {
    const order = topologicalOrder([c('parent', [], 50), c('child', ['parent'], 10)]).map((x) => x.oid);
    expect(order).toEqual(['child', 'parent']);
  });
});

describe('layoutCommitGraph', () => {
  it('draws a straight line for linear history', () => {
    const { rows, laneCount } = layoutCommitGraph([c('c3', ['c2'], 3), c('c2', ['c1'], 2), c('c1', [], 1)]);
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 0]);
    expect(laneCount).toBe(1);
    expect(rows[0].segments).toEqual([{ fromLane: 0, toLane: 0, lane: 0 }]);
    expect(rows[2].segments).toEqual([]);
  });

  it('opens a lane for a merged branch and closes it at the fork point', () => {
    //  m (merge: main2 + f1)
    //  | \
    //  main2  f1
    //  | /
    //  base
    const { rows, laneCount } = layoutCommitGraph([
      c('m', ['main2', 'f1'], 4),
      c('main2', ['base'], 3),
      c('f1', ['base'], 2),
      c('base', [], 1),
    ]);
    const lane = Object.fromEntries(rows.map((r) => [r.commit.oid, r.lane]));
    expect(lane).toEqual({ m: 0, main2: 0, f1: 1, base: 0 });
    expect(laneCount).toBe(2);
    // From the merge commit: one line to main2 (lane 0) and one diagonal into lane 1.
    expect(rows[0].segments).toEqual([
      { fromLane: 0, toLane: 0, lane: 0 },
      { fromLane: 0, toLane: 1, lane: 1 },
    ]);
    // From f1 (lane 1): the line converges into base in lane 0.
    const f1Row = rows.find((r) => r.commit.oid === 'f1');
    expect(f1Row.segments).toContainEqual({ fromLane: 1, toLane: 0, lane: 1 });
  });

  it('limits rows and drops edges to commits outside the window', () => {
    const { rows } = layoutCommitGraph([c('c3', ['c2'], 3), c('c2', ['c1'], 2), c('c1', [], 1)], 2);
    expect(rows.map((r) => r.commit.oid)).toEqual(['c3', 'c2']);
    expect(rows[1].segments).toEqual([]);
  });
});


const MODEL = {
  apps: [
    { id: 'app:server', name: 'api', kind: 'backend', frameworks: ['Express'] },
    { id: 'app:client', name: 'web', kind: 'frontend', frameworks: ['React'] },
  ],
  modules: [
    { id: 'mod:client:entry', appId: 'app:client', name: 'entry', files: 2 },
    { id: 'mod:client:pages', appId: 'app:client', name: 'pages', files: 3 },
    { id: 'mod:server:routes', appId: 'app:server', name: 'routes', files: 2 },
    { id: 'mod:server:models', appId: 'app:server', name: 'models', files: 2 },
  ],
  externals: [{ id: 'ext:mongodb', name: 'MongoDB', category: 'database', sources: ['code'] }],
  edges: [
    { from: 'mod:client:entry', to: 'mod:client:pages', kind: 'import', count: 2 },
    { from: 'mod:server:routes', to: 'mod:server:models', kind: 'import', count: 1 },
    { from: 'mod:server:models', to: 'ext:mongodb', kind: 'uses', count: 1 },
    { from: 'app:client', to: 'app:server', kind: 'http', count: 1 },
  ],
};

describe('layoutArchitecture', () => {
  it('puts clients left of servers left of external systems, importers before imports', () => {
    const layout = layoutArchitecture(MODEL);
    const app = (id) => layout.apps.find((a) => a.id === id);
    const mod = (appId, id) => app(appId).modules.find((m) => m.id === id);
    expect(app('app:client').x).toBeLessThan(app('app:server').x);
    expect(layout.externals[0].x).toBeGreaterThan(app('app:server').x + app('app:server').w);
    expect(mod('app:client', 'mod:client:entry').x).toBeLessThan(mod('app:client', 'mod:client:pages').x);
    expect(mod('app:server', 'mod:server:routes').x).toBeLessThan(mod('app:server', 'mod:server:models').x);
    expect(layout.edges).toHaveLength(4);
    expect(layout.edges.every((e) => e.path.startsWith('M '))).toBe(true);
  });
});

describe('layoutArchitecture with many apps', () => {
  it('wraps a tier into balanced columns with no overlapping boxes', () => {
    const apps = Array.from({ length: 13 }, (_, i) => ({ id: `app:a${i}`, name: `a${i}`, kind: 'service', frameworks: [], files: 13 - i }));
    const modules = apps.map((a) => ({ id: `mod:${a.name}:entry`, appId: a.id, name: 'entry', files: 1 }));
    const layout = layoutArchitecture({ apps, modules, externals: [], edges: [] });
    expect(Number.isFinite(layout.width) && Number.isFinite(layout.height)).toBe(true);
    expect(layout.height).toBeLessThan(1000); // not one 13-box-tall stack
    const boxes = layout.apps;
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });
});

describe('toMermaid', () => {
  it('emits subgraphs, a database node and dashed HTTP links', () => {
    const text = toMermaid(MODEL);
    expect(text).toContain('flowchart LR');
    expect(text).toContain('subgraph app_client["web (React)"]');
    expect(text).toContain('ext_mongodb[("MongoDB")]');
    expect(text).toContain('app_client -. HTTP .-> app_server');
    expect(text).toContain('mod_server_routes --> mod_server_models');
  });
});
