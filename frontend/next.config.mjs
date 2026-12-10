/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // STATIC_EXPORT=1 produces a fully static build (out/) for static hosting
  // previews. Leave unset for normal SSR/Node deployments (Vercel, next start).
  ...(process.env.STATIC_EXPORT
    ? { output: "export", images: { unoptimized: true } }
    : {
        images: {
          remotePatterns: [
            { protocol: "https", hostname: "**" },
            { protocol: "http", hostname: "localhost" },
          ],
        },
      }),
};

export default nextConfig;
