/** Log de depuração: vira no-op em build de produção (`import.meta.env.DEV`). */
export const debugLog: (...args: unknown[]) => void = import.meta.env.DEV
  ? (...args) => console.log(...args)
  : () => {};
