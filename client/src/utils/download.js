/** Renders a DOM node to a PNG data URL (library loaded on demand). */
export async function nodeToPng(node, { backgroundColor = '#f8fafc', filter } = {}) {
  const { toPng } = await import('html-to-image');
  return toPng(node, {
    pixelRatio: 2,
    backgroundColor,
    filter: filter ?? ((el) => !el.dataset?.exportIgnore), // skip buttons and other controls
  });
}

export function downloadDataUrl(dataUrl, fileName) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  link.click();
}

export const safeFileName = (text) => text.replace(/[^\w.-]+/g, '-');
