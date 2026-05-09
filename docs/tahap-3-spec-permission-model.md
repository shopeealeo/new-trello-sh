# Spec Tahap 3 — Permission Model

> Dokumen ini adalah spesifikasi produk dan teknis untuk **model permission** New Trello. Semua aksi yang bisa dilakukan user di aplikasi ditentukan oleh model ini.
> Tidak ada kode permission engine, migration, API, atau UI yang dibangun di Tahap 3. Spec ini adalah dasar untuk Tahap 4 (schema), Tahap 6 (permission engine), dan Tahap 7/8 (API).

---

## 1. Ringkasan

Permission model adalah sistem yang menentukan:

- **Siapa** boleh melihat apa.
- **Siapa** boleh melakukan aksi apa.
- Dalam **ruang kerja** apa.
- Pada **papan** apa.
- Terhadap **kartu / daftar / komentar / lampiran** apa.

**Tempat pengecekan utama: Cloudflare Worker.**

Frontend **hanya menyembunyikan tombol sebagai UX hint**, tidak pernah dijadikan satu-satunya gerbang. Endpoint mutation Worker wajib menjalankan `permissionService.check()` sebelum menyentuh D1.

---

## 2. Prinsip Utama

1. **Deny by default.** Jika tidak ada izin eksplisit, aksi ditolak.
2. **Owner always allowed dalam workspace miliknya.** Role `owner` di `workspace_members` untuk workspace X selalu boleh semua aksi di workspace X (kecuali aksi platform-level seperti `system.master.*`).
3. **Most specific permission wins.** Permission yang dievaluasi di level lebih spesifik (board) mengalahkan yang lebih umum (workspace).
4. **Explicit deny overrides allow.** Jika ada override `deny` di `board_permission_overrides` atau `board_members.permissions_json`, itu menang meski role default mengizinkan.
5. **Board-level permission bisa override workspace role.** User workspace `admin` bisa di-demote untuk board tertentu menjadi read-only.
6. **User board-only (`limited_guest` + `assigned_boards_only`) tidak bisa melihat board lain.** Filter di Worker saat list.
7. **Permission change wajib masuk `activity_logs`.** Role change, override add/remove, access_scope change — semuanya audited.
8. **Semua mutation wajib cek permission.** Tidak ada endpoint mutation yang skip permission check.
9. **Tidak boleh percaya frontend.** Frontend boleh kirim `can_*` flags untuk UX; Worker validasi ulang.
10. **Access check harus cepat dan bisa di-cache secara aman.** User context + membership bisa di-cache maksimal 60 detik per request lifecycle; override tidak di-cache lintas request (selalu fresh dari DB dalam transaksi yang sama dengan mutation).

---

## 3. Role Workspace

Role tersimpan di `workspace_members.role`.

### 3.1 `owner`
- **Tujuan**: pemilik workspace, biasanya master yang membuatnya.
- **Kemampuan umum**: full control di workspace (manage member, board, permission, export, archive, delete).
- **Batasan**:
  - Hanya berlaku di workspace yang dia `owner`, tidak otomatis di workspace lain.
  - Workspace harus selalu punya minimal 1 owner aktif; transfer kepemilikan wajib sebelum owner terakhir keluar.
- **Contoh**: master account yang baru membuat workspace; admin yang di-promote menjadi owner.

### 3.2 `admin`
- **Tujuan**: pengelola operasional workspace.
- **Kemampuan umum**: invite member, manage member (kecuali owner), membuat board, melihat semua data workspace.
- **Batasan**:
  - Tidak bisa menghapus owner.
  - Tidak bisa delete workspace.
  - Tidak bisa transfer ownership.
- **Contoh**: operasional HR/ops yang mengatur akses anggota.

### 3.3 `manager`
- **Tujuan**: pengelola proyek tertentu, biasanya Project Manager.
- **Kemampuan umum**: mengelola board yang dia punya akses, invite member ke board, manage list/card.
- **Batasan**:
  - Tidak otomatis manage seluruh member workspace.
  - Tidak bisa delete workspace/board tanpa permission eksplisit.
- **Contoh**: PM yang menjalankan proyek spesifik.

### 3.4 `member`
- **Tujuan**: anggota standar yang kontribusi aktif.
- **Kemampuan umum**: CRUD card di board yang dia punya akses, comment, upload attachment, assign diri sendiri.
- **Batasan**:
  - Tidak bisa invite member.
  - Tidak bisa manage role.
  - Tidak bisa delete card (kecuali card milik sendiri dan diberi izin).
- **Contoh**: developer, designer, writer tim internal.

### 3.5 `viewer`
- **Tujuan**: pembaca, stakeholder.
- **Kemampuan umum**: read-only semua data yang dia punya akses.
- **Batasan**: tidak ada mutation.
- **Contoh**: manajer senior yang observasi progress tanpa mengubah apa pun.

### 3.6 `limited_guest`
- **Tujuan**: user eksternal/klien yang diundang lewat **board invitation**.
- **Kemampuan umum**: akses hanya ke board yang eksplisit di-grant di `board_members`.
- **Batasan**:
  - `access_scope` **selalu** `assigned_boards_only`.
  - Tidak bisa melihat daftar board workspace.
  - Tidak bisa melihat daftar member workspace.
  - Tidak bisa melihat settings workspace.
  - Permission dalam board mengikuti role board (bukan role workspace `limited_guest`).
- **Contoh**: klien eksternal yang hanya perlu review satu board proyeknya; kontraktor freelance.

---

## 4. Role Board

Role tersimpan di `board_members.role`.

### 4.1 `board_admin`
- **Tujuan**: pengelola utama papan.
- **Kemampuan umum**: invite board member, manage role board, manage permission override, edit board settings, archive/restore.
- **Batasan**: tidak bisa delete workspace atau ganti role workspace.
- **Contoh**: Product Owner suatu board.

### 4.2 `manager` (board-level)
- **Tujuan**: pengelola pekerjaan di board.
- **Kemampuan umum**: move/edit card & list, archive card/list, assign member, manage label/due date.
- **Batasan**: tidak bisa invite member baru ke board (kecuali permission override eksplisit).
- **Contoh**: lead tim yang mengatur Kanban harian.

### 4.3 `editor`
- **Tujuan**: kontributor aktif.
- **Kemampuan umum**: create/update card, comment, upload attachment.
- **Batasan**: tidak manage member, tidak manage role, tidak delete card.
- **Contoh**: developer yang kerja di board.

### 4.4 `commenter`
- **Tujuan**: reviewer/stakeholder yang bisa memberi feedback.
- **Kemampuan umum**: view + comment + view activity.
- **Batasan**: tidak create/update card/list, tidak upload attachment.
- **Contoh**: klien yang review mockup dan kasih komentar.

### 4.5 `viewer` (board-level)
- **Tujuan**: read-only board.
- **Kemampuan umum**: view board, card, comment, activity.
- **Batasan**: tidak ada mutation.
- **Contoh**: stakeholder pasif yang monitor progress.

### 4.6 `external_client`
- **Tujuan**: akses terbatas khusus untuk klien eksternal.
- **Kemampuan umum**: view + comment terbatas.
- **Batasan**:
  - Tidak melihat internal audit sensitif (misal activity log yang menyertakan `ip_address`, `user_agent`).
  - Tidak melihat member list workspace.
  - Tidak bisa download export.
- **Contoh**: klien akhir yang lihat hanya kartu/komentar untuk approval.

---

## 5. Permission Keys

Format: `{resource}.{action}`. Semua key lowercase, snake_case untuk verb jika >1 kata.

### 5.1 Workspace
- `workspace.view`
- `workspace.update`
- `workspace.delete`
- `workspace.invite_member`
- `workspace.remove_member`
- `workspace.manage_roles`
- `workspace.create_board`
- `workspace.view_all_boards`
- `workspace.view_audit_log`
- `workspace.export`

### 5.2 Board
- `board.view`
- `board.update`
- `board.archive`
- `board.restore`
- `board.delete`
- `board.invite_member`
- `board.manage_roles`
- `board.view_activity`
- `board.export`

### 5.3 List
- `list.create`
- `list.update`
- `list.move`
- `list.archive`
- `list.restore`
- `list.delete`

### 5.4 Card
- `card.view`
- `card.create`
- `card.update`
- `card.move`
- `card.archive`
- `card.restore`
- `card.delete`
- `card.assign_member`
- `card.manage_labels`
- `card.set_due_date`
- `card.comment`
- `card.upload_attachment`
- `card.view_activity`

### 5.5 Comment
- `comment.create`
- `comment.update_own`
- `comment.delete_own`
- `comment.moderate` (edit/delete komentar user lain)

### 5.6 Attachment
- `attachment.upload`
- `attachment.delete_own`
- `attachment.moderate`

### 5.7 Audit
- `audit_log.view`

### 5.8 Backup (platform-level, biasanya terbatas ke admin/ops)
- `backup.create`
- `backup.view`
- `backup.export`

### 5.9 Purge (platform-level)
- `purge.run`
- `purge.view`

> Catatan: `backup.*` dan `purge.*` di MVP hanya dieksekusi oleh Worker Cron + operator CLI, bukan lewat UI user. Permission key didefinisikan agar nanti bisa dipetakan ke `platform_admin` atau role khusus tanpa mengubah skema.

---

## 6. Matriks Workspace Role × Permission

Legenda: **Ya** = allow default, **Tidak** = deny default, **Terbatas** = allow tapi dengan kondisi (dijelaskan di catatan).

| Permission | owner | admin | manager | member | viewer | limited_guest |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `workspace.view` | Ya | Ya | Ya | Ya | Ya | Terbatas¹ |
| `workspace.update` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `workspace.delete` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `workspace.invite_member` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `workspace.remove_member` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `workspace.manage_roles` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `workspace.create_board` | Ya | Ya | Terbatas² | Tidak | Tidak | Tidak |
| `workspace.view_all_boards` | Ya | Ya | Terbatas³ | Terbatas³ | Terbatas³ | Tidak |
| `workspace.view_audit_log` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `workspace.export` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |

Catatan:
1. `limited_guest` hanya melihat metadata minimal workspace (nama, bukan daftar board/member) supaya tahu konteks board tempat dia di-invite. Tidak boleh `GET /workspaces/:id/members` atau `GET /workspaces/:id/boards`.
2. `manager` bisa `create_board` jika workspace punya policy "manager bisa bikin board" (default: tidak). Keputusan MVP: **Tidak** secara default, **Ya** bila admin beri override.
3. `workspace.view_all_boards` untuk user dengan `access_scope='full_workspace'` → Ya; untuk `assigned_boards_only` → Tidak (hanya board di `board_members` yang visible).

---

## 7. Matriks Board Role × Permission

| Permission | board_admin | manager | editor | commenter | viewer | external_client |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `board.view` | Ya | Ya | Ya | Ya | Ya | Ya |
| `board.update` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `board.archive` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `board.restore` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `board.delete` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `board.invite_member` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `board.manage_roles` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `board.view_activity` | Ya | Ya | Ya | Ya | Ya | Terbatas⁴ |
| `board.export` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `list.create` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `list.update` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `list.move` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `list.archive` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `list.restore` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `list.delete` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `card.view` | Ya | Ya | Ya | Ya | Ya | Ya |
| `card.create` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.update` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.move` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.archive` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.restore` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.delete` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `card.assign_member` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.manage_labels` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.set_due_date` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `card.comment` / `comment.create` | Ya | Ya | Ya | Ya | Tidak | Terbatas⁵ |
| `comment.update_own` | Ya | Ya | Ya | Ya | Tidak | Ya |
| `comment.delete_own` | Ya | Ya | Ya | Ya | Tidak | Ya |
| `comment.moderate` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `card.upload_attachment` / `attachment.upload` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `attachment.delete_own` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `attachment.moderate` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `card.view_activity` | Ya | Ya | Ya | Ya | Ya | Terbatas⁴ |
| `audit_log.view` (board scope) | Ya | Ya | Tidak | Tidak | Tidak | Tidak |

Catatan:
4. `external_client` hanya lihat activity yang disaring (tanpa `ip_address`, `user_agent`; tanpa event internal seperti permission change).
5. `external_client` `comment.create` default **Ya** jika workspace owner men-enable "klien boleh komentar" (default on di MVP); bisa di-deny per board via override.

---

## 8. Access Scope

`access_scope` disimpan di `workspace_members.access_scope`. Nilai:

### 8.1 `full_workspace`
- User bisa melihat cakupan **workspace** sesuai role.
- **Bukan** berarti otomatis boleh semua aksi. Aksi tetap dibatasi matrix role.
- List board di `GET /workspaces/:id/boards` mengembalikan semua board workspace (yang tidak deleted/archived), dengan visibility per board tetap diberlakukan.
- Board **private** (konsep opsional di MVP; bisa ditambah nanti) tetap bisa punya aturan visibility tambahan via `board_permission_overrides` (misal deny `board.view` untuk user tertentu).

### 8.2 `assigned_boards_only`
- User hanya melihat board yang ada di `board_members` untuk user ini.
- Cocok untuk `limited_guest`, klien, kontraktor, reviewer.
- `workspace.view_all_boards` otomatis **Tidak**.
- Command Center (Tahap 13) hanya menampilkan data dari board yang diizinkan.

**Larangan:**
- Jangan gunakan `all_boards` sebagai nilai `access_scope`. Istilah itu sudah diganti menjadi `full_workspace` di Tahap 2.1.

### 8.3 Aturan
- `role='limited_guest'` **selalu** dipasangkan dengan `access_scope='assigned_boards_only'`. Worker menolak kombinasi `limited_guest` + `full_workspace`.
- Role lain (`admin`, `manager`, `member`, `viewer`) boleh salah satu dari dua nilai access_scope.

---

## 9. Permission Override

### 9.1 Sumber override

1. **`board_members.permissions_json`** (per-user per-board, JSON object)
   - Mudah dipakai saat accept board invitation (bawa permission awal dari invitation).
   - Format: `{ "card.delete": "allow" | "deny", ... }`.
2. **`board_permission_overrides`** (tabel terpisah, 1 row per user per board per permission)
   - Lebih granular, audit trail lebih mudah (tiap row punya `created_at`, `created_by`, `revoked_at`).
   - Dipakai saat admin manual override per aksi.

### 9.2 Aturan

- **Explicit `deny` menang** dari explicit `allow`, dan menang dari role default.
- **Explicit `allow`** menang dari role default `deny`.
- **Tidak ada override** → fallback ke role default board, lalu role workspace.
- Perubahan override wajib masuk `activity_logs` dengan action `board.permission.overridden` atau `board.permission.override_removed`.
- Override hanya berlaku dalam konteks yang ditentukan (user X, board Y, permission Z). Tidak berlaku lintas board.

### 9.3 Contoh

User **Rio** (role `editor` di board B):
- Default: `card.update=allow`, `card.delete=deny`.
- Owner memberi explicit `allow` untuk `card.delete` → Rio bisa delete card di board B.
- Owner lalu memberi explicit `deny` untuk `card.update` → Rio tidak bisa update card, meski editor biasanya bisa.

User **Sari** (role `admin` workspace dengan `access_scope='full_workspace'`):
- Default: `board.view=allow`.
- Board "Rahasia Direksi" punya override `deny` untuk `board.view` atas Sari → Sari tidak bisa lihat board itu meski admin workspace.

### 9.4 Urutan prioritas (dari menang ke kalah)

1. `board_permission_overrides` dengan `action='deny'` (menang mutlak).
2. `board_permission_overrides` dengan `action='allow'`.
3. `board_members.permissions_json` `deny`.
4. `board_members.permissions_json` `allow`.
5. Role board default (`board_members.role`).
6. Role workspace default (`workspace_members.role`).
7. Deny (fallback).

---

## 10. Algoritma Resolusi Permission

### 10.1 Decision Tree

```
Input: userId, permissionKey, context { workspaceId?, boardId?, resourceId? }
Output: { allowed: boolean, reason: string }

1. Apakah user login valid? (ID token verified upstream di middleware)
   → Tidak: return { allowed:false, reason:'unauthenticated' } (401 dari middleware).

2. Apakah user aktif? (users.status='active')
   → Tidak: return { allowed:false, reason:'user_suspended' } (403).

3. Apakah workspace aktif?
   (workspaces.deleted_at IS NULL AND archived_at IS NULL)
   → Tidak: return { allowed:false, reason:'workspace_inaccessible' } (404/403).

4. Apakah permissionKey valid (di daftar permission keys)?
   → Tidak: return { allowed:false, reason:'unknown_permission' } (500, bug).

5. Apakah user `owner` workspace tersebut?
   (workspace_members.role='owner' AND status='active')
   → Ya & permissionKey ∈ workspace+board+list+card+comment+attachment+audit: allow.
   (Exception: permissionKey ∈ backup/purge → fall through ke langkah biasa.)
   → Lanjut.

6. Resolusi board (jika context.boardId ada):
   6a. Cek board_permission_overrides(userId, boardId, permissionKey):
       - action='deny' → return { allowed:false, reason:'override_deny' }.
       - action='allow' → return { allowed:true, reason:'override_allow' }.
   6b. Cek board_members(userId, boardId).permissions_json[permissionKey]:
       - 'deny' → return allowed:false.
       - 'allow' → return allowed:true.
   6c. Cek board_members(userId, boardId).role:
       - Ada → lookup di matriks board role × permission:
         - Ya → allowed:true.
         - Tidak → allowed:false.
       - Tidak ada board_members row → lanjut ke workspace-level evaluation.

7. Resolusi workspace:
   7a. Cek workspace_members(userId, workspaceId):
       - status != 'active' → allowed:false.
       - Tidak ada row → allowed:false (user bukan member).
   7b. Jika permissionKey scope ∈ board/list/card/comment/attachment:
       - Jika membership role = 'limited_guest' → allowed:false (harus ada board_members, sudah dicek 6c).
       - Jika access_scope = 'assigned_boards_only' AND tidak ada board_members → allowed:false.
       - Jika access_scope = 'full_workspace':
           - Lookup matriks board role × permission menggunakan "virtual role" yang di-mapping dari workspace role:
             - owner/admin → board_admin
             - manager → manager
             - member → editor
             - viewer → viewer (board-level viewer)
             - (limited_guest sudah ditangani di 6c)
           - Ya → allowed:true. Tidak → allowed:false.
   7c. Jika permissionKey scope = workspace.*:
       - Lookup matriks workspace role × permission. Ya → allow.

8. Jika tidak ada izin eksplisit → deny. Return { allowed:false, reason:'no_permission' }.
```

### 10.2 Pseudo-code

```ts
async function hasPermission(
  userId: string,
  permissionKey: PermissionKey,
  context: { workspaceId?: string; boardId?: string; resourceId?: string }
): Promise<PermissionResult> {
  // 1. User aktif + workspace aktif (dicek oleh loader upstream)
  const user = await loadUser(userId);
  if (!user || user.status !== 'active') return deny('user_suspended');

  // 2. Derive workspaceId dari boardId jika tidak diberikan
  const workspaceId =
    context.workspaceId ?? (context.boardId ? await boardWorkspaceId(context.boardId) : undefined);
  if (!workspaceId) return deny('missing_workspace');

  const ws = await loadWorkspace(workspaceId);
  if (!ws || ws.deleted_at || ws.archived_at) return deny('workspace_inaccessible');

  // 3. Validasi permission key
  if (!PERMISSION_KEYS.has(permissionKey)) return deny('unknown_permission');

  // 4. Workspace membership
  const wsMember = await loadWorkspaceMember(userId, workspaceId);

  // 5. Owner shortcut (scope workspace/board/list/card/comment/attachment/audit)
  if (wsMember?.role === 'owner' && wsMember.status === 'active' && !isPlatformScope(permissionKey)) {
    return allow('owner');
  }

  // 6. Board-level evaluation
  if (context.boardId) {
    const override = await loadBoardOverride(userId, context.boardId, permissionKey);
    if (override?.action === 'deny') return deny('override_deny');
    if (override?.action === 'allow') return allow('override_allow');

    const boardMember = await loadBoardMember(userId, context.boardId);
    if (boardMember) {
      const inline = boardMember.permissions_json?.[permissionKey];
      if (inline === 'deny') return deny('inline_deny');
      if (inline === 'allow') return allow('inline_allow');

      const ok = BOARD_MATRIX[boardMember.role]?.[permissionKey];
      if (ok === true) return allow('board_role');
      if (ok === false) return deny('board_role');
      // ok === undefined → permissionKey tidak board-scoped, fall through.
    } else if (wsMember?.role === 'limited_guest' || wsMember?.access_scope === 'assigned_boards_only') {
      return deny('no_board_membership');
    }
  }

  // 7. Workspace-level evaluation
  if (!wsMember || wsMember.status !== 'active') return deny('not_member');

  if (isBoardScope(permissionKey) && wsMember.access_scope === 'full_workspace') {
    const virtualBoardRole = mapWorkspaceToBoardRole(wsMember.role);
    const ok = BOARD_MATRIX[virtualBoardRole]?.[permissionKey];
    if (ok === true) return allow('workspace_role_mapped');
    return deny('workspace_role_mapped');
  }

  if (isWorkspaceScope(permissionKey)) {
    const ok = WORKSPACE_MATRIX[wsMember.role]?.[permissionKey];
    if (ok === true) return allow('workspace_role');
    return deny('workspace_role');
  }

  // 8. Fallback
  return deny('no_permission');
}
```

**Input:**
- `userId` — UUID user yang meminta.
- `permissionKey` — string dari daftar permission keys.
- `context` — opsional `workspaceId` dan/atau `boardId`; `resourceId` untuk validasi kepemilikan (misal `comment.update_own` cek ownership komentar).

**Output:**
- `{ allowed: boolean, reason: string }` — hasil + alasan untuk logging/debug. Pesan user-facing disusun oleh caller (bukan di service).

**Pemeriksaan yang dilakukan:**
- User aktif? Workspace aktif?
- Owner shortcut?
- Override explicit (deny > allow)?
- Membership board? permissions_json? role matrix?
- Membership workspace? access_scope? role matrix?
- Fallback deny.

---

## 11. Visible Boards Query Concept

Aturan konseptual untuk menentukan board yang **boleh dilihat** user di workspace:

1. **Owner workspace**: melihat semua board (tidak deleted/archived) di workspace miliknya.
2. **Admin dengan `full_workspace`**: melihat semua board, kecuali yang punya override `deny board.view` untuk user ini.
3. **Member / viewer dengan `full_workspace`**: melihat semua board, kecuali yang punya override deny.
4. **User dengan `access_scope='assigned_boards_only'`** (termasuk `limited_guest`): melihat **hanya** board yang ada di `board_members` aktif untuk user ini.
5. **Board-invited user (`limited_guest`)**: hanya board yang dia punya entry `board_members`.
6. **User dengan override `allow board.view`** untuk board spesifik: menambah board itu ke daftar visible meski access_scope `assigned_boards_only` dan tidak ada `board_members`.

**Catatan:**
- Semua filter ini **selalu** mengeluarkan board dengan `deleted_at IS NOT NULL`.
- Board `archived_at IS NOT NULL` masuk ke daftar "Arsip" terpisah (visibility tetap tergantung permission).
- SQL final ada di Tahap 4; untuk sekarang cukup konseptual.

---

## 12. Permission Scenarios

### Skenario 1: Master membuat workspace
- **Konteks**: Rina adalah master account. Dia POST /workspaces.
- **Permission dicek**: `workspace.create_board` **tidak** dicek di sini (itu untuk board); yang dicek adalah flag master_account aktif. Setelah workspace dibuat, Rina otomatis row `workspace_members` dengan `role='owner'`.
- **Hasil**: ALLOW (master shortcut untuk create workspace).
- **Alasan**: hanya master yang boleh buat workspace; keputusan tidak lewat permission engine biasa.

### Skenario 2: Master mencoba melihat workspace master lain
- **Konteks**: Rina master, tapi Ari juga master yang membuat workspace X. Rina tidak diundang ke workspace X. Rina GET `/workspaces/X`.
- **Permission dicek**: `workspace.view` di workspace X.
- **Hasil**: DENY.
- **Alasan**: Rina tidak ada di `workspace_members` untuk X. Status master tidak memberi bypass. Pesan: *"Ruang kerja tidak ditemukan atau Anda tidak memiliki akses."*

### Skenario 3: Member workspace membuat board
- **Konteks**: Budi role `member` di workspace Y, `access_scope='full_workspace'`. Dia POST /workspaces/Y/boards.
- **Permission dicek**: `workspace.create_board`.
- **Hasil**: DENY (matrix default: member = Tidak).
- **Alasan**: Hanya owner/admin (dan manager bila diizinkan override) yang boleh bikin board. Frontend juga harus hide tombol.

### Skenario 4: Viewer mencoba membuat card
- **Konteks**: Citra `viewer` workspace Y, `full_workspace`. Dia membuka board B dan coba POST /cards.
- **Permission dicek**: `card.create` di board B.
- **Hasil**: DENY.
- **Alasan**: Viewer selalu Tidak untuk mutation. Pesan: *"Anda tidak memiliki izin untuk membuat kartu."*

### Skenario 5: Board-only user mencoba membuka board lain
- **Konteks**: Dedi `limited_guest` di workspace Y, `assigned_boards_only`. Dia ada di `board_members` untuk board B1. Dia coba GET board B2.
- **Permission dicek**: `board.view` di board B2.
- **Hasil**: DENY.
- **Alasan**: Dedi tidak ada di `board_members` untuk B2; `limited_guest` tidak punya akses workspace-wide. Pesan: *"Papan tidak ditemukan atau Anda tidak memiliki akses."*

### Skenario 6: Commenter mencoba memindahkan card
- **Konteks**: Eka `commenter` di board B. Dia drag-drop card X.
- **Permission dicek**: `card.move`.
- **Hasil**: DENY.
- **Alasan**: Commenter hanya boleh `card.comment` dan view; tidak boleh move. Frontend seharusnya block drag (UX hint), tapi Worker tetap tolak.

### Skenario 7: Editor mengedit card tetapi tidak bisa invite user
- **Konteks**: Fani `editor` di board B. Dia bisa PATCH card. Tapi dia mencoba POST board invitation.
- **Permission dicek**: `card.update` (ALLOW) + terpisah `board.invite_member` (DENY).
- **Hasil**: edit card ALLOW, invite DENY.

### Skenario 8: Board admin mengundang user ke board
- **Konteks**: Galih `board_admin` di board B. Dia POST /boards/B/invitations.
- **Permission dicek**: `board.invite_member`.
- **Hasil**: ALLOW.

### Skenario 9: Limited guest membuka command center
- **Konteks**: Hani `limited_guest`, punya akses board B1 dan B3. Dia buka Command Center.
- **Permission dicek**: Tidak ada permission single; Command Center memfilter resource berdasarkan visibility.
- **Hasil**: Command Center hanya menampilkan data dari B1 dan B3.
- **Alasan**: Filter visible boards di query (`board_members` intersect visibility).

### Skenario 10: Owner mengubah permission member
- **Konteks**: Ira `owner` workspace Y. Dia PATCH `/workspaces/Y/members/:id` ubah role `member` → `admin`.
- **Permission dicek**: `workspace.manage_roles`.
- **Hasil**: ALLOW.
- **Side effect**: activity log `workspace.member.role_changed` dengan before/after role.

### Skenario 11: User mencoba akses API manual tanpa izin
- **Konteks**: Joni bukan member workspace Y sama sekali. Dia tebak URL `/workspaces/Y/boards` dengan ID token valid.
- **Permission dicek**: `workspace.view_all_boards` (atau `workspace.view`).
- **Hasil**: DENY (bukan member).
- **Alasan**: Worker tidak percaya frontend; cek membership dari DB. Response 403 generik untuk hindari enumeration.

### Skenario 12: User punya workspace role member, tapi board override deny untuk card.delete
- **Konteks**: Kania `member` + `full_workspace`. Admin memasang override `board_permission_overrides(Kania, board B, card.delete, action='deny')`.
- **Permission dicek**: `card.delete` di board B.
- **Hasil**: DENY (override deny menang).
- **Alasan**: meski member biasanya tidak bisa delete card juga (matrix: Tidak), override eksplisit membuat keputusan jelas tercatat; dan kalau kelak admin naikkan Kania jadi editor, override deny tetap menang.

### Skenario 13: User external_client hanya boleh komentar
- **Konteks**: Linda `external_client` di board B.
- **Permission dicek**: `card.comment` (ALLOW), `card.update` (DENY), `card.create` (DENY), `attachment.upload` (DENY).
- **Hasil**: hanya comment yang ALLOW.

### Skenario 14: User `assigned_boards_only` menerima tambahan akses ke board kedua
- **Konteks**: Mita `member` + `assigned_boards_only`, akses B1. Admin tambah dia ke `board_members` B2 dengan role `editor`.
- **Permission dicek**: `board.view` di B2.
- **Hasil**: ALLOW (sekarang ada row `board_members` untuk B2).
- **Side effect**: activity log `board.member.added` + realtime outbox.

---

## 13. Activity Log Permission

Action wajib:

- `workspace.member.role_changed`
- `workspace.member.access_scope_changed`
- `board.member.added`
- `board.member.role_changed`
- `board.member.removed`
- `board.permission.overridden` (saat override dibuat atau diubah)
- `board.permission.override_removed`
- `workspace.member.added`
- `workspace.member.removed`

Field wajib di `activity_logs`:
- `before_json` dan `after_json` berisi nilai role/permission sebelum dan sesudah.
- `deep_link_uri` ke halaman member/permission settings terkait.
- `mutation_id` dari request (untuk dedupe realtime).

### Contoh summary Bahasa Indonesia

- *"{actor_name} mengubah peran {target_name} menjadi Administrator."*
- *"{actor_name} mengubah cakupan akses {target_name} menjadi Hanya Papan yang Diberikan."*
- *"{actor_name} memberi akses papan kepada {target_name}."*
- *"{actor_name} mencabut akses papan dari {target_name}."*
- *"{actor_name} mengubah izin {target_name} pada papan ini."*
- *"{actor_name} menolak izin **{permission_label}** untuk {target_name} di papan ini."*
- *"{actor_name} mengembalikan izin default untuk {target_name} di papan ini."*

---

## 14. Pesan Error Bahasa Indonesia

- *"Anda tidak memiliki izin untuk membuka papan ini."*
- *"Anda tidak memiliki izin untuk memindahkan kartu."*
- *"Anda tidak memiliki izin untuk mengundang anggota."*
- *"Anda tidak memiliki izin untuk menghapus kartu."*
- *"Anda tidak memiliki izin untuk mengubah peran anggota."*
- *"Anda tidak memiliki izin untuk mengatur izin di papan ini."*
- *"Akses ditolak."*
- *"Sesi login tidak valid."*
- *"Ruang kerja tidak ditemukan atau Anda tidak memiliki akses."*
- *"Papan tidak ditemukan atau Anda tidak memiliki akses."*
- *"Kartu tidak ditemukan atau Anda tidak memiliki akses."*
- *"Komentar tidak dapat dihapus. Hanya penulis atau moderator yang dapat menghapusnya."*

---

## 15. Acceptance Criteria

- [ ] Permission default adalah **deny**. Endpoint mutation yang lupa permission check harus gagal test review.
- [ ] Owner workspace punya **full control** di workspace miliknya (kecuali scope platform `backup.*` / `purge.*`).
- [ ] Master account **tidak otomatis** mengakses workspace lain. Tanpa row `workspace_members`, akses ditolak.
- [ ] Board-only user (`limited_guest`) hanya bisa melihat board yang ada di `board_members`.
- [ ] `access_scope='assigned_boards_only'` hanya melihat board via `board_members` (tidak peduli role workspace).
- [ ] `access_scope='full_workspace'` **tidak otomatis** mengizinkan semua aksi; matrix role tetap berlaku.
- [ ] Explicit **deny** (di override atau inline permissions_json) **mengalahkan** allow.
- [ ] Board override **mengalahkan** workspace role default.
- [ ] Semua mutation dicek di Worker via `permissionService.check()`.
- [ ] Frontend **tidak** menjadi sumber keamanan; bypass di frontend tetap ditolak Worker.
- [ ] Setiap perubahan permission (role change, override add/remove, member add/remove) masuk `activity_logs` dalam transaksi yang sama dengan mutation.
- [ ] Tidak ada `user-facing text` dalam Bahasa Inggris di flow permission (error, modal, toast, activity).
- [ ] Kombinasi `role='limited_guest'` dengan `access_scope='full_workspace'` **ditolak** oleh validator.
- [ ] Nilai `access_scope` hanya `full_workspace` atau `assigned_boards_only`. `all_boards` **bukan** nilai valid.
- [ ] Permission engine menangani fallback deny dengan aman (tidak pernah allow tanpa alasan eksplisit).
- [ ] Test unit matrix role × permission disiapkan di Tahap 6/16.
