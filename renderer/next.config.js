/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  distDir: "../app",
  // Export every route as its own folder (e.g. dashboard/index.html) so that
  // electron-serve can resolve a deep route on a full page reload. Without this
  // a reload of /dashboard falls back to the root index.html (the Welcome
  // screen). With it, the Refresh button reloads the current page in place.
  trailingSlash: true,
  reactCompiler: true
};

module.exports = nextConfig;