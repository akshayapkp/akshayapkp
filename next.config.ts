import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Staff-only Resume Builder files are served by authenticated routes.
  outputFileTracingIncludes: {
    "/api/resume-builder/app": ["./private/resume-builder/**/*"],
    "/api/resume-builder/assets/*": ["./private/resume-builder/**/*"],
  },
};

export default nextConfig;
