/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_BRAND_DOMAIN?: string;
  readonly VITE_SMZ_FULL_NAME?: string;
  readonly VITE_SMZ_INN?: string;
  readonly VITE_SMZ_OGRN?: string;
  readonly VITE_SMZ_EMAIL?: string;
  readonly VITE_SMZ_PHONE?: string;
  readonly VITE_YANDEX_METRIKA_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
