import zlib from 'node:zlib';

/*
 * Minimal reader for .tar.gz archives (as returned by GitHub's tarball endpoint).
 * Supports ustar names with prefixes, GNU long names ('L') and PAX path records ('x').
 */

const BLOCK = 512;
const cString = (buf, start, length) => {
  const text = buf.subarray(start, start + length).toString('utf8');
  const nul = text.indexOf('\0');
  return nul === -1 ? text : text.slice(0, nul);
};

function parsePax(data) {
  const records = {};
  let offset = 0;
  const text = data.toString('utf8');
  while (offset < text.length) {
    const space = text.indexOf(' ', offset);
    if (space === -1) break;
    const length = Number(text.slice(offset, space));
    if (!length) break;
    const record = text.slice(space + 1, offset + length - 1); // drop trailing newline
    const eq = record.indexOf('=');
    if (eq > 0) records[record.slice(0, eq)] = record.slice(eq + 1);
    offset += length;
  }
  return records;
}

/** Yields { path, data } for every regular file in an uncompressed tar buffer. */
export function* readTarEntries(tar) {
  let offset = 0;
  let pendingPath = null;
  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break; // end-of-archive marker

    const name = cString(header, 0, 100);
    const size = parseInt(cString(header, 124, 12).trim() || '0', 8) || 0;
    const type = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
    const prefix = cString(header, 345, 155);
    const dataStart = offset + BLOCK;
    const data = tar.subarray(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    if (type === 'x') {
      pendingPath = parsePax(data).path ?? pendingPath;
      continue;
    }
    if (type === 'L') {
      pendingPath = cString(data, 0, data.length);
      continue;
    }
    if (type === 'g') continue; // global PAX header (GitHub puts the commit id here)

    const path = pendingPath ?? (prefix ? `${prefix}/${name}` : name);
    pendingPath = null;
    if (type === '0' || type === '7') yield { path, data };
  }
}

/**
 * Reads selected files from a .tar.gz buffer. GitHub wraps everything in one top folder
 * ("owner-repo-sha/"), which is stripped. `keep(path, size)` decides which files to return.
 */
export function readTarGz(gzBuffer, keep, { maxBytes = 400 * 1024 * 1024 } = {}) {
  const tar = zlib.gunzipSync(gzBuffer, { maxOutputLength: maxBytes });
  const files = new Map();
  for (const { path, data } of readTarEntries(tar)) {
    const slash = path.indexOf('/');
    const relative = slash === -1 ? path : path.slice(slash + 1);
    if (relative && keep(relative, data.length)) files.set(relative, data.toString('utf8'));
  }
  return files;
}
