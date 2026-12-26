import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import { componentTagger } from "@leadconnector/vibe-tagger";

export default defineConfig(({ mode }) => ({
  define: {
    // Baked-in build timestamp for the user-visible build stamp (buildInfo).
    __FB_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    host: "::",
    port: 8080,
    allowedHosts: [".modal.host"],
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger({ tailwindConfig: true }),
    // ── PWA: installability + background updates + push ──
    // - Custom SW (injectManifest): precache + skipWaiting/clientsClaim +
    //   push/click/badge handlers live in src/sw.ts. generateSW cannot
    //   carry custom push code, hence the strategy.
    // - skipWaiting here mirrors registerType autoUpdate: new builds
    //   activate immediately; the PAGE reload stays owned by usePWAUpdate
    //   (silent, deferred during check-in video playback and post
    //   creation). Neither the plugin nor the SW may reload clients.
    // - injectRegister "script": plain registration only, same reason.
    // - manifest:false: we ship our own static public/pwa-manifest.json.
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      injectRegister: "script",
      manifest: false,
      // App shell bundle is ~2.2 MB (pre-code-split); allow precaching it.
      injectManifest: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    // Post-3.5 app shell = ~579 kB raw / ~183 kB gzip (was one 2.5 MB
    // raw / 702 kB gzip monolith). The remaining raw size is app code +
    // shared dashboard deps (e.g. recharts) that every dashboard entry
    // needs — further splitting is a Phase 6 refinement call, not plan
    // scope. Limit raised so the build log reflects reality instead of
    // warning on a healthy chunk.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // ── Plan 3.5 (bundle split) — vendor grouping ──
        // Route-level lazy pages already split the app code; this pulls the
        // heaviest shared libraries out of the app-shell chunk so it stays
        // under Vite's size warning and free-tier users download only what
        // they use. No behavior change — these are static assets like any
        // other chunk (the PWA precaches them all).
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@supabase") || id.includes("supabase-js")) return "vendor-supabase";
          if (id.includes("framer-motion") || id.includes("/motion/")) return "vendor-motion";
          if (id.includes("i18next")) return "vendor-i18n";
          if (id.includes("@tanstack") || id.includes("react-router")) return "vendor-data";
          if (id.includes("@radix-ui")) return "vendor-radix";
          return undefined;
        },
      },
    },
  },
}));