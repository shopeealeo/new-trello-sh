// apps/web/src/routes/+layout.ts
//
// Frontend ini murni SPA setelah login — seluruh data sensitif dimuat oleh
// Worker via Bearer token yang hanya ada di browser. Matikan SSR supaya kita
// tidak menyetel Firebase Auth client di server.

export const ssr = false;
export const prerender = false;
export const csr = true;
