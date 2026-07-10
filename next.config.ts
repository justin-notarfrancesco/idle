import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components: caching is opted into per function/component with
  // "use cache" + cacheLife (lib/rates relies on this for its 6h SWR cache).
  cacheComponents: true,
};

export default nextConfig;
