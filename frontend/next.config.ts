import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lean container image for the reference Docker deployment.
  output: "standalone",
};

export default nextConfig;
