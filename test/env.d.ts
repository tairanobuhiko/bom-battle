declare namespace Cloudflare {
  interface Env {
    ROOM: DurableObjectNamespace<import("../src/server/room").Room>;
    ASSETS: Fetcher;
  }
}

declare module "*?raw" {
  const text: string;
  export default text;
}

/** Vite の import.meta.glob（テストで public のファイルの一覧を取るのに使う） */
interface ImportMeta {
  glob(pattern: string): Record<string, () => Promise<unknown>>;
}
