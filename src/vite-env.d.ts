/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_GOOGLE_REDIRECT_URI?: string
  readonly VITE_GOOGLE_CALENDAR_SCOPE?: string
  readonly VITE_OUTLOOK_CLIENT_ID?: string
  readonly VITE_OUTLOOK_TENANT_ID?: string
  readonly VITE_OUTLOOK_REDIRECT_URI?: string
  readonly VITE_OUTLOOK_CALENDAR_SCOPE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
