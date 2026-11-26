import type { Mat3, Point, Quad } from './types';

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Multiply two 3x3 matrices in row-major order.
 */
export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

/**
 * Analytical 3x3 matrix inverse via cofactors.
 * Normalizes h[8] to 1 when non-zero.
 */
export function invert3x3(m: Mat3): Mat3 {
  const c00 = m[4] * m[8] - m[5] * m[7];
  const c01 = -(m[3] * m[8] - m[5] * m[6]);
  const c02 = m[3] * m[7] - m[4] * m[6];

  const c10 = -(m[1] * m[8] - m[2] * m[7]);
  const c11 = m[0] * m[8] - m[2] * m[6];
  const c12 = -(m[0] * m[7] - m[1] * m[6]);

  const c20 = m[1] * m[5] - m[2] * m[4];
  const c21 = -(m[0] * m[5] - m[2] * m[3]);
  const c22 = m[0] * m[4] - m[1] * m[3];

  const det = m[0] * c00 + m[1] * c01 + m[2] * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) {
    throw new Error('Singular 3x3 matrix cannot be inverted');
  }

  const invDet = 1 / det;
  const inv: Mat3 = [
    c00 * invDet,
    c10 * invDet,
    c20 * invDet,
    c01 * invDet,
    c11 * invDet,
    c21 * invDet,
    c02 * invDet,
    c12 * invDet,
    c22 * invDet,
  ];

  if (Math.abs(inv[8]) > 1e-12) {
    const s = 1 / inv[8];
    for (let i = 0; i < 9; i++) inv[i] *= s;
  }
  return inv;
}

/**
 * Apply projective homography H to 2D point p.
 */
export function applyHomography(H: Mat3, p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  const invW = Math.abs(w) > 1e-15 ? 1 / w : 1;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) * invW,
    y: (H[3] * p.x + H[4] * p.y + H[5]) * invW,
  };
}

/**
 * Hartley isotropic normalization: translate centroid to origin and scale average distance to sqrt(2).
 */
function hartleyNormalize(pts: readonly Point[]): { norm: Point[]; T: Mat3; Tinv: Mat3 } {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;

  let avgDist = 0;
  for (const p of pts) {
    avgDist += Math.hypot(p.x - cx, p.y - cy);
  }
  avgDist /= pts.length;

  const scale = avgDist > 1e-9 ? Math.SQRT2 / avgDist : 1;
  const norm = pts.map((p) => ({
    x: (p.x - cx) * scale,
    y: (p.y - cy) * scale,
  }));

  const T: Mat3 = [scale, 0, -scale * cx, 0, scale, -scale * cy, 0, 0, 1];
  const invS = 1 / scale;
  const Tinv: Mat3 = [invS, 0, cx, 0, invS, cy, 0, 0, 1];
  return { norm, T, Tinv };
}

/**
 * Solve an n x n linear system A x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(n * (n + 1));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      M[r * (n + 1) + c] = A[r * n + c];
    }
    M[r * (n + 1) + n] = b[r];
  }

  const stride = n + 1;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col * stride + col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r * stride + col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-14) {
      throw new Error('Degenerate quad correspondence: cannot solve homography');
    }
    if (pivotRow !== col) {
      for (let c = col; c < stride; c++) {
        const tmp = M[col * stride + c];
        M[col * stride + c] = M[pivotRow * stride + c];
        M[pivotRow * stride + c] = tmp;
      }
    }

    const pivot = M[col * stride + col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r * stride + col] / pivot;
      if (factor === 0) continue;
      M[r * stride + col] = 0;
      for (let c = col + 1; c < stride; c++) {
        M[r * stride + c] -= factor * M[col * stride + c];
      }
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r * stride + n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r * stride + c] * x[c];
    }
    x[r] = sum / M[r * stride + r];
  }
  return x;
}

/**
 * Compute exact 8-DOF projective homography H mapping src[i] -> dst[i] for i = 0..3.
 * Uses Hartley coordinate normalization + DLT + Gaussian elimination with partial pivoting.
 */
export function computeHomography(src: Quad, dst: Quad): Mat3 {
  const s = hartleyNormalize(src);
  const d = hartleyNormalize(dst);

  const A = new Float64Array(64);
  const b = new Float64Array(8);

  for (let i = 0; i < 4; i++) {
    const x = s.norm[i].x;
    const y = s.norm[i].y;
    const u = d.norm[i].x;
    const v = d.norm[i].y;

    const r0 = 2 * i;
    A[r0 * 8 + 0] = x;
    A[r0 * 8 + 1] = y;
    A[r0 * 8 + 2] = 1;
    A[r0 * 8 + 6] = -u * x;
    A[r0 * 8 + 7] = -u * y;
    b[r0] = u;

    const r1 = 2 * i + 1;
    A[r1 * 8 + 3] = x;
    A[r1 * 8 + 4] = y;
    A[r1 * 8 + 5] = 1;
    A[r1 * 8 + 6] = -v * x;
    A[r1 * 8 + 7] = -v * y;
    b[r1] = v;
  }

  const h = solveLinearSystem(A, b, 8);
  const Hnorm: Mat3 = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  const H = mat3Mul(d.Tinv, mat3Mul(Hnorm, s.T));

  if (Math.abs(H[8]) > 1e-12) {
    const inv = 1 / H[8];
    for (let i = 0; i < 9; i++) H[i] *= inv;
  }
  return H;
}

/**
 * Order 4 arbitrary corner points into clockwise [TL, TR, BR, BL] (image coords: +x right, +y down).
 */
export function orderQuad(pts: readonly Point[]): Quad {
  if (pts.length !== 4) {
    throw new Error(`orderQuad expects 4 points, received ${pts.length}`);
  }
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  // Ascending atan2(y - cy, x - cx) visits corners clockwise in screen coordinates (+y down)
  const cyclic = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );

  // Top-left minimizes x + y (tie-break by smaller y, then smaller x)
  let tlIdx = 0;
  for (let i = 1; i < 4; i++) {
    const curSum = cyclic[i].x + cyclic[i].y;
    const bestSum = cyclic[tlIdx].x + cyclic[tlIdx].y;
    if (
      curSum < bestSum - 1e-6 ||
      (Math.abs(curSum - bestSum) <= 1e-6 &&
        (cyclic[i].y < cyclic[tlIdx].y ||
          (cyclic[i].y === cyclic[tlIdx].y && cyclic[i].x < cyclic[tlIdx].x)))
    ) {
      tlIdx = i;
    }
  }

  return [
    { x: cyclic[tlIdx].x, y: cyclic[tlIdx].y },
    { x: cyclic[(tlIdx + 1) % 4].x, y: cyclic[(tlIdx + 1) % 4].y },
    { x: cyclic[(tlIdx + 2) % 4].x, y: cyclic[(tlIdx + 2) % 4].y },
    { x: cyclic[(tlIdx + 3) % 4].x, y: cyclic[(tlIdx + 3) % 4].y },
  ];
}

/**
 * Signed shoelace area (positive for clockwise in +y-down coords).
 */
export function quadArea(q: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Check whether a quad is strictly convex (no self-intersections or reflex vertices).
 */
export function isConvexQuad(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * Compute natural output dimensions from opposite quad edge lengths, clamping width <= maxOutWidth.
 */
export function quadOutputSize(
  quad: Quad,
  maxOutWidth = 2000,
): { width: number; height: number } {
  const [tl, tr, br, bl] = orderQuad(quad);
  const wTop = dist(tl, tr);
  const wBot = dist(bl, br);
  const hLeft = dist(tl, bl);
  const hRight = dist(tr, br);

  let width = Math.max(16, Math.round(Math.max(wTop, wBot)));
  let height = Math.max(16, Math.round(Math.max(hLeft, hRight)));

  if (width > maxOutWidth) {
    const scale = maxOutWidth / width;
    width = maxOutWidth;
    height = Math.max(16, Math.round(height * scale));
  }

  const maxH = Math.round(maxOutWidth * 1.8);
  if (height > maxH) {
    const scale = maxH / height;
    height = maxH;
    width = Math.max(16, Math.round(width * scale));
  }

  return { width, height };
}

/**
 * Safe inset fallback quad when no strong document edge is found.
 */
export function fallbackQuad(w: number, h: number, inset = 0.04): Quad {
  const ix = Math.round(w * inset);
  const iy = Math.round(h * inset);
  return [
    { x: ix, y: iy },
    { x: Math.max(ix + 1, w - ix), y: iy },
    { x: Math.max(ix + 1, w - ix), y: Math.max(iy + 1, h - iy) },
    { x: ix, y: Math.max(iy + 1, h - iy) },
  ];
}
