/** @wasm-zoo/qpdf ships no TypeScript declarations. */
declare module "@wasm-zoo/qpdf" {
  export function load(options?: Record<string, unknown>): Promise<{
    exec: (
      args: string[],
      opts: {
        files: Array<{ name: string; data: Uint8Array }>;
        outputs: string[];
      },
    ) => Promise<{ files: Array<{ name: string; data: Uint8Array }> }>;
    dispose?: () => void;
  }>;
  export const API_VERSION: string;
  export const isSupported: boolean;
}
