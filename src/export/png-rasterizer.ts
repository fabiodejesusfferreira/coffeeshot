const PNG_SCALE = 3;

/**
 * SVG mestre -> PNG final a 3x, sob demanda. Usa só `OffscreenCanvas`/
 * `createImageBitmap` (disponíveis tanto no service worker quanto em uma
 * página com DOM), nunca `browser.*`/`chrome.*` — pode rodar no background,
 * como a seção 5 da arquitetura prevê.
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

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const bitmap = await createImageBitmap(svgBlob, {
    resizeWidth: targetWidth,
    resizeHeight: targetHeight,
    resizeQuality: 'high',
  });

  const canvas = new OffscreenCanvas(targetWidth, targetHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto 2d indisponível para rasterizar o SVG mestre em PNG');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  return canvas.convertToBlob({ type: 'image/png' });
}
