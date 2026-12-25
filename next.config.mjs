/** @type {import('next').NextConfig} */

const testDistDir = process.env.ADMIN_E2E_NEXT_DIST_DIR;
if (testDistDir && !/^\.next-admin-e2e-[A-Za-z0-9]{6}$/.test(testDistDir)) {
  throw new Error("Invalid isolated admin test output directory");
}

const bucketUrl = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_LIARA_BUCKET_URL);
  } catch {
    return undefined;
  }
})();
const bucketHostname = bucketUrl?.hostname;
const localTestBucket = bucketUrl?.pathname.match(
  /^\/(farabak-admin-test-[a-z0-9]+-[a-z0-9]{1,12})$/
)?.[1];

const allowedHostnames = [
  process.env.NODE_ENV === "development" && "localhost",
  "s3.farabak.net",
  bucketHostname,
  // Add other production domains here
].filter(Boolean);
const localTestStoragePattern =
  testDistDir &&
  process.env.ADMIN_E2E_S3_PATH_STYLE === "1" &&
  bucketUrl?.protocol === "http:" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(bucketUrl.hostname) &&
  bucketUrl.port &&
  !bucketUrl.username &&
  !bucketUrl.password &&
  !bucketUrl.search &&
  !bucketUrl.hash &&
  localTestBucket
    ? {
        protocol: "http",
        hostname: bucketUrl.hostname,
        port: bucketUrl.port,
        pathname: `/${localTestBucket}/**`,
        search: "",
      }
    : undefined;
const allowLocalTestImages =
  process.env.NODE_ENV === "development" && Boolean(localTestStoragePattern);
const remotePatterns = testDistDir
  ? localTestStoragePattern
    ? [localTestStoragePattern]
    : []
  : allowedHostnames.map((hostname) => ({
      protocol: "https",
      hostname,
      port: "",
      pathname: "/**",
    }));

const nextConfig = {
  ...(testDistDir ? { distDir: testDistDir } : {}),
  // jsdom reads browser/default-stylesheet.css at runtime. Keeping the
  // isomorphic sanitizer external avoids bundling that file-relative lookup
  // into a server chunk where the asset path is no longer valid.
  serverExternalPackages: ["isomorphic-dompurify", "jsdom"],
  // The framework defaults to a 50 MB in-process cache. Keep a bounded hot
  // cache, but leave headroom for React rendering, Prisma, Sharp, and Node.
  cacheMaxMemorySize: 16 * 1024 * 1024,
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Keep the default HTML-limited agents and explicit search/retrieval clients:
  // consumers without a DOM must receive canonical metadata in the initial head.
  htmlLimitedBots:
    /[\w-]+-Google|Google-[\w-]+|Googlebot|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|OAI-SearchBot|ChatGPT-User|GPTBot|PerplexityBot|Perplexity-User|ClaudeBot|Claude-SearchBot|Claude-User/i,
  // output: "standalone",
  // reactStrictMode: false, // Disable React Strict Mode
  images: {
    // The guarded admin E2E server must optimize images from its owned loopback S3 shim.
    dangerouslyAllowLocalIP: allowLocalTestImages,
    maximumRedirects: testDistDir ? 0 : undefined,
    remotePatterns,
    // These origins already store WebP derivatives. Avoid the slower first-hit
    // AVIF encode on the small production container; WebP remains broadly supported.
    formats: ["image/webp"],
    deviceSizes: [375, 485, 640, 768, 1024, 1280, 1440, 1536, 1920, 2048],
    imageSizes: [32, 48, 64, 96, 128, 256, 384],
    qualities: [50, 75, 90, 100],
  },
  // Performance optimizations
  experimental: {
    // This app has a large route graph (including many admin/API bundles).
    // Loading every route module at boot consumes most of a small container's
    // memory before it has served a single request. Load routes on demand.
    preloadEntriesOnStart: false,
    // Build workers share an eight-connection database pool. Limit parallel
    // catalog prerenders so the sitemap and page queries do not exhaust it.
    cpus: 2,
    staticGenerationMaxConcurrency: 2,
  },
  // Turbopack configuration (now stable)
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
  // Enable compression
  compress: true,
  // Content negotiation cache-safety: declare Accept so CDNs never serve
  // a cached HTML variant to an agent asking for text/markdown (or vice versa)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Vary", value: "Accept" }],
      },
    ];
  },
  // Enable static optimization
  trailingSlash: false,
  // Optimize for production
  productionBrowserSourceMaps: false,
};

export default nextConfig;
