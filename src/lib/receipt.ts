/**
 * Foto do recibo de pagamento: reduz para JPEG e confere, no proprio aparelho, se esta nitida o bastante para
 * ler o valor. Roda so no navegador (usa canvas). As regras do banco aceitam ate 1.500.000 caracteres por foto.
 */

const MAX_SIDE = 1280;
const ANALYSIS_SIDE = 640;
const MAX_CHARS = 1_200_000;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

/** Lado menor da foto original abaixo disso = resolucao baixa demais para ler o texto. */
export const MIN_SIDE = 640;
/** Variancia do Laplaciano (foco): abaixo disso a foto esta borrada. */
export const MIN_SHARPNESS = 30;
export const MIN_BRIGHTNESS = 50;
/** Desvio-padrao da luminosidade: abaixo disso nao ha texto/contraste visivel. */
export const MIN_CONTRAST = 14;

export interface ReceiptAnalysis {
  /** JPEG reduzido em data URL (vazio se a imagem nem abriu). */
  dataUrl: string;
  width: number;
  height: number;
  sharpness: number;
  /** Vazio = foto aprovada. */
  problems: string[];
}

interface Quality {
  brightness: number;
  contrast: number;
  sharpness: number;
}

/** Luminosidade media, contraste e nitidez (variancia do Laplaciano) de uma imagem em tons de cinza. */
export function measureQuality(rgba: Uint8ClampedArray, width: number, height: number): Quality {
  const count = width * height;
  const gray = new Float32Array(count);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const value = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    gray[i] = value;
    sum += value;
  }
  const brightness = sum / count;
  let squares = 0;
  for (let i = 0; i < count; i++) squares += (gray[i] - brightness) ** 2;
  const contrast = Math.sqrt(squares / count);

  let lapSum = 0;
  let lapSquares = 0;
  let samples = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const laplacian = gray[i - width] + gray[i + width] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
      lapSum += laplacian;
      lapSquares += laplacian * laplacian;
      samples++;
    }
  }
  const mean = samples ? lapSum / samples : 0;
  return { brightness, contrast, sharpness: samples ? lapSquares / samples - mean * mean : 0 };
}

/** Mensagens (em portugues) dos problemas encontrados; lista vazia = foto aprovada. */
export function receiptProblems(shortSide: number, quality: Quality): string[] {
  const problems: string[] = [];
  if (shortSide < MIN_SIDE) problems.push("A foto está com resolução baixa. Aproxime o celular do recibo e tire de novo.");
  if (quality.brightness < MIN_BRIGHTNESS) problems.push("A foto está escura. Tire em um lugar com mais luz.");
  else if (quality.contrast < MIN_CONTRAST) problems.push("Não deu para enxergar o texto do recibo. Enquadre o recibo inteiro e tire de novo.");
  else if (quality.sharpness < MIN_SHARPNESS) problems.push("A foto está borrada (fora de foco). Toque na tela para focar no recibo e tire de novo.");
  return problems;
}

async function openImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Cai para o <img> (alguns navegadores nao abrem certos formatos pelo createImageBitmap).
    }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    image.src = url;
  });
  return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
}

function render(source: CanvasImageSource, width: number, height: number, side: number) {
  const scale = Math.min(1, side / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Seu navegador não conseguiu processar a imagem.");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

export async function analyzeReceipt(file: File): Promise<ReceiptAnalysis> {
  const failed = (message: string): ReceiptAnalysis => ({ dataUrl: "", width: 0, height: 0, sharpness: 0, problems: [message] });
  if (!file.type.startsWith("image/")) return failed("Envie uma foto (imagem) do recibo.");
  if (file.size > MAX_FILE_BYTES) return failed("O arquivo é grande demais. Tire a foto direto pela câmera.");

  let opened: Awaited<ReturnType<typeof openImage>>;
  try {
    opened = await openImage(file);
  } catch {
    return failed("Não foi possível abrir a foto. Tente tirar de novo.");
  }
  try {
    const { source, width, height } = opened;
    const small = render(source, width, height, ANALYSIS_SIDE);
    const pixels = small.context.getImageData(0, 0, small.canvas.width, small.canvas.height);
    const quality = measureQuality(pixels.data, small.canvas.width, small.canvas.height);
    const problems = receiptProblems(Math.min(width, height), quality);

    const full = render(source, width, height, MAX_SIDE);
    let jpegQuality = 0.8;
    let dataUrl = full.canvas.toDataURL("image/jpeg", jpegQuality);
    while (dataUrl.length > MAX_CHARS && jpegQuality > 0.45) {
      jpegQuality -= 0.08;
      dataUrl = full.canvas.toDataURL("image/jpeg", jpegQuality);
    }
    if (dataUrl.length > MAX_CHARS) problems.push("A foto ficou grande demais. Tire de novo, mais perto do recibo.");
    return { dataUrl, width: full.canvas.width, height: full.canvas.height, sharpness: quality.sharpness, problems };
  } finally {
    opened.release();
  }
}
