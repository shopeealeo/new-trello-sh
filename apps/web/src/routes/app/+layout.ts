// apps/web/src/routes/app/+layout.ts
//
// Protected layout: dipaksa client-only karena butuh Firebase Auth + sesi.
export const ssr = false;
export const prerender = false;
export const csr = true;
