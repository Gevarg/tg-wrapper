// Ensures WebWorker tsconfig has a valid compilation unit before worker sources are added,
// and defines WebWorker-safe ImportMetaEnv typing without pulling in vite/client DOM types.
interface ImportMetaEnv {
  readonly VITE_BRAND_DOMAIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
