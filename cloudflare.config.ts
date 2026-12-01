// Cloudflare Workers static-assets configuration for `cf deploy ./dist/cloudflare-site --force`
// See https://developers.cloudflare.com/cf/projects/cloudflare-config/
export default {
  accountId: "de3f76b7ac483ee34d75f5390142ea95",
  worker: {
    name: "questmark",
    compatibilityDate: "2026-11-01",
  },
};
