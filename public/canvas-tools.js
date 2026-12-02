// Zero-dependency HTML5 Canvas utilities for Quick-Snap photo cropping/rotation
// and Trade Lot Photo Collage PNG exports.

export function renderSnapPreview(canvas, img, { rotation = 0, autoCrop = true } = {}) {
  if (!canvas || !img) return;
  const ctx = canvas.getContext('2d');
  const rad = ((rotation % 360) * Math.PI) / 180;
  const isSideways = Math.abs(rotation % 180) === 90;

  const srcW = isSideways ? img.naturalHeight : img.naturalWidth;
  const srcH = isSideways ? img.naturalWidth : img.naturalHeight;

  // Target hockey card ratio: 2.5" x 3.5" (5:7)
  const targetRatio = 2.5 / 3.5;
  let outW = 750;
  let outH = 1050;

  if (!autoCrop) {
    const maxDim = 1050;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    outW = Math.max(100, Math.round(srcW * scale));
    outH = Math.max(100, Math.round(srcH * scale));
  }

  canvas.width = outW;
  canvas.height = outH;

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, outW, outH);

  // Compute cover scale when auto-cropping to 2.5:3.5, or contain scale otherwise
  const scale = autoCrop
    ? Math.max(outW / srcW, outH / srcH)
    : Math.min(outW / srcW, outH / srcH);

  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rad);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();

  // Subtle corner framing guide (only visible if not exporting, kept clean on export)
  return { width: outW, height: outH, targetRatio };
}

export function exportCanvasDataUrl(canvas, quality = 0.88) {
  return canvas.toDataURL('image/jpeg', quality);
}

function loadImageSafe(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function generateTradeCollageBlob({ title, partner = '', items = [] }) {
  const validItems = items.filter((it) => it && it.card);
  const count = Math.max(1, validItems.length);
  const cols = count <= 2 ? count : count <= 6 ? 3 : 4;
  const rows = Math.ceil(count / cols);

  const pad = 28;
  const headerH = 84;
  const cellW = 280;
  const cellH = 420;
  const gap = 20;

  const width = pad * 2 + cols * cellW + (cols - 1) * gap;
  const height = headerH + pad + rows * cellH + (rows - 1) * gap + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Header bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(title || 'RinkBox Trade / Sale Lot', pad, 38);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 15px system-ui, -apple-system, sans-serif';
  const totalQty = validItems.reduce((acc, it) => acc + (it.qty || 1), 0);
  const subtitle = [
    `${validItems.length} card${validItems.length === 1 ? '' : 's'} (${totalQty} total)`,
    partner ? `For: ${partner}` : '',
    new Date().toISOString().slice(0, 10)
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(subtitle, pad, 64);

  // Load any available photos in parallel
  const images = await Promise.all(
    validItems.map((it) =>
      it.card.photo_front ? loadImageSafe(`/photos/${encodeURIComponent(it.card.photo_front)}`) : Promise.resolve(null)
    )
  );

  for (let i = 0; i < validItems.length; i++) {
    const { card, qty } = validItems[i];
    const img = images[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + gap);
    const y = headerH + pad + row * (cellH + gap);

    // Card tile container
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cellW, cellH, 12);
    ctx.fill();
    ctx.stroke();

    // Photo area (2.5 x 3.5 feel)
    const imgX = x + 12;
    const imgY = y + 12;
    const imgW = cellW - 24;
    const imgH = 310;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(imgX, imgY, imgW, imgH, 8);
    ctx.clip();

    if (img) {
      const scale = Math.max(imgW / img.naturalWidth, imgH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(imgX, imgY, imgW, imgH);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 24px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(card.card_number ? `#${card.card_number}` : 'HOCKEY CARD', imgX + imgW / 2, imgY + imgH / 2 - 12);
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(card.team || card.season || '', imgX + imgW / 2, imgY + imgH / 2 + 18);
      ctx.textAlign = 'left';
    }
    ctx.restore();

    // Qty badge pill on top right
    if (qty > 1) {
      const pillW = 46;
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.roundRect(imgX + imgW - pillW - 6, imgY + 6, pillW, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`×${qty}`, imgX + imgW - pillW / 2 - 6, imgY + 24);
      ctx.textAlign = 'left';
    }

    // Text metadata footer
    const textY = imgY + imgH + 22;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 15px system-ui, sans-serif';
    const playerLabel = (card.player || '').slice(0, 28);
    ctx.fillText(playerLabel, imgX, textY);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 13px system-ui, sans-serif';
    const setLine = [card.season, card.set_name, card.card_number ? `#${card.card_number}` : ''].filter(Boolean).join(' ').slice(0, 34);
    ctx.fillText(setLine, imgX, textY + 20);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px system-ui, sans-serif';
    const tagLine = [
      card.variant && card.variant !== 'Base' ? card.variant : '',
      card.serial_number || '',
      card.patch_type || '',
      card.thickness_pt ? `${card.thickness_pt}pt` : '',
      card.est_value ? `$${card.est_value}` : ''
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 36);
    ctx.fillText(tagLine || card.condition || '', imgX, textY + 39);
  }

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}
