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

/**
 * Foto comum (ex.: a que acompanha o termo de consentimento): reduz para no maximo `maxSide` pixels no maior lado, mantendo a
 * proporcao, e comprime em JPEG. Respeita a rotacao da camera do celular.
 */
export async function toPhotoDataUrl(file: Blob, maxSide = 960, quality = 0.72): Promise<string> {
  let width: number;
  let height: number;
  let draw: CanvasImageSource;
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => createImageBitmap(file));
    [width, height, draw] = [bitmap.width, bitmap.height, bitmap];
  } else {
    const url = URL.createObjectURL(file);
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
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu processar a imagem.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(draw, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
