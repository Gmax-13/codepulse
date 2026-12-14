import { layoutDag } from './dagLayout';

/*
 * Layout for the generated architecture diagram.
 * Columns: client apps (frontend/mobile/desktop) → server apps (backend/fullstack/other) → external systems.
 * Inside each app, modules are placed with the layered DAG layout so importers sit left of what they import.
 */

export const SIZES = {
  moduleW: 156,
  moduleH: 40,
  moduleGapX: 36,
  moduleGapY: 14,
  appPadX: 18,
  appPadY: 16,
  appHeader: 58,
  appGap: 36,
  tierGap: 110,
  externalW: 176,
  externalH: 48,
  externalGap: 16,
  minAppW: 240,
};

const CLIENT_KINDS = new Set(['frontend', 'mobile', 'desktop']);
const APPS_PER_COLUMN = 4; // wrap a tier into another column after this many apps
const MAX_COLUMNS_PER_TIER = 4;

export function layoutArchitecture(model) {
  const S = SIZES;
  const modulesByApp = new Map(model.apps.map((a) => [a.id, []]));
  for (const m of model.modules) modulesByApp.get(m.appId)?.push(m);
  const appOfModule = new Map(model.modules.map((m) => [m.id, m.appId]));

  // 1. Each app box with its modules laid out inside
  const appBoxes = model.apps.map((app) => {
    const modules = modulesByApp.get(app.id) ?? [];
    const ids = new Set(modules.map((m) => m.id));
    const importers = new Map(modules.map((m) => [m.id, []]));
    for (const e of model.edges) {
      if (e.kind === 'import' && ids.has(e.from) && ids.has(e.to)) importers.get(e.to).push(e.from);
    }
    const { nodes, columnCount, rowCount } = layoutDag(modules.map((m) => ({ id: m.id, needs: importers.get(m.id) })));
    const innerW = Math.max(1, columnCount) * S.moduleW + Math.max(0, columnCount - 1) * S.moduleGapX;
    const innerH = Math.max(1, rowCount) * S.moduleH + Math.max(0, rowCount - 1) * S.moduleGapY;
    const w = Math.max(S.minAppW, innerW + S.appPadX * 2);
    const h = S.appHeader + innerH + S.appPadY * 2;
    const byId = new Map(modules.map((m) => [m.id, m]));
    return {
      ...app,
      w,
      h,
      modules: nodes.map((n) => ({
        ...byId.get(n.id),
        rx: S.appPadX + n.col * (S.moduleW + S.moduleGapX) + (w - S.appPadX * 2 - innerW) / 2,
        ry: S.appHeader + S.appPadY + n.row * (S.moduleH + S.moduleGapY),
      })),
    };
  });

  // 2. Tiers (clients, then servers/services). A tier with many apps wraps into several
  //    balanced columns instead of one very tall stack: biggest apps first, each into the shortest column.
  const byFiles = (a, b) => (b.files ?? 0) - (a.files ?? 0) || a.name.localeCompare(b.name);
  const tiers = [appBoxes.filter((a) => CLIENT_KINDS.has(a.kind)), appBoxes.filter((a) => !CLIENT_KINDS.has(a.kind))]
    .filter((t) => t.length)
    .map((tier) => {
      const count = Math.min(MAX_COLUMNS_PER_TIER, Math.ceil(tier.length / APPS_PER_COLUMN));
      const columns = Array.from({ length: count }, () => ({ boxes: [], h: -S.appGap }));
      for (const box of [...tier].sort(byFiles)) {
        const shortest = columns.reduce((min, c) => (c.h < min.h ? c : min));
        shortest.boxes.push(box);
        shortest.h += box.h + S.appGap;
      }
      return columns.filter((c) => c.boxes.length);
    });
  const externalsHeight = model.externals.length * S.externalH + Math.max(0, model.externals.length - 1) * S.externalGap;
  const height = Math.max(...tiers.flat().map((c) => c.h), externalsHeight, 120);

  const positions = new Map(); // id → { x, y, w, h }
  let x = 0;
  for (const tier of tiers) {
    for (const column of tier) {
      const colW = Math.max(...column.boxes.map((b) => b.w));
      let y = (height - column.h) / 2;
      for (const box of column.boxes) {
        box.x = x + (colW - box.w) / 2;
        box.y = y;
        positions.set(box.id, { x: box.x, y: box.y, w: box.w, h: box.h });
        for (const m of box.modules) {
          m.x = box.x + m.rx;
          m.y = box.y + m.ry;
          positions.set(m.id, { x: m.x, y: m.y, w: S.moduleW, h: S.moduleH });
        }
        y += box.h + S.appGap;
      }
      x += colW + S.appGap;
    }
    x += S.tierGap - S.appGap;
  }

  let ey = (height - externalsHeight) / 2;
  const externals = model.externals.map((ext) => {
    const box = { ...ext, x, y: ey, w: S.externalW, h: S.externalH };
    positions.set(ext.id, box);
    ey += S.externalH + S.externalGap;
    return box;
  });
  const width = model.externals.length ? x + S.externalW : x - S.tierGap;

  // 3. Edges as smooth curves between box sides
  const edges = model.edges
    .filter((e) => positions.has(e.from) && positions.has(e.to))
    .map((e) => {
      const a = positions.get(e.from);
      const b = positions.get(e.to);
      const forward = b.x >= a.x + a.w - 1;
      const backward = b.x + b.w <= a.x + 1;
      let path;
      if (forward || backward) {
        const x1 = forward ? a.x + a.w : a.x;
        const x2 = forward ? b.x : b.x + b.w;
        const y1 = a.y + a.h / 2;
        const y2 = b.y + b.h / 2;
        const bend = Math.max(40, Math.abs(x2 - x1) / 2);
        path = `M ${x1} ${y1} C ${x1 + (forward ? bend : -bend)} ${y1}, ${x2 + (forward ? -bend : bend)} ${y2}, ${x2} ${y2}`;
      } else {
        // Same column: loop out to the right.
        const x1 = a.x + a.w;
        const x2 = b.x + b.w;
        const y1 = a.y + a.h / 2;
        const y2 = b.y + b.h / 2;
        const out = Math.max(x1, x2) + 34 + Math.min(60, Math.abs(y2 - y1) / 6);
        path = `M ${x1} ${y1} C ${out} ${y1}, ${out} ${y2}, ${x2} ${y2}`;
      }
      return { ...e, path, sameApp: appOfModule.get(e.from) && appOfModule.get(e.from) === appOfModule.get(e.to) };
    });

  return { width: Math.max(width, 300), height, apps: appBoxes, externals, edges };
}

/** Mermaid flowchart text for the diagram (paste into any Markdown that renders Mermaid). */
export function toMermaid(model) {
  const id = (raw) => raw.replace(/[^A-Za-z0-9_]/g, '_');
  const label = (text) => text.replace(/"/g, "'");
  const lines = ['flowchart LR'];
  for (const app of model.apps) {
    const fw = app.frameworks.length ? ` (${app.frameworks.join(', ')})` : '';
    lines.push(`  subgraph ${id(app.id)}["${label(app.name + fw)}"]`);
    for (const m of model.modules.filter((mod) => mod.appId === app.id)) lines.push(`    ${id(m.id)}["${label(m.name)}"]`);
    lines.push('  end');
  }
  for (const ext of model.externals) {
    lines.push(ext.category === 'database' ? `  ${id(ext.id)}[("${label(ext.name)}")]` : `  ${id(ext.id)}(["${label(ext.name)}"])`);
  }
  for (const e of model.edges) {
    if (e.kind === 'http') lines.push(`  ${id(e.from)} -. HTTP .-> ${id(e.to)}`);
    else if (e.kind === 'declared') lines.push(`  ${id(e.from)} -.-> ${id(e.to)}`);
    else lines.push(`  ${id(e.from)} --> ${id(e.to)}`);
  }
  return lines.join('\n');
}
