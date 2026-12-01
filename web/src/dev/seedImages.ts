export type SeedDiagramKind =
  | 'triangle'
  | 'graph'
  | 'forces'
  | 'circuit'
  | 'wave'
  | 'cell'
  | 'table'
  | 'none';

export interface SeedCardRenderSpec {
  id: string;
  header: string;
  subHeader: string;
  questionNo: number;
  lines: string[];
  choices: [string, string, string, string, string];
  diagram: SeedDiagramKind;
  accent?: string;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      out.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) out.push(line);
  return out;
}

function drawDiagram(
  ctx: CanvasRenderingContext2D,
  kind: SeedDiagramKind,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
): void {
  if (kind === 'none') return;
  ctx.save();
  ctx.strokeStyle = '#1E2227';
  ctx.fillStyle = '#1E2227';
  ctx.lineWidth = 2;
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';

  // Light subtle frame
  ctx.fillStyle = '#FAF9F6';
  ctx.strokeStyle = '#DEDAD0';
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = '#1E2227';
  ctx.fillStyle = '#1E2227';

  if (kind === 'triangle') {
    const ax = x + w * 0.45;
    const ay = y + 24;
    const bx = x + 36;
    const by = y + h - 24;
    const cx = x + w - 36;
    const cy = y + h - 24;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.stroke();
    // Inner segment AD
    const dx = bx + (cx - bx) * 0.58;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(dx, by);
    ctx.stroke();
    ctx.fillStyle = '#1E2227';
    ctx.fillText('A', ax - 5, ay - 6);
    ctx.fillText('B', bx - 16, by + 4);
    ctx.fillText('C', cx + 6, cy + 4);
    ctx.fillText('D', dx - 5, by + 16);
    ctx.fillStyle = accent;
    ctx.fillText('α = ?', ax + 12, ay + 48);
    ctx.fillStyle = '#4E5561';
    ctx.fillText('60°', bx + 28, by - 10);
  } else if (kind === 'graph') {
    const ox = x + 44;
    const oy = y + h - 32;
    ctx.beginPath();
    ctx.moveTo(ox, y + 18);
    ctx.lineTo(ox, oy + 12);
    ctx.moveTo(ox - 12, oy);
    ctx.lineTo(x + w - 20, oy);
    ctx.stroke();
    ctx.fillText('y', ox - 16, y + 26);
    ctx.fillText('x', x + w - 18, oy + 14);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const px = ox + 10 + t * (w - 80);
      const u = (t - 0.5) * 2;
      const py = oy - 16 - (1 - u * u) * (h - 76);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillText('y = f(x)', x + w - 84, y + 32);
  } else if (kind === 'forces') {
    // Inclined plane
    const bx = x + 30;
    const by = y + h - 24;
    const tx = x + w - 40;
    const ty = y + 36;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, by);
    ctx.lineTo(tx, ty);
    ctx.closePath();
    ctx.stroke();
    // Block on incline
    ctx.save();
    ctx.translate(x + w * 0.54, y + h * 0.52);
    ctx.rotate(-0.34);
    ctx.fillStyle = '#DCEDE8';
    ctx.strokeStyle = '#1E2227';
    ctx.fillRect(-20, -24, 40, 24);
    ctx.strokeRect(-20, -24, 40, 24);
    ctx.fillStyle = '#1E2227';
    ctx.fillText('m', -6, -7);
    // Force arrow
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(20, -12);
    ctx.lineTo(62, -12);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillText('F', 66, -8);
    ctx.restore();
    ctx.fillText('37°', bx + 28, by - 8);
  } else if (kind === 'circuit') {
    const lx = x + 40;
    const rx = x + w - 40;
    const ty = y + 32;
    const by = y + h - 32;
    ctx.strokeRect(lx, ty, rx - lx, by - ty);
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(x + w * 0.32, ty - 10, 56, 20);
    ctx.strokeStyle = accent;
    ctx.strokeRect(x + w * 0.32, ty - 10, 56, 20);
    ctx.fillStyle = '#1E2227';
    ctx.fillText('R₁ = 4Ω', x + w * 0.33, ty - 14);
    ctx.fillText('V = 24V', x + w * 0.42, by + 18);
  } else if (kind === 'wave') {
    const midY = y + h / 2;
    ctx.strokeStyle = '#9EA4AE';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x + 20, midY);
    ctx.lineTo(x + w - 20, midY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const px = x + 24 + (i / 60) * (w - 48);
      const py = midY - Math.sin((i / 60) * Math.PI * 4) * (h * 0.3);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = '#1E2227';
    ctx.fillText('λ', x + w * 0.48, y + 24);
  } else if (kind === 'cell') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.34, h * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1E2227';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx - 28, cy - 6, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('Çekirdek', cx - 54, cy + 32);
    ctx.fillText('Mitokondri', cx + 18, cy - 10);
  } else if (kind === 'table') {
    const tx = x + 22;
    const ty = y + 20;
    const tw = w - 44;
    const rowH = (h - 40) / 3;
    ctx.strokeStyle = '#B8B4A8';
    ctx.strokeRect(tx, ty, tw, h - 40);
    for (let r = 1; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(tx, ty + r * rowH);
      ctx.lineTo(tx + tw, ty + r * rowH);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(tx + tw * 0.45, ty);
    ctx.lineTo(tx + tw * 0.45, ty + h - 40);
    ctx.stroke();
    ctx.fillStyle = '#1E2227';
    ctx.fillText('Madde', tx + 10, ty + 20);
    ctx.fillText('Mol / Derişim', tx + tw * 0.48, ty + 20);
    ctx.fillText('X₂(g)', tx + 10, ty + rowH + 20);
    ctx.fillText('0,4 mol', tx + tw * 0.48, ty + rowH + 20);
    ctx.fillText('Y₂(g)', tx + 10, ty + 2 * rowH + 20);
    ctx.fillText('0,6 mol', tx + tw * 0.48, ty + 2 * rowH + 20);
  }

  ctx.restore();
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fallbackSvgBlob(spec: SeedCardRenderSpec): Blob {
  const accent = spec.accent ?? '#2F7A6B';
  const bodyLines = spec.lines
    .map(
      (line, idx) =>
        `<text x="28" y="${108 + idx * 24}" font-size="16" fill="#1E2227">${escapeXml(line)}</text>`,
    )
    .join('');
  const choiceLines = spec.choices
    .map(
      (ch, idx) =>
        `<text x="${28 + (idx % 3) * 210}" y="${390 + Math.floor(idx / 3) * 32}" font-size="15" fill="#1E2227">${escapeXml(ch)}</text>`,
    )
    .join('');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480">
  <rect width="720" height="480" fill="#FFFFFF"/>
  <rect x="0" y="0" width="720" height="54" fill="#F6F5F1"/>
  <rect x="0" y="0" width="8" height="54" fill="${accent}"/>
  <text x="24" y="34" font-size="17" font-weight="700" fill="#1E2227">${escapeXml(spec.header)} · Soru ${spec.questionNo}</text>
  <text x="696" y="34" text-anchor="end" font-size="13" fill="#4E5561">${escapeXml(spec.subHeader)} [${escapeXml(spec.id)}]</text>
  ${bodyLines}
  ${choiceLines}
</svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

function canUseCanvas2d(): boolean {
  return (
    typeof document !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  );
}

export async function renderSeedQuestionImage(spec: SeedCardRenderSpec): Promise<{
  blob: Blob;
  width: number;
  height: number;
}> {
  const width = 720;
  const height = 480;
  const accent = spec.accent ?? '#2F7A6B';

  if (canUseCanvas2d()) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Crisp warm-white exam paper background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      // Top exam header band
      ctx.fillStyle = '#F6F5F1';
      ctx.fillRect(0, 0, width, 54);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 8, 54);

      ctx.fillStyle = '#1E2227';
      ctx.font = '700 17px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${spec.header} · Soru ${spec.questionNo}`, 24, 33);

      ctx.fillStyle = '#4E5561';
      ctx.font = '500 13px system-ui, -apple-system, sans-serif';
      const rightW = ctx.measureText(spec.subHeader).width;
      ctx.fillText(spec.subHeader, width - rightW - 22, 33);

      ctx.strokeStyle = '#DEDAD0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 54);
      ctx.lineTo(width, 54);
      ctx.stroke();

      // Diagram on the right if applicable
      const hasDiagram = spec.diagram !== 'none';
      const textMaxW = hasDiagram ? 375 : width - 56;
      if (hasDiagram) {
        drawDiagram(ctx, spec.diagram, 428, 76, 266, 210, accent);
      }

      // Question stem text
      ctx.fillStyle = '#1E2227';
      ctx.font = '500 16px system-ui, -apple-system, sans-serif';
      let cursorY = 92;
      for (const rawLine of spec.lines) {
        const wrapped = wrapText(ctx, rawLine, textMaxW);
        for (const wl of wrapped) {
          ctx.fillText(wl, 28, cursorY);
          cursorY += 25;
        }
        cursorY += 6;
      }

      // Answer choices strip
      ctx.strokeStyle = '#EFEDE7';
      ctx.beginPath();
      ctx.moveTo(24, 342);
      ctx.lineTo(width - 24, 342);
      ctx.stroke();

      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      spec.choices.forEach((choice, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const cx = 28 + col * 224;
        const cy = 378 + row * 40;
        ctx.fillStyle = '#1E2227';
        ctx.fillText(choice, cx, cy);
      });

      // Subtle paper footer
      ctx.fillStyle = '#8A8F98';
      ctx.font = '500 11px system-ui, -apple-system, sans-serif';
      ctx.fillText('Questmark Örnek YKS Sorusu', 28, height - 16);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86),
      );
      if (blob) {
        return { blob, width, height };
      }
    }
  }

  return { blob: fallbackSvgBlob(spec), width, height };
}

export async function renderSeedSolutionImage(
  id: string,
  title: string,
  steps: string[],
  finalAnswer: string,
): Promise<{ blob: Blob; width: number; height: number }> {
  const width = 720;
  const height = 380;

  if (canUseCanvas2d()) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FAF9F6';
      ctx.fillRect(0, 0, width, height);

      // Faint notebook grid lines
      ctx.strokeStyle = '#ECE9E0';
      ctx.lineWidth = 1;
      for (let gx = 24; gx < width; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 24; gy < height; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      ctx.fillStyle = '#2F7A6B';
      ctx.font = '700 17px system-ui, -apple-system, sans-serif';
      ctx.fillText(`ÇÖZÜM NOTU — ${title}`, 28, 42);

      ctx.fillStyle = '#1E2227';
      ctx.font = '500 15px system-ui, -apple-system, sans-serif';
      let y = 84;
      for (const step of steps) {
        const wrapped = wrapText(ctx, step, width - 56);
        for (const wl of wrapped) {
          ctx.fillText(wl, 28, y);
          y += 24;
        }
        y += 8;
      }

      ctx.fillStyle = '#DCEDE8';
      ctx.fillRect(28, height - 66, 200, 38);
      ctx.fillStyle = '#2F7A6B';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Doğru Cevap: ${finalAnswer}`, 44, height - 41);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85),
      );
      if (blob) return { blob, width, height };
    }
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="380" viewBox="0 0 720 380">
  <rect width="720" height="380" fill="#FAF9F6"/>
  <text x="28" y="42" font-size="17" font-weight="700" fill="#2F7A6B">ÇÖZÜM — ${escapeXml(title)} [${escapeXml(id)}]</text>
  ${steps.map((s, i) => `<text x="28" y="${84 + i * 32}" font-size="15" fill="#1E2227">${escapeXml(s)}</text>`).join('')}
  <text x="28" y="340" font-size="16" font-weight="700" fill="#2F7A6B">Doğru Cevap: ${escapeXml(finalAnswer)}</text>
</svg>`;
  return { blob: new Blob([svg], { type: 'image/svg+xml' }), width, height };
}
