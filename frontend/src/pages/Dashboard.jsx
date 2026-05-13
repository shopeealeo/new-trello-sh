import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Trash2, ArrowUpRight, Folder } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import Header from "../components/Header";

const COVERS = [
  { id: "blue", bg: "#002FA7", text: "#fff" },
  { id: "red", bg: "#FF2A2A", text: "#fff" },
  { id: "yellow", bg: "#FFD700", text: "#000" },
  { id: "pink", bg: "#FF6BEB", text: "#000" },
  { id: "black", bg: "#000000", text: "#fff" },
  { id: "grid", bg: "#FFFFFF", text: "#000" },
];

function coverStyle(cover) {
  const c = COVERS.find((x) => x.id === cover) || COVERS[0];
  if (c.id === "grid") {
    return {
      background:
        "repeating-linear-gradient(0deg, #000 0 1px, transparent 1px 20px), repeating-linear-gradient(90deg, #000 0 1px, transparent 1px 20px), #ffffff",
      color: "#000",
    };
  }
  return { background: c.bg, color: c.text };
}

export default function Dashboard() {
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const r = await api.get("/boards");
      setBoards(r.data);
    } catch (e) {
      toast.error("Gagal memuat papan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const deleteBoard = async (id) => {
    if (!window.confirm("Hapus papan ini secara permanen?")) return;
    try {
      await api.delete(`/boards/${id}`);
      setBoards((b) => b.filter((x) => x.board_id !== id));
      toast.success("Papan dihapus");
    } catch {
      toast.error("Gagal menghapus");
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <Header
        breadcrumb={
          <>
            <span>RUANG KERJA</span>
            <span className="text-black/40">/</span>
            <span className="text-black">PAPAN</span>
          </>
        }
      />

      <main className="px-6 md:px-12 py-10 max-w-[1600px] mx-auto" data-testid="dashboard-main">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-black/60 mb-2">
              [ 02 / DASBOR ]
            </div>
            <h1 className="font-heading font-black text-5xl md:text-6xl uppercase tracking-tighter leading-[0.9]">
              Papan
              <br />
              <span className="text-klein">Kerja Anda.</span>
            </h1>
            <p className="font-mono text-sm text-black/60 mt-3 max-w-xl">
              {boards.length === 0
                ? "Belum ada papan. Buat papan pertama Anda untuk mulai mengatur kerja."
                : `${boards.length} papan aktif. Pilih satu untuk membuka kanban, atau buat baru.`}
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            data-testid="open-create-board-btn"
            className="self-start md:self-end inline-flex items-center gap-2 bg-klein text-white border-2 border-black px-6 py-3 font-mono uppercase text-sm tracking-wider hover:bg-black hover:-translate-y-1 hover:shadow-brut transition-all"
          >
            <Plus size={16} strokeWidth={3} /> Papan Baru
          </button>
        </div>

        {loading ? (
          <div className="font-mono text-xs uppercase tracking-widest animate-pulse">MEMUAT PAPAN…</div>
        ) : boards.length === 0 ? (
          <EmptyBoards onCreate={() => setShowCreate(true)} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6" data-testid="boards-grid">
            {boards.map((b, i) => (
              <BoardCard key={b.board_id} board={b} idx={i} onOpen={() => navigate(`/board/${b.board_id}`)} onDelete={() => deleteBoard(b.board_id)} />
            ))}
          </div>
        )}
      </main>

      {showCreate && (
        <CreateBoardModal
          onClose={() => setShowCreate(false)}
          onCreated={(b) => {
            setBoards((bs) => [b, ...bs]);
            setShowCreate(false);
            toast.success("Papan dibuat");
            navigate(`/board/${b.board_id}`);
          }}
        />
      )}
    </div>
  );
}

function EmptyBoards({ onCreate }) {
  return (
    <div className="border-2 border-black p-12 bg-grid relative" data-testid="empty-boards-state">
      <div className="absolute top-0 left-0 bg-black text-white font-mono text-[10px] uppercase tracking-widest px-2 py-1">
        TIDAK ADA PAPAN
      </div>
      <div className="flex flex-col items-start gap-6 max-w-md pt-6">
        <Folder size={48} strokeWidth={1.5} />
        <h3 className="font-heading font-black text-3xl uppercase tracking-tight">
          Papan kosong. Mulai dari nol.
        </h3>
        <p className="font-mono text-sm text-black/70">
          Buat papan baru untuk mendefinisikan ruang kerja Anda. Tiga daftar default (TO DO, DIKERJAKAN, SELESAI) akan dibuat otomatis.
        </p>
        <button
          onClick={onCreate}
          data-testid="empty-create-board-btn"
          className="inline-flex items-center gap-2 bg-black text-white border-2 border-black px-6 py-3 font-mono uppercase text-sm tracking-wider hover:bg-klein hover:-translate-y-1 hover:shadow-brut transition-all"
        >
          <Plus size={16} strokeWidth={3} /> Buat Papan Pertama
        </button>
      </div>
    </div>
  );
}

function BoardCard({ board, onOpen, onDelete, idx }) {
  const style = coverStyle(board.cover);
  return (
    <div
      data-testid={`board-card-${board.board_id}`}
      className="group relative border-2 border-black bg-white hover:-translate-y-1 hover:translate-x-1 hover:shadow-brutLg transition-all animate-blockIn"
      style={{ animationDelay: `${idx * 60}ms` }}
    >
      <button onClick={onOpen} className="w-full text-left" data-testid={`open-board-${board.board_id}`}>
        <div className="h-32 border-b-2 border-black relative overflow-hidden" style={style}>
          <div className="absolute top-3 left-3 font-mono text-[10px] uppercase tracking-widest opacity-70">
            #{String(idx + 1).padStart(3, "0")}
          </div>
          <div className="absolute bottom-3 right-3 opacity-80 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform">
            <ArrowUpRight size={28} strokeWidth={2.5} />
          </div>
        </div>
        <div className="p-5 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-widest text-black/50">PAPAN</div>
          <h3 className="font-heading font-black text-2xl uppercase tracking-tight leading-tight line-clamp-2">
            {board.title}
          </h3>
          {board.description && (
            <p className="font-mono text-xs text-black/60 line-clamp-2">{board.description}</p>
          )}
        </div>
      </button>
      <button
        onClick={onDelete}
        data-testid={`delete-board-${board.board_id}`}
        title="Hapus"
        className="absolute top-3 right-3 w-9 h-9 bg-white border border-black opacity-0 group-hover:opacity-100 flex items-center justify-center hover:bg-signal hover:text-white transition-all"
      >
        <Trash2 size={14} strokeWidth={2.5} />
      </button>
    </div>
  );
}

function CreateBoardModal({ onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState("blue");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const r = await api.post("/boards", { title: title.trim(), description, cover });
      onCreated(r.data);
    } catch {
      toast.error("Gagal membuat papan");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-testid="create-board-modal">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form
        onSubmit={submit}
        className="relative w-full max-w-xl bg-white border-2 border-black shadow-brutLg animate-blockIn"
      >
        <div className="border-b-2 border-black p-6 flex items-center justify-between bg-canary">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest">[ FORMULIR / 01 ]</div>
            <h2 className="font-heading font-black text-2xl uppercase tracking-tight">Papan Baru</h2>
          </div>
          <button type="button" onClick={onClose} className="w-10 h-10 border border-black bg-white hover:bg-black hover:text-white transition-colors" data-testid="close-create-board">
            ✕
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <label className="font-mono text-[10px] uppercase tracking-widest block mb-2">Judul Papan *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              data-testid="board-title-input"
              placeholder="mis. Rilis Aplikasi Q1"
              className="w-full bg-white border-2 border-black px-4 py-3 font-mono text-sm focus:shadow-brutBlue focus:translate-x-[-2px] focus:translate-y-[-2px] transition-all"
            />
          </div>
          <div>
            <label className="font-mono text-[10px] uppercase tracking-widest block mb-2">Deskripsi (opsional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              data-testid="board-desc-input"
              rows={3}
              placeholder="Singkat dan tegas."
              className="w-full bg-white border-2 border-black px-4 py-3 font-mono text-sm focus:shadow-brutBlue focus:translate-x-[-2px] focus:translate-y-[-2px] transition-all resize-none"
            />
          </div>
          <div>
            <label className="font-mono text-[10px] uppercase tracking-widest block mb-2">Sampul</label>
            <div className="grid grid-cols-6 gap-2">
              {COVERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCover(c.id)}
                  data-testid={`cover-${c.id}`}
                  className={`h-12 border-2 transition-all ${cover === c.id ? "border-klein shadow-brutBlue -translate-x-0.5 -translate-y-0.5" : "border-black hover:-translate-y-0.5 hover:shadow-brut"}`}
                  style={coverStyle(c.id)}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="border-t-2 border-black p-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="bg-white text-black border-2 border-black px-5 py-2.5 font-mono uppercase text-xs tracking-wider hover:bg-black hover:text-white transition-colors">
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting || !title.trim()}
            data-testid="submit-create-board"
            className="bg-klein text-white border-2 border-black px-6 py-2.5 font-mono uppercase text-xs tracking-wider hover:bg-black hover:-translate-y-0.5 hover:shadow-brut transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? "Membuat…" : "Buat Papan →"}
          </button>
        </div>
      </form>
    </div>
  );
}
