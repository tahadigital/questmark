// Questmark Cloudflare deployment configuration
// Primary Clean URL: https://questmark.pages.dev (Pages project: questmark)
// Backup Worker URL: https://questmark.mavie.workers.dev (Worker: questmark)
// Developer: Taha Yasin Altaş (tahayasinaltas25@gmail.com)
export default {
  accountId: "de3f76b7ac483ee34d75f5390142ea95",
  canonicalUrl: "https://questmark.pages.dev",
  pages: {
    projectName: "questmark",
    productionBranch: "main",
    compatibilityDate: "2026-11-01",
  },
  worker: {
    name: "questmark",
    main: "cloudflare/worker.js",
    compatibilityDate: "2026-11-01",
  },
  bindings: {
    d1: {
      binding: "DB",
      databaseName: "questmark-community",
      databaseId: "f19f9c8c-4fc8-4b6f-9eef-ffd37e127662",
    },
    kv: {
      binding: "FILES",
      title: "questmark-community-files",
      namespaceId: "40d160dc083e49c5b7b7c5af1c9e5c6b",
    },
  },
};
