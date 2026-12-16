const PNG_SCALE = 3;

/**
 * SVG mestre -> PNG final a 3x, sob demanda. Precisa de DOM (`Image` +
 * `<canvas>`): `createImageBitmap` não decodifica Blob SVG em service worker
 * (Chromium falha com "The source image could not be decoded"), então isto
 * roda no popup/página de resultado, nunca no background.
 *
 * `width`/`height` são o tamanho lógico do SVG mestre (o mesmo usado nos
 * atributos width/height do <svg>); o PNG final sai em `width*3` x `height*3`.
 */
export async function rasterizeSvgToPng3x(
  svg: string,
  width: number,
  height: number,
): Promise<Blob> {
  const targetWidth = Math.round(width * PNG_SCALE);
  const targetHeight = Math.round(height * PNG_SCALE);

  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.width = targetWidth;
    img.height = targetHeight;
    img.src = url;
    await img.decode();

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2d indisponível para rasterizar o SVG mestre em PNG');
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob falhou'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
