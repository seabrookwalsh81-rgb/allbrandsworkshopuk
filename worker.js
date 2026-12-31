// Cloudflare Worker: serves static assets and small same-origin API routes.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/catcar-test") {
      const target = "https://www.catcar.info/totalcatalog/?st=20&l=YnJhbmRfaWQ9PTUwNA%3D%3D&lang=en";
      try {
        const res = await fetch(target, {
          headers: {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
            "referer": "https://www.catcar.info/totalcatalog/?lang=en",
            "accept": "text/html,application/xhtml+xml",
          },
        });
        const text = await res.text();
        return Response.json({ ok: res.ok, status: res.status, length: text.length, sample: text.slice(0, 200) });
      } catch (err) {
        return Response.json({ ok: false, error: String(err && err.message || err) }, { status: 502 });
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};
