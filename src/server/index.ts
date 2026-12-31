// 仮の入口。部屋サーバーは Task 7 で足す
export default {
  async fetch(): Promise<Response> {
    return new Response("not found", { status: 404 });
  },
};
