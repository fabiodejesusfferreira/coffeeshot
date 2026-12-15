import { browser } from 'wxt/browser';

export interface ViewportMetadata {
  width: number;
  height: number;
  devicePixelRatio: number;
}

export interface ViewportCaptureResult extends ViewportMetadata {
  /** Bitmap bruto da área visível, em PNG (data URL). Ainda não passou pelo export-pipeline. */
  dataUrl: string;
}

/**
 * Checkpoint 4: devolve só o bitmap bruto da área visível via
 * `tabs.captureVisibleTab` (API só existe no background). O export-pipeline
 * (SVG mestre / raster 3x) entra no checkpoint 5.
 */
export async function captureViewport(
  windowId: number,
  metadata: ViewportMetadata,
): Promise<ViewportCaptureResult> {
  const dataUrl = await browser.tabs.captureVisibleTab(windowId, { format: 'png' });
  return { ...metadata, dataUrl };
}
