import { useState } from 'react';
import { Button } from '../ui/Button';
import { downloadDataUrl, nodeToPng, safeFileName } from '../../utils/download';

const fileName = (repoName, ext) => `codepulse-${safeFileName(repoName)}-${new Date().toISOString().slice(0, 10)}.${ext}`;

/** Exports the dashboard element as PNG or PDF. Libraries are loaded on demand to keep the main bundle small. */
export function ExportMenu({ targetRef, repoName }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  async function run(kind) {
    setBusy(kind);
    setError(null);
    try {
      const node = targetRef.current;
      const dataUrl = await nodeToPng(node);
      if (kind === 'png') {
        downloadDataUrl(dataUrl, fileName(repoName, 'png'));
      } else {
        const width = node.offsetWidth;
        const height = node.offsetHeight;
        const { jsPDF } = await import('jspdf');
        const pdf = new jsPDF({ orientation: width > height ? 'landscape' : 'portrait', unit: 'px', format: [width, height], hotfixes: ['px_scaling'] });
        pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
        pdf.save(fileName(repoName, 'pdf'));
      }
    } catch {
      setError('Export failed. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-2" data-export-ignore="true">
      <Button variant="secondary" size="sm" onClick={() => run('png')} loading={busy === 'png'} disabled={Boolean(busy)}>
        PNG
      </Button>
      <Button variant="secondary" size="sm" onClick={() => run('pdf')} loading={busy === 'pdf'} disabled={Boolean(busy)}>
        PDF
      </Button>
      {error && (
        <span className="text-xs text-rose-700" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
