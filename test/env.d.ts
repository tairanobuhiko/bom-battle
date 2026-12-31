declare namespace Cloudflare {
  interface Env {
    ROOM: DurableObjectNamespace<import("../src/server/room").Room>;
    ASSETS: Fetcher;
  }
}
