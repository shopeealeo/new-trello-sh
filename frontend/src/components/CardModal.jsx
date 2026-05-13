import React, { useState } from "react";
import { X, Trash2, Calendar, Tag, AlignLeft } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";

const LABELS = [
  { name: "Urgent", bg: "#FF2A2A", text: "#fff" },
  { name: "Feature", bg: "#002FA7", text: "#fff" },
  { name: "Bug", bg: "#FFD700", text: "#000" },
  { name: "Design", bg: "#FF6BEB", text: "#000" },
];

export default function CardModal({ card, onClose, onUpdated, onDeleted }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description || "");
  const [labels, setLabels] = useState(card.labels || []);
  const [dueDate, setDueDate] = useState(card.due_date || "");
  const [saving, setSaving] = useState(false);

  const toggleLabel = (name) => {
    setLabels((ls) => (ls.includes(name) ? ls.filter((l) => l !== name) : [...ls, name]));
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.patch(`/cards/${card.card_id}`, {
        title,
        description,
        labels,
        due_date: dueDate || null,
      });
      onUpdated(r.data);
      toast.success("Kartu disimpan");
      onClose();
    } catch {
      toast.error("Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    if (!window.confirm("Hapus kartu ini?")) return;
    try {
      await api.delete(`/cards/${card.card_id}`);
      onDeleted(card.card_id);
      toast.success("Kartu dihapus");
    } catch {
      toast.error("Gagal menghapus");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-testid="card-modal">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-white border-2 border-black shadow-brutLg max-h-[90vh] overflow-y-auto animate-blockIn">
        <div className="border-b-2 border-black p-6 bg-[#F9F9F9] flex items-start justify-between gap-4 sticky top-0 z-10">
          <div className="flex-1">
            <div className="font-mono text-[10px] uppercase tracking-widest text-black/60 mb-2">
              [ KARTU / {card.card_id.slice(-6).toUpperCase()} ]
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="card-title-input"
              className="w-full bg-transparent font-heading font-black text-2xl uppercase tracking-tight border-b-2 border-transparent hover:border-black focus:border-klein transition-colors"
            />
          </div>
          <button onClick={onClose} className="w-10 h-10 border border-black bg-white hover:bg-black hover:text-white transition-colors" data-testid="close-card-modal">
            <X size={16} className="mx-auto" strokeWidth={2.5} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest mb-2">
              <Tag size={12} strokeWidth={2.5} /> Label
            </div>
            <div className="flex flex-wrap gap-2">
              {LABELS.map((l) => {
                const active = labels.includes(l.name);
                return (
                  <button
                    key={l.name}
                    onClick={() => toggleLabel(l.name)}
                    data-testid={`label-${l.name}`}
                    className={`font-mono text-[10px] uppercase tracking-widest px-3 py-1.5 border-2 transition-all ${
                      active ? "border-black shadow-brut -translate-x-0.5 -translate-y-0.5" : "border-black/30 hover:border-black"
                    }`}
                    style={{ background: l.bg, color: l.text }}
                  >
                    {l.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest mb-2">
              <Calendar size={12} strokeWidth={2.5} /> Tenggat
            </div>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              data-testid="card-due-input"
              className="bg-white border-2 border-black px-3 py-2 font-mono text-xs uppercase tracking-wider focus:shadow-brutBlue transition-all"
            />
          </div>

          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest mb-2">
              <AlignLeft size={12} strokeWidth={2.5} /> Deskripsi
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              data-testid="card-desc-input"
              rows={6}
              placeholder="Detail, konteks, link, langkah-langkah…"
              className="w-full bg-white border-2 border-black p-3 font-mono text-sm focus:shadow-brutBlue transition-all resize-none"
            />
          </div>
        </div>

        <div className="border-t-2 border-black p-6 bg-[#F9F9F9] flex justify-between sticky bottom-0">
          <button
            onClick={del}
            data-testid="delete-card-btn"
            className="bg-white text-black border-2 border-black px-4 py-2 font-mono uppercase text-xs tracking-wider hover:bg-signal hover:text-white transition-colors flex items-center gap-2"
          >
            <Trash2 size={12} strokeWidth={2.5} /> Hapus
          </button>
          <div className="flex gap-3">
            <button onClick={onClose} className="bg-white border-2 border-black px-4 py-2 font-mono uppercase text-xs tracking-wider hover:bg-black hover:text-white transition-colors">
              Batal
            </button>
            <button
              onClick={save}
              disabled={saving}
              data-testid="save-card-btn"
              className="bg-klein text-white border-2 border-black px-6 py-2 font-mono uppercase text-xs tracking-wider hover:bg-black hover:-translate-y-0.5 hover:shadow-brut transition-all disabled:opacity-40"
            >
              {saving ? "Menyimpan…" : "Simpan →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
