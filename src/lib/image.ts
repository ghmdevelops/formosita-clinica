/**
 * Foto de perfil: recorta o centro em quadrado, reduz e comprime em JPEG (poucos KB, cabe no banco sem Storage).
 * Aceita um arquivo (galeria/camera do celular) ou um quadro de video (camera do computador).
 */
export async function toAvatarDataUrl(source: Blob | HTMLVideoElement, size = 192, quality = 0.82): Promise<string> {
  let width: number;
  let height: number;
  let draw: CanvasImageSource;
  if (source instanceof HTMLVideoElement) {
    [width, height, draw] = [source.videoWidth, source.videoHeight, source];
  } else if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(source);
    [width, height, draw] = [bitmap.width, bitmap.height, bitmap];
  } else {
    const url = URL.createObjectURL(source);
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
      element.src = url;
    });
    URL.revokeObjectURL(url);
    [width, height, draw] = [image.naturalWidth, image.naturalHeight, image];
  }
  if (!width || !height) throw new Error("Imagem inválida.");
  const side = Math.min(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu processar a imagem.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.drawImage(draw, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", quality);
}
