import type { Env } from "./env";

export { Room } from "./room";

const notFound = () => Response.json({ error: "not_found" }, { status: 404 });

function randomCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 部屋を作る: 空いている4桁の番号を選ぶ
    if (url.pathname === "/api/rooms" && request.method === "POST") {
      for (let i = 0; i < 10; i++) {
        const code = randomCode();
        const res = await env.ROOM.get(env.ROOM.idFromName(code)).fetch("https://room/claim");
        const { free } = await res.json<{ free: boolean }>();
        if (free) return Response.json({ code }, { status: 201 });
      }
      return Response.json({ error: "busy" }, { status: 503 });
    }

    // 部屋があるかを尋ねる / 部屋につなぐ
    const m = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
    if (m && request.method === "GET") {
      if (!/^\d{4}$/.test(m[1])) return notFound();
      const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
      return m[2] ? stub.fetch(request) : stub.fetch("https://room/exists");
    }

    if (url.pathname.startsWith("/api/")) return notFound();
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
