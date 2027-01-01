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
