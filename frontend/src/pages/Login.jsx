import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import SignupModal from "../components/SignupModal";

export default function Login() {
  const location = useLocation();
  const [showSignup, setShowSignup] = useState(false);

  useEffect(() => {
    if (location.state?.authError) {
      toast.error(`Login gagal: ${location.state.authError}`);
    }
  }, [location.state]);

  const handleGoogleLogin = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white" data-testid="login-page">
      {/* LEFT — visual */}
      <div
        className="relative hidden lg:flex flex-col justify-between border-r-2 border-black overflow-hidden"
        style={{
          backgroundImage:
            'url("https://images.unsplash.com/photo-1777307176207-6ecc9752b715?crop=entropy&cs=srgb&fm=jpg&q=85")',
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="absolute inset-0 bg-white/50" />
        <div className="absolute inset-0 bg-grid-strong opacity-40" />
        <div className="relative z-10 p-10 flex flex-col justify-between h-full">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-black flex items-center justify-center">
              <span className="text-white font-mono text-xs">NT</span>
            </div>
            <span className="font-mono text-xs uppercase tracking-[0.25em]">
              NEW / TRELLO / 2026
            </span>
          </div>

          <div className="space-y-6 max-w-md">
            <div className="inline-block bg-black text-white font-mono text-[10px] uppercase tracking-widest px-2 py-1">
              PAPAN KERJA · BAHASA INDONESIA
            </div>
            <h1 className="font-heading font-black text-6xl xl:text-7xl leading-[0.92] tracking-tighter uppercase">
              Kerja
              <br />
              <span className="text-klein">Terstruktur.</span>
              <br />
              Pikiran
              <br />
              <span className="bg-canary px-2">Tenang.</span>
            </h1>
            <p className="font-mono text-sm max-w-sm text-black/70">
              Kanban brutalis untuk tim yang menolak kompromi visual. Drag, tulis, kelola — tanpa kebisingan UI.
            </p>
          </div>

          <div className="flex justify-between items-end font-mono text-[10px] uppercase tracking-widest">
            <div className="space-y-1">
              <div className="opacity-60">SISTEM</div>
              <div>v1.0 · BRUTALIST EDITION</div>
            </div>
            <div className="space-y-1 text-right">
              <div className="opacity-60">PROYEK</div>
              <div>///// 001</div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT — login */}
      <div className="relative flex items-center justify-center p-6 sm:p-10 bg-white">
        <div className="absolute inset-0 bg-grid opacity-60" />
        <div className="relative w-full max-w-md">
          <div className="space-y-2 mb-10">
            <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-black/60">
              [ 01 / MASUK ]
            </div>
            <h2 className="font-heading font-black text-4xl tracking-tighter uppercase">
              Selamat
              <br />
              Datang Kembali.
            </h2>
            <p className="font-mono text-sm text-black/70 pt-2">
              Masuk dengan akun Google untuk mengakses papan kerja Anda.
            </p>
          </div>

          <button
            onClick={handleGoogleLogin}
            data-testid="google-login-btn"
            className="group w-full bg-white border-2 border-black px-6 py-4 font-mono uppercase text-sm tracking-wider flex items-center justify-between hover:bg-black hover:text-white hover:-translate-y-1 hover:shadow-brut transition-all duration-200"
          >
            <span className="flex items-center gap-3">
              <svg width="20" height="20" viewBox="0 0 24 24" className="shrink-0">
                <path
                  fill="#FFC107"
                  d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
                />
                <path
                  fill="#FF3D00"
                  d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
                />
                <path
                  fill="#4CAF50"
                  d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
                />
                <path
                  fill="#1976D2"
                  d="M43.611 20.083 43.595 20 42 20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
                />
              </svg>
              MASUK DENGAN GOOGLE
            </span>
            <span className="group-hover:translate-x-1 transition-transform">→</span>
          </button>

          <div className="mt-10 pt-6 border-t border-black/20 font-mono text-[10px] uppercase tracking-widest text-black/60 leading-loose">
            <div>OTORISASI · OAUTH 2.0</div>
            <div>SESI 7 HARI · COOKIE TERENKRIPSI</div>
            <div>DATA LOKAL · MONGODB · TIDAK DIBAGIKAN</div>
          </div>

          <div className="mt-6 pt-6 border-t-2 border-black space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-black/60">[ BELUM PUNYA AKUN ]</div>
            <button onClick={() => setShowSignup(true)} data-testid="open-signup-btn"
              className="w-full bg-canary border-2 border-black px-6 py-3 font-mono uppercase text-sm tracking-wider btn-brut hover:bg-black hover:text-white hover:-translate-y-1 hover:shadow-brut">
              + Daftar Sebagai Master
            </button>
          </div>
        </div>
      </div>

      {showSignup && <SignupModal onClose={() => setShowSignup(false)} />}
    </div>
  );
}
