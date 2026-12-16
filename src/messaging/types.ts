export type CaptureMode = 'element' | 'viewport' | 'fullpage';
export type ExportFormat = 'svg' | 'png';
export type ExportAction = 'copy' | 'download';

interface BaseMessage {
  v: 1;
}

/** popup (mode-picker) -> background: usuário escolheu um modo no popup. */
export interface StartCaptureMessage extends BaseMessage {
  type: 'start-capture';
  mode: CaptureMode;
}

/** background -> content script: entrar em modo de seleção (sem elemento pré-marcado). */
export interface EnterSelectionModeMessage extends BaseMessage {
  type: 'enter-selection-mode';
}

/** background -> content script (origem: menu de contexto): capturar o elemento que estava sob o cursor. */
export interface CaptureMarkedElementMessage extends BaseMessage {
  type: 'capture-marked-element';
}

/** background -> content script: capturar a área visível (viewport). */
export interface CaptureViewportMessage extends BaseMessage {
  type: 'capture-viewport';
}

/** background -> content script: iniciar captura de página inteira (scroll + stitch). */
export interface CaptureFullpageMessage extends BaseMessage {
  type: 'capture-fullpage';
}

/** content script -> background: pede 1 frame (tabs.captureVisibleTab) durante o scroll+stitch. */
export interface CaptureFrameMessage extends BaseMessage {
  type: 'capture-frame';
}

/** content script -> background: resultado bruto da captura (subtree serializada ou frames p/ stitch). */
export interface CaptureResultMessage extends BaseMessage {
  type: 'capture-result';
  payload: unknown;
}

/** background -> popup (result-panel): SVG mestre pronto para exibição. */
export interface MasterSvgReadyMessage extends BaseMessage {
  type: 'master-svg-ready';
  svg: string;
  width: number;
  height: number;
}

/** popup (result-panel) -> background: comando de formato x ação (4 combinações). */
export interface ExportRequestMessage extends BaseMessage {
  type: 'export-request';
  format: ExportFormat;
  action: ExportAction;
}

/**
 * background -> popup (result-panel): dados finais prontos para a ação "copiar".
 * O service worker não tem Clipboard API (exige documento focado), então o
 * background resolve o formato (SVG direto / PNG via png-rasterizer) e manda
 * o conteúdo pronto para o result-panel efetivar a cópia.
 */
export interface ExportCopyReadyMessage extends BaseMessage {
  type: 'export-copy-ready';
  format: ExportFormat;
  /** Texto do SVG mestre (format 'svg') ou PNG em base64 sem prefixo data URL (format 'png'). */
  data: string;
}

export type CoffeeShotMessage =
  | StartCaptureMessage
  | EnterSelectionModeMessage
  | CaptureMarkedElementMessage
  | CaptureViewportMessage
  | CaptureFullpageMessage
  | CaptureFrameMessage
  | CaptureResultMessage
  | MasterSvgReadyMessage
  | ExportRequestMessage
  | ExportCopyReadyMessage;
