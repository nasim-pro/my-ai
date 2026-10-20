/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // unpdf ships a serverless PDF.js build; let Node load it instead of bundling it
  serverExternalPackages: ["unpdf"],
};

export default nextConfig;
