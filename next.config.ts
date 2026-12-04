import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      // affirmations2027.vercel.app is the affirmations experience's own short
      // address: its bare root shows the experience, not the sandbox home.
      // Every other host keeps / redirecting to /sandbox.
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: "affirmations2027.vercel.app" }],
          destination: "/experiments/affirmations/experience",
        },
      ],
    };
  },
};

export default nextConfig;
