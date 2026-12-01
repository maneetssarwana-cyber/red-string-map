/**
 * Crisp inline SVG QR code generator built on vendored qrcode-generator (zero external APIs).
 */
export function renderQrSvg(url) {
  if (typeof window.qrcode !== "function") {
    return `<div class="mono" style="font-size:0.75rem;padding:12px;">QR ready on load</div>`;
  }
  const qr = window.qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const cells = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        cells.push(`M${c},${r}h1v1h-1z`);
      }
    }
  }
  const pad = 2;
  const size = count + pad * 2;
  return `
    <svg class="qr-svg" viewBox="-${pad} -${pad} ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Room invitation QR code">
      <rect x="-${pad}" y="-${pad}" width="${size}" height="${size}" fill="#f1eae0" rx="1.2" />
      <path d="${cells.join("")}" fill="#161310" />
    </svg>
  `;
}
