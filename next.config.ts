import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// host.docker.internal resolves to Docker's private gateway IP (e.g.
// 192.168.65.x) -- next/image's SSRF guard rejects fetching from any
// hostname that resolves to a private IP unless dangerouslyAllowLocalIP is
// set, so local dev via docker-compose needs this recognized as "local"
// too, not just 127.0.0.1/localhost.
const localSupabase =
  !!supabaseUrl &&
  /^https?:\/\/(127\.0\.0\.1|localhost|host\.docker\.internal)(:\d+)?/i.test(supabaseUrl);

const nextConfig: NextConfig = {
  // A standalone build copies only the files node needs to run into
  // .next/standalone, which is what api/../Dockerfile at the repo root
  // stages into a lean production image.
  output: "standalone",
  images: {
    // Only needed when Storage is on a loopback address. Hosted Supabase is public.
    dangerouslyAllowLocalIP: localSupabase,
    remotePatterns: supabaseUrl
      ? [
          {
            protocol: new URL(supabaseUrl).protocol.replace(":", "") as "http" | "https",
            hostname: new URL(supabaseUrl).hostname,
            port: new URL(supabaseUrl).port || undefined,
            pathname: "/storage/v1/object/public/**",
          },
        ]
      : [],
  },
};

export default nextConfig;
