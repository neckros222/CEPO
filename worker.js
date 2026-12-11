export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Si on appelle /api/views, on gère le compteur
    if (url.pathname === "/api/views") {
      const slug = (url.searchParams.get("slug") || "global").trim().slice(0, 120);
      const key = `views:${slug}`;

      const raw = await env.VIEWS_KV.get(key);
      let count = raw ? parseInt(raw, 10) || 0 : 0;

      if (request.method === "POST") {
        count += 1;
        await env.VIEWS_KV.put(key, String(count));
      }

      return new Response(JSON.stringify({ slug, views: count }), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    // Pour tout le reste (ton HTML, CSS, JSON...), on sert le site normalement
    return env.ASSETS.fetch(request);
  },
};