---
inclusion: always
---

# Steering: Coding Conventions

## Prinsip

1. **TypeScript strict di seluruh codebase.**
2. **File kecil dan terfokus.** Satu konsep per file.
3. **Naming konsisten.** Ikuti konvensi di dokumen ini.
4. **Tidak ada kode besar yang sulit direview.** Setiap PR maksimal ~400 LOC diff.
5. **Implementasi bertahap.** Bangun satu feature slice sampai jalan sebelum lanjut.
6. **Error response konsisten.** Semua endpoint pakai shape yang sama.
7. **Validasi di boundary.** Validasi input di Worker saat masuk, validasi output sebelum keluar.

## TypeScript Configuration

Setiap `tsconfig.json` (apps/web, apps/worker, packages/shared) wajib:

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "strictFunctionTypes": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true
  }
}
```

Larangan:
- Tidak boleh `any` (kecuali di test file dengan komentar alasan).
- Tidak boleh `@ts-ignore`. Gunakan `@ts-expect-error` dengan komentar alasan.
- Tidak boleh `!` non-null assertion tanpa jaminan logis yang jelas di komentar.

## Naming Convention

### File

| Tipe | Konvensi | Contoh |
| --- | --- | --- |
| Svelte component | `PascalCase.svelte` | `BoardColumn.svelte`, `InviteModal.svelte` |
| Svelte route | `+page.svelte`, `+layout.svelte` | (SvelteKit convention) |
| TypeScript module | `camelCase.ts` | `permissionService.ts`, `eventBuilder.ts` |
| Worker route file | `camelCase.ts` | `workspaces.ts`, `boards.ts` |
| Types file | `camelCase.ts` or `index.ts` | `card.ts` di `packages/shared/src/types/` |
| SQL migration | `{NNNN}_snake_case.sql` | `0001_init.sql`, `0002_add_labels.sql` |
| Test file | `{name}.test.ts` | `permission.test.ts` |

### Identifier

| Konteks | Konvensi | Contoh |
| --- | --- | --- |
| Variable, function | `camelCase` | `getUserRole`, `isMaster` |
| Class | `PascalCase` | `PermissionService` |
| Type, interface | `PascalCase` | `CardEntity`, `EventEnvelope` |
| Constant (true constant) | `SCREAMING_SNAKE_CASE` | `MAX_UPLOAD_SIZE`, `JWKS_URL` |
| Svelte store | `camelCase` + suffix `Store` opsional | `boardStore`, `authStore` |
| Enum value | `snake_case` (sebagai string) | `'owner'`, `'limited_guest'`, `'card.moved'` |
| DB table | `snake_case_plural` | `cards`, `workspace_members` |
| DB column | `snake_case` | `created_at`, `board_id` |
| Permission key | `entity.action` lowercase | `card.move`, `board.invite_member` |
| Event action | `entity.verb_past_tense` | `card.moved`, `invitation.accepted` |
| URL path | `kebab-case` | `/api/workspace-members`, `/api/accept-invitation` |
| Route segment | `kebab-case` | `/settings/access-control` |

### Folder

- Semua folder `kebab-case` (konsisten dengan URL path).

## Struktur Service / Module

### Worker Service

Setiap service di `apps/worker/src/services/` wajib:
- Export class atau set fungsi dengan interface yang jelas.
- Terima dependencies via constructor/parameter (dependency injection ringan).
- Tidak import dari `apps/web`.

Contoh:

```ts
// apps/worker/src/services/permission.ts
import type { D1Database } from '@cloudflare/workers-types';
import type { PermissionKey, UserContext, BoardResource } from '@new-trello/shared';

export class PermissionService {
  constructor(private readonly db: D1Database) {}

  async check(params: {
    user: UserContext;
    action: PermissionKey;
    boardId?: string;
    workspaceId?: string;
  }): Promise<boolean> {
    // ...
  }
}
```

### Svelte Component

- Satu komponen satu file, max ~250 baris. Jika lebih, pecah.
- Props di-type eksplisit:
  ```svelte
  <script lang="ts">
    export let card: CardEntity;
    export let onMove: (toListId: string, position: string) => void;
  </script>
  ```
- Hindari logic berat di komponen. Pindahkan ke `apps/web/src/lib/*` (stores, services, utils).
- Styling: Tailwind utility classes. Hindari `<style>` block kecuali untuk animation atau style yang sulit di-utility.

## API Response Shape

Semua response Worker mengikuti shape ini:

### Success
```ts
{
  ok: true,
  data: T,
  meta?: {
    server_revision?: number;
    server_time?: number;     // unix millis
  }
}
```

### Error
```ts
{
  ok: false,
  error: {
    code: string,             // e.g. 'permission_denied', 'validation_failed', 'conflict'
    message: string,          // Bahasa Indonesia (user-facing)
    details?: unknown         // zod error list, field-specific messages
  }
}
```

Contoh:

```json
{
  "ok": false,
  "error": {
    "code": "permission_denied",
    "message": "Anda tidak memiliki izin untuk memindahkan kartu ini."
  }
}
```

HTTP status code tetap sesuai semantik (400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 502). Tapi body tetap shape `{ok:false, error:{...}}`.

## Error Handling Pattern

### Worker

```ts
try {
  // ...
} catch (err) {
  if (err instanceof ValidationError) {
    return c.json({ ok: false, error: { code: 'validation_failed', message: '...', details: err.issues } }, 400);
  }
  if (err instanceof PermissionError) {
    return c.json({ ok: false, error: { code: 'permission_denied', message: '...' } }, 403);
  }
  if (err instanceof ConflictError) {
    return c.json({ ok: false, error: { code: 'conflict', message: '...', details: { current_state: err.currentState } } }, 409);
  }
  console.error('[unhandled]', err);
  return c.json({ ok: false, error: { code: 'internal_error', message: 'Terjadi kesalahan di server. Silakan coba lagi sebentar.' } }, 500);
}
```

### Frontend

Semua API call lewat wrapper `apps/web/src/lib/api/client.ts` (Tahap 9) yang:
- Auto-attach `Authorization: Bearer <ID token>`.
- Parse response shape.
- Throw typed error untuk rollback store.
- Handle 401 → redirect ke login.

## Validation (zod)

Di `packages/shared/src/validators/`:

```ts
import { z } from 'zod';

export const MoveCardSchema = z.object({
  mutation_id: z.string().uuid(),
  card_id: z.string().uuid(),
  to_list_id: z.string().uuid(),
  new_position: z.string().min(1).max(100),
  expected_revision: z.number().int().nonnegative(),
});

export type MoveCardInput = z.infer<typeof MoveCardSchema>;
```

Frontend dan Worker import schema yang sama. Frontend pakai untuk pre-validate, Worker pakai untuk hard-validate.

## Testing Convention (Tahap 16)

### Unit Test
- `vitest` untuk Worker service.
- File: `{name}.test.ts` di folder yang sama dengan source.
- Test nama: `describe('PermissionService', () => { it('allows owner to delete board', ...) })`.
- Gunakan `miniflare` untuk test dengan D1 di memory.

### E2E Test
- `@playwright/test` untuk frontend.
- Folder: `apps/web/tests/e2e/`.
- Skenario utama: login, create workspace, invite, accept, drag card.

### Test Scope
- Permission engine: test matriks role × action.
- Activity log: test setiap mutation membuat entry.
- Optimistic UI: test rollback on error.
- Realtime envelope: test dedupe dan apply.

## Commit Convention

Follow **Conventional Commits**:

```
<type>(<scope>): <subject>

<body optional>

<footer optional>
```

Types:
- `feat`: fitur baru.
- `fix`: bug fix.
- `refactor`: perubahan kode tanpa ubah behavior.
- `docs`: hanya dokumentasi.
- `chore`: build, config, dependency.
- `test`: tambah/ubah test.
- `style`: formatting, lint.
- `perf`: optimasi performa.
- `security`: fix keamanan.

Scope opsional, typically: `web`, `worker`, `shared`, `migrations`, `steering`.

Contoh:
- `feat(worker): add board invitation endpoint`
- `fix(web): rollback card position on 409`
- `docs(steering): clarify board-level override priority`
- `chore(tahap-2): bootstrap kiro steering files`

## Code Style (Formatter)

- Indent: **2 spaces**.
- Quote: **single** untuk TS/JS, **double** untuk HTML attribute.
- Trailing comma: **always multi-line**.
- Semicolon: **always**.
- Line width: **100** karakter (soft limit).
- Import order:
  1. Type imports terpisah (`import type { ... } from '...'`).
  2. External packages.
  3. `@new-trello/shared` atau alias.
  4. Relative imports.
- Sort import: alfabet dalam grup.

Tooling: **Prettier** + **ESLint** (dikonfigurasi pada Tahap 3+).

## Larangan Kode Besar

1. **Jangan bundle 10 fitur dalam satu PR.** Satu PR = satu feature slice kecil.
2. **Jangan tambah 1000+ LOC dalam satu file.** Pecah ke module.
3. **Jangan generate kode dari AI tanpa review line-by-line.** Setiap file harus dimengerti.
4. **Jangan copy-paste boilerplate besar.** Ekstrak ke helper.

## Implementasi Kecil dan Bertahap

1. Buat schema/type dulu (`packages/shared`).
2. Buat DB migration (jika perlu).
3. Buat service di Worker.
4. Buat route Worker + validator.
5. Buat test (unit untuk permission, manual untuk UI dulu).
6. Buat API wrapper frontend.
7. Buat komponen UI.
8. Buat store + optimistic flow.
9. Test end-to-end manual.
10. Commit, lanjut feature berikutnya.

## Dependency Rules

- Sebelum `npm install <package>`: cek checklist di `tech-stack.md`.
- Version **exact** untuk package baru (`"foo": "1.2.3"`), bukan `^` atau `~`.
- Lock file di-commit.
- Update dependency hanya di tahap maintenance (Tahap 16+), bukan di tengah feature.

## Komentar

- Komentar untuk **kenapa**, bukan **apa**. Kode bagus jelaskan apa sendiri.
- JSDoc untuk public API (export function/class yang dipakai lintas module).
- Komentar boleh Bahasa Inggris untuk developer; tidak perlu Bahasa Indonesia kecuali konteks bisnis khusus.
- `TODO:` selalu dengan nomor tahap: `// TODO(Tahap 14): integrate ImageKit fallback`.
