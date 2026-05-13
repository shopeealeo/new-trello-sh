import React, { useState } from "react";
import { X, Mail, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/api";

export default function SignupModal({ onClose }) {
  const [step, setStep] = useState("email"); // email -> otp -> done
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);

  const sendOtp = async (e) => {
    e?.preventDefault();
    if (!email.endsWith("@gmail.com")) { toast.error("Wajib email @gmail.com"); return; }
    setLoading(true);
    try {
      await api.post("/auth/signup-request", { email });
      toast.success("Kode dikirim ke admin Telegram. Hubungi admin untuk OTP-nya.");
      setStep("otp");
    } catch (e) { toast.error(e?.response?.data?.detail || "Gagal"); }
    finally { setLoading(false); }
  };

  const verifyOtp = async (e) => {
    e?.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/signup-verify", { email, otp });
      setStep("done");
      toast.success("Email disetujui! Klik 'Masuk dengan Google' untuk login.");
    } catch (e) { toast.error(e?.response?.data?.detail || "Gagal"); }
    finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadeIn" data-testid="signup-modal">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white border-2 border-black shadow-brutLg animate-blockIn">
        <div className="border-b-2 border-black p-5 bg-canary flex items-center justify-between">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest">[ DAFTAR / MASTER ]</div>
            <h2 className="font-heading font-black text-2xl uppercase tracking-tight">Buat Akun Baru</h2>
          </div>
          <button onClick={onClose} data-testid="close-signup"
            className="w-10 h-10 border border-black bg-white hover:bg-black hover:text-white">
            <X size={16} className="mx-auto" strokeWidth={2.5} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {/* Stepper */}
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest">
            <span className={`px-2 py-1 border-2 border-black ${step === "email" ? "bg-black text-white" : step !== "email" ? "bg-leaf text-white" : "bg-white"}`}>1. EMAIL</span>
            <span className="text-black/40">→</span>
            <span className={`px-2 py-1 border-2 border-black ${step === "otp" ? "bg-black text-white" : step === "done" ? "bg-leaf text-white" : "bg-white"}`}>2. OTP</span>
            <span className="text-black/40">→</span>
            <span className={`px-2 py-1 border-2 border-black ${step === "done" ? "bg-leaf text-white" : "bg-white"}`}>3. LOGIN</span>
          </div>

          {step === "email" && (
            <form onSubmit={sendOtp} className="space-y-3">
              <div className="font-mono text-xs text-black/70">
                Daftar sebagai <b>MASTER</b> = bisa buat workspace sendiri. Sistem akan kirim OTP ke admin via Telegram, lalu admin akan share kode ke Anda.
              </div>
              <label className="font-mono text-[10px] uppercase tracking-widest block">Email Gmail *</label>
              <div className="flex">
                <div className="bg-black text-white border-2 border-black flex items-center justify-center w-12"><Mail size={16} strokeWidth={2.5} /></div>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus
                  data-testid="signup-email"
                  placeholder="nama@gmail.com"
                  className="flex-1 bg-white border-2 border-black border-l-0 px-3 py-2 font-mono text-sm focus:shadow-brutBlue transition-all" />
              </div>
              <button type="submit" disabled={loading || !email} data-testid="send-otp-btn"
                className="w-full bg-klein text-white border-2 border-black px-4 py-3 font-mono uppercase text-sm tracking-wider btn-brut hover:bg-black hover:-translate-y-0.5 hover:shadow-brut disabled:opacity-40 flex items-center justify-center gap-2">
                {loading ? <Loader2 size={14} className="animate-spin" strokeWidth={2.5} /> : null}
                Kirim Kode OTP →
              </button>
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={verifyOtp} className="space-y-3">
              <div className="font-mono text-xs text-black/70">
                OTP sudah dikirim ke admin Telegram. Hubungi admin untuk dapatkan kode 6-digit Anda.
              </div>
              <label className="font-mono text-[10px] uppercase tracking-widest block">Kode OTP (6 digit)</label>
              <div className="flex">
                <div className="bg-black text-white border-2 border-black flex items-center justify-center w-12"><KeyRound size={16} strokeWidth={2.5} /></div>
                <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} maxLength={6}
                  data-testid="otp-input" autoFocus
                  placeholder="000000"
                  className="flex-1 bg-white border-2 border-black border-l-0 px-3 py-2 font-mono text-2xl tracking-widest text-center font-bold focus:shadow-brutBlue transition-all" />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep("email")}
                  className="bg-white border-2 border-black px-4 py-2 font-mono uppercase text-xs tracking-wider hover:bg-canary">← Ulang</button>
                <button type="submit" disabled={loading || otp.length !== 6} data-testid="verify-otp-btn"
                  className="flex-1 bg-klein text-white border-2 border-black px-4 py-2 font-mono uppercase text-xs tracking-wider btn-brut hover:bg-black hover:-translate-y-0.5 hover:shadow-brut disabled:opacity-40 flex items-center justify-center gap-2">
                  {loading ? <Loader2 size={14} className="animate-spin" strokeWidth={2.5} /> : null}
                  Verifikasi →
                </button>
              </div>
            </form>
          )}

          {step === "done" && (
            <div className="space-y-4" data-testid="signup-done">
              <div className="border-2 border-leaf bg-leaf/10 p-4 font-mono text-sm">
                ✅ Email <b>{email}</b> sudah disetujui sebagai MASTER. Tutup dialog ini lalu klik <b>"MASUK DENGAN GOOGLE"</b> dengan email tersebut.
              </div>
              <button onClick={onClose} data-testid="close-signup-done"
                className="w-full bg-black text-white border-2 border-black px-4 py-3 font-mono uppercase text-sm tracking-wider btn-brut hover:bg-klein hover:-translate-y-0.5 hover:shadow-brut">
                Tutup & Lanjut Login
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
