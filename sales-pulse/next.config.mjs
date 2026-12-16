import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output is what Snowflake App Runtime runs.
  output: "standalone",
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  // Load the Snowflake drivers from node_modules at runtime.
  serverExternalPackages: ["@snowflake/sar-sdk", "snowflake-sdk"],
};

export default nextConfig;
