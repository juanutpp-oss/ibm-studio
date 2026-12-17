// Engine de revelação não-destrutiva em WebGL2 (preview em tempo real + exportação em alta resolução).
import { computeCropRect, type PhotoAdjustments } from '@ibm/core';

const VS = `#version 300 es
in vec2 aPos;
out vec2 vScreen;
void main() { vScreen = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec2 vScreen;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec4 uCrop;      // x, y, w, h em UV
uniform float uRot;      // radianos
uniform float uAspect;   // largura/altura do recorte em pixels
uniform float uSplit;    // <0 desativado; senão, à esquerda mostra o original
uniform float uExposure, uContrast, uHighlights, uShadows, uWhites, uBlacks;
uniform float uTemp, uTint, uVibrance, uSaturation, uSharp, uNR;

vec3 sampleAt(vec2 uv) { return texture(uTex, uv).rgb; }

void main() {
  // Geometria: recorte + rotação em torno do centro do recorte
  vec2 p = vScreen - 0.5;
  p.x *= uAspect;
  float c = cos(uRot), s = sin(uRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  p.x /= uAspect;
  vec2 uv = uCrop.xy + vec2(p.x + 0.5, 0.5 - p.y) * uCrop.zw; // textura: t=0 é o topo da imagem
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  vec3 orig = sampleAt(uv);
  if (uSplit >= 0.0 && vScreen.x < uSplit) { outColor = vec4(orig, 1.0); return; }

  // Detalhe: redução de ruído (blur 3x3) e nitidez (unsharp mask)
  vec3 blur = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) blur += sampleAt(uv + vec2(float(i), float(j)) * uTexel);
  blur /= 9.0;
  vec3 col = mix(orig, blur, uNR * 0.8);
  col += (col - blur) * uSharp * 2.0;

  // Luz em espaço linear
  vec3 lin = pow(max(col, 0.0), vec3(2.2));
  lin *= exp2(uExposure);
  lin.r *= 1.0 + uTemp * 0.25;
  lin.b *= 1.0 - uTemp * 0.25;
  lin.g *= 1.0 - uTint * 0.15;
  col = pow(max(lin, 0.0), vec3(1.0 / 2.2));

  float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += uHighlights * 0.35 * smoothstep(0.45, 1.0, L);
  col += uShadows * 0.35 * (1.0 - smoothstep(0.0, 0.55, L));
  float bp = -uBlacks * 0.12;
  float wp = 1.0 - uWhites * 0.15;
  col = (col - bp) / max(wp - bp, 0.01);
  col = (col - 0.5) * (1.0 + uContrast) + 0.5;

  // Cor
  float gray = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float sat = max(max(col.r, col.g), col.b) - min(min(col.r, col.g), col.b);
  col = mix(vec3(gray), col, 1.0 + uVibrance * (1.0 - clamp(sat, 0.0, 1.0)));
  col = mix(vec3(gray), col, 1.0 + uSaturation);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
  return sh;
}

export class PhotoRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private imgW = 1;
  private imgH = 1;
  readonly maxSize: number;

  constructor(canvas = document.createElement('canvas')) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL2 não disponível neste computador.');
    this.gl = gl;
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
    this.prog = prog;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture()!;
    for (const n of ['uTex', 'uTexel', 'uCrop', 'uRot', 'uAspect', 'uSplit', 'uExposure', 'uContrast', 'uHighlights', 'uShadows', 'uWhites', 'uBlacks', 'uTemp', 'uTint', 'uVibrance', 'uSaturation', 'uSharp', 'uNR']) {
      this.loc[n] = gl.getUniformLocation(prog, n);
    }
  }

  setImage(src: TexImageSource & { width: number; height: number }) {
    const gl = this.gl;
    this.imgW = src.width;
    this.imgH = src.height;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Tamanho de saída (px) do recorte atual. */
  outputSize(a: PhotoAdjustments) {
    const r = computeCropRect(this.imgW, this.imgH, a);
    return { w: Math.round(r.sw), h: Math.round(r.sh) };
  }

  render(a: PhotoAdjustments, width: number, height: number, split = -1) {
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.prog);
    const r = computeCropRect(this.imgW, this.imgH, a);
    const u = this.loc;
    gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uTexel, 1 / this.imgW, 1 / this.imgH);
    gl.uniform4f(u.uCrop, r.sx / this.imgW, r.sy / this.imgH, r.sw / this.imgW, r.sh / this.imgH);
    gl.uniform1f(u.uRot, (a.rotation * Math.PI) / 180);
    gl.uniform1f(u.uAspect, r.sw / r.sh);
    gl.uniform1f(u.uSplit, split);
    gl.uniform1f(u.uExposure, a.exposure);
    gl.uniform1f(u.uContrast, a.contrast / 100);
    gl.uniform1f(u.uHighlights, a.highlights / 100);
    gl.uniform1f(u.uShadows, a.shadows / 100);
    gl.uniform1f(u.uWhites, a.whites / 100);
    gl.uniform1f(u.uBlacks, a.blacks / 100);
    gl.uniform1f(u.uTemp, a.temperature / 100);
    gl.uniform1f(u.uTint, a.tint / 100);
    gl.uniform1f(u.uVibrance, a.vibrance / 100);
    gl.uniform1f(u.uSaturation, a.saturation / 100);
    gl.uniform1f(u.uSharp, a.sharpness / 100);
    gl.uniform1f(u.uNR, a.noise_reduction / 100);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Exporta JPEG em resolução total (limitada a MAX_TEXTURE_SIZE da GPU), com marca d'água opcional. */
  async export(a: PhotoAdjustments, quality = 0.92, watermarkText = 'Igreja Batista Memorial · Nova Friburgo'): Promise<Blob> {
    let { w, h } = this.outputSize(a);
    const k = Math.min(1, this.maxSize / Math.max(w, h));
    w = Math.round(w * k); h = Math.round(h * k);
    this.render(a, w, h);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(this.canvas, 0, 0);
    if (a.watermark) drawWatermark(ctx, w, h, watermarkText);
    return new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao exportar'))), 'image/jpeg', quality));
  }
}

export function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, text: string) {
  const size = Math.max(14, Math.round(w * 0.018));
  ctx.save();
  ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = size * 0.4;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText(`IBM Studio · ${text}`, w - size, h - size * 0.8);
  ctx.restore();
}

export async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
}

export async function makeThumb(bmp: ImageBitmap, max = 240): Promise<string> {
  const k = max / Math.max(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
