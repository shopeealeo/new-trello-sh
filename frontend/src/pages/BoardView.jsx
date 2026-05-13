import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { Plus, Sparkles, Trash2, X, MoreHorizontal, Calendar, Tag } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";
import Header from "../components/Header";
import CardModal from "../components/CardModal";
import AISummaryModal from "../components/AISummaryModal";

export default function BoardView() {
  const { boardId } = useParams();
  const [board, setBoard] = useState(null);
  const [lists, setLists] = useState([]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCard, setActiveCard] = useState(null);
  const [showAI, setShowAI] = useState(false);
  const [addingList, setAddingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/boards/${boardId}`);
      setBoard(r.data.board);
      setLists(r.data.lists);
      setCards(r.data.cards);
    } catch (e) {
      toast.error("Gagal memuat papan");
    } finally {
      setLoading(false);
    }
  }, [boardId]);

  useEffect(() => {
    load();
  }, [load]);

  const cardsByList = (listId) =>
    cards.filter((c) => c.list_id === listId).sort((a, b) => a.position - b.position);

  const onDragEnd = async (result) => {
    const { destination, source, draggableId } = result;
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    // Optimistic
    const moved = cards.find((c) => c.card_id === draggableId);
    if (!moved) return;
    const others = cards.filter((c) => c.card_id !== draggableId);
    const target = others
      .filter((c) => c.list_id === destination.droppableId)
      .sort((a, b) => a.position - b.position);
    target.splice(destination.index, 0, { ...moved, list_id: destination.droppableId });
    // Reindex target list
    const reindexed = target.map((c, i) => ({ ...c, position: i, list_id: destination.droppableId }));
    const newCards = [
      ...others.filter((c) => c.list_id !== destination.droppableId),
      ...reindexed,
    ];
    setCards(newCards);

    try {
      await api.post("/cards/move", {
        card_id: draggableId,
        target_list_id: destination.droppableId,
        new_position: destination.index,
      });
    } catch {
      toast.error("Gagal memindahkan");
      load();
    }
  };

  const addCard = async (listId, title) => {
    if (!title.trim()) return;
    try {
      const r = await api.post("/cards", { list_id: listId, title: title.trim() });
      setCards((cs) => [...cs, r.data]);
    } catch {
      toast.error("Gagal menambah kartu");
    }
  };

  const addList = async () => {
    if (!newListTitle.trim()) {
      setAddingList(false);
      return;
    }
    try {
      const r = await api.post(`/boards/${boardId}/lists`, { title: newListTitle.trim().toUpperCase() });
      setLists((ls) => [...ls, r.data]);
      setNewListTitle("");
      setAddingList(false);
    } catch {
      toast.error("Gagal menambah daftar");
    }
  };

  const deleteList = async (listId) => {
    if (!window.confirm("Hapus daftar dan semua kartunya?")) return;
    try {
      await api.delete(`/lists/${listId}`);
      setLists((ls) => ls.filter((l) => l.list_id !== listId));
      setCards((cs) => cs.filter((c) => c.list_id !== listId));
    } catch {
      toast.error("Gagal menghapus");
    }
  };

  const updateCard = (updated) => {
    setCards((cs) => cs.map((c) => (c.card_id === updated.card_id ? { ...c, ...updated } : c)));
  };

  const removeCard = (cardId) => {
    setCards((cs) => cs.filter((c) => c.card_id !== cardId));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <Header />
        <div className="p-10 font-mono text-xs uppercase tracking-widest animate-pulse">MEMUAT PAPAN…</div>
      </div>
    );
  }
  if (!board) {
    return (
      <div className="min-h-screen bg-white">
        <Header />
        <div className="p-10 font-mono">Papan tidak ditemukan. <Link className="underline" to="/dashboard">Kembali</Link></div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-white overflow-hidden">
      <Header
        breadcrumb={
          <>
            <Link to="/dashboard" className="hover:underline">DASBOR</Link>
            <span className="text-black/40">/</span>
            <span className="text-black truncate max-w-[200px]" data-testid="board-title">{board.title}</span>
          </>
        }
      >
        <button
          onClick={() => setShowAI(true)}
          data-testid="ai-summary-btn"
          className="bg-black text-white border-2 border-black px-4 py-2.5 font-mono text-xs uppercase tracking-wider flex items-center gap-2 hover:bg-klein hover:-translate-y-0.5 hover:shadow-brut transition-all"
        >
          <Sparkles size={14} strokeWidth={2.5} />
          <span className="hidden md:inline">Ringkasan AI</span>
          <span className="md:hidden">AI</span>
        </button>
      </Header>

      {/* Board bar */}
      <div className="border-b border-black bg-[#F9F9F9] px-6 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          <div className="font-mono text-[10px] uppercase tracking-widest text-black/50">
            [ PAPAN ]
          </div>
          <h1 className="font-heading font-black text-2xl uppercase tracking-tight" data-testid="board-heading">
            {board.title}
          </h1>
          {board.description && (
            <div className="hidden lg:block font-mono text-xs text-black/60 max-w-md truncate">— {board.description}</div>
          )}
        </div>
        <div className="font-mono text-[10px] uppercase tracking-widest text-black/60 flex gap-6">
          <div><span className="text-black/40">Daftar:</span> <span className="text-black font-bold">{lists.length}</span></div>
          <div><span className="text-black/40">Kartu:</span> <span className="text-black font-bold">{cards.length}</span></div>
        </div>
      </div>

      {/* Kanban */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex-1 overflow-x-auto overflow-y-hidden bg-[#F9F9F9] bg-grid" data-testid="kanban-area">
          <div className="inline-flex h-full min-w-full">
            {lists.map((list, idx) => (
              <ListColumn
                key={list.list_id}
                list={list}
                cards={cardsByList(list.list_id)}
                onAddCard={addCard}
                onDeleteList={() => deleteList(list.list_id)}
                onOpenCard={setActiveCard}
                idx={idx}
              />
            ))}
            <AddListColumn
              adding={addingList}
              setAdding={setAddingList}
              value={newListTitle}
              setValue={setNewListTitle}
              onSubmit={addList}
            />
          </div>
        </div>
      </DragDropContext>

      {activeCard && (
        <CardModal
          card={activeCard}
          onClose={() => setActiveCard(null)}
          onUpdated={(u) => {
            updateCard(u);
            setActiveCard((c) => ({ ...c, ...u }));
          }}
          onDeleted={(id) => {
            removeCard(id);
            setActiveCard(null);
          }}
        />
      )}

      {showAI && <AISummaryModal boardId={boardId} onClose={() => setShowAI(false)} />}
    </div>
  );
}

function ListColumn({ list, cards, onAddCard, onDeleteList, onOpenCard, idx }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  return (
    <div
      className="w-80 flex-shrink-0 flex flex-col border-r border-black bg-white animate-blockIn"
      style={{ animationDelay: `${idx * 70}ms` }}
      data-testid={`list-${list.list_id}`}
    >
      <div className="p-4 border-b border-black bg-[#F0F0F0] flex items-center justify-between sticky top-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[10px] tracking-widest text-black/50">
            #{String(idx + 1).padStart(2, "0")}
          </span>
          <h3 className="font-heading font-bold text-base uppercase tracking-tight truncate">{list.title}</h3>
          <span className="font-mono text-[10px] bg-black text-white px-1.5 py-0.5">{cards.length}</span>
        </div>
        <button
          onClick={onDeleteList}
          data-testid={`delete-list-${list.list_id}`}
          title="Hapus daftar"
          className="w-7 h-7 flex items-center justify-center border border-transparent hover:border-black hover:bg-signal hover:text-white transition-colors"
        >
          <Trash2 size={12} strokeWidth={2.5} />
        </button>
      </div>

      <Droppable droppableId={list.list_id}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={`flex-1 overflow-y-auto p-3 space-y-3 ${snapshot.isDraggingOver ? "drop-target" : ""}`}
          >
            {cards.map((card, index) => (
              <Draggable draggableId={card.card_id} index={index} key={card.card_id}>
                {(p, snap) => (
                  <div
                    ref={p.innerRef}
                    {...p.draggableProps}
                    {...p.dragHandleProps}
                    onClick={() => !snap.isDragging && onOpenCard(card)}
                    data-testid={`card-${card.card_id}`}
                    className={`group bg-white border border-black p-3 cursor-grab active:cursor-grabbing hover:-translate-y-1 hover:-translate-x-1 hover:shadow-brut transition-all ${
                      snap.isDragging ? "is-dragging" : ""
                    }`}
                  >
                    {card.labels && card.labels.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-2">
                        {card.labels.map((lab) => (
                          <span
                            key={lab}
                            className="font-mono text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-black"
                            style={labelStyle(lab)}
                          >
                            {lab}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="font-bold text-sm leading-snug">{card.title}</div>
                    {card.description && (
                      <div className="font-mono text-[11px] text-black/60 mt-2 line-clamp-2">{card.description}</div>
                    )}
                    {card.due_date && (
                      <div className="font-mono text-[10px] uppercase tracking-widest mt-2 flex items-center gap-1 text-black/70">
                        <Calendar size={10} strokeWidth={2.5} />
                        {card.due_date}
                      </div>
                    )}
                  </div>
                )}
              </Draggable>
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>

      <div className="border-t border-black p-2">
        {adding ? (
          <div className="space-y-2">
            <textarea
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onAddCard(list.list_id, title);
                  setTitle("");
                  setAdding(false);
                }
                if (e.key === "Escape") setAdding(false);
              }}
              data-testid={`new-card-input-${list.list_id}`}
              placeholder="Tulis kartu, tekan Enter…"
              rows={2}
              className="w-full bg-white border border-black p-2 font-mono text-xs focus:shadow-brutBlue transition-all resize-none"
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  onAddCard(list.list_id, title);
                  setTitle("");
                  setAdding(false);
                }}
                data-testid={`confirm-card-${list.list_id}`}
                className="bg-klein text-white border border-black px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider hover:bg-black"
              >
                Tambah
              </button>
              <button
                onClick={() => {
                  setAdding(false);
                  setTitle("");
                }}
                className="text-black/60 font-mono text-[10px] uppercase tracking-wider hover:text-black"
              >
                Batal
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setAdding(true)}
            data-testid={`add-card-${list.list_id}`}
            className="w-full flex items-center justify-center gap-2 py-2 font-mono text-[11px] uppercase tracking-widest text-black/60 hover:bg-black hover:text-white border border-transparent hover:border-black transition-colors"
          >
            <Plus size={12} strokeWidth={3} /> Tambah Kartu
          </button>
        )}
      </div>
    </div>
  );
}

function AddListColumn({ adding, setAdding, value, setValue, onSubmit }) {
  return (
    <div className="w-80 flex-shrink-0 flex flex-col border-r border-black bg-[#F9F9F9] p-3">
      {adding ? (
        <div className="border-2 border-black bg-white p-3 space-y-2 animate-blockIn">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSubmit();
              if (e.key === "Escape") {
                setAdding(false);
                setValue("");
              }
            }}
            data-testid="new-list-input"
            placeholder="Nama daftar baru…"
            className="w-full border border-black p-2 font-mono text-xs uppercase tracking-wider focus:shadow-brutBlue transition-all"
          />
          <div className="flex gap-2">
            <button
              onClick={onSubmit}
              data-testid="confirm-new-list"
              className="bg-klein text-white border border-black px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider hover:bg-black"
            >
              Tambah Daftar
            </button>
            <button
              onClick={() => {
                setAdding(false);
                setValue("");
              }}
              className="text-black/60 font-mono text-[10px] uppercase tracking-wider hover:text-black"
            >
              Batal
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setAdding(true)}
          data-testid="add-list-btn"
          className="border-2 border-dashed border-black/40 hover:border-black bg-transparent hover:bg-white py-3 flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-widest text-black/60 hover:text-black transition-all"
        >
          <Plus size={14} strokeWidth={3} /> Tambah Daftar
        </button>
      )}
    </div>
  );
}

function labelStyle(name) {
  const map = {
    Urgent: { background: "#FF2A2A", color: "#fff" },
    Feature: { background: "#002FA7", color: "#fff" },
    Bug: { background: "#FFD700", color: "#000" },
    Design: { background: "#FF6BEB", color: "#000" },
  };
  return map[name] || { background: "#fff", color: "#000" };
}
