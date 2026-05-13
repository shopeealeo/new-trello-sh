import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api, { saveToken } from "../lib/api";
import { useAuth } from "../App";

export default function AuthCallback() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const hasProcessed = useRef(false);

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const hash = window.location.hash || "";
    const match = hash.match(/session_id=([^&]+)/);
    if (!match) {
      navigate("/login", { replace: true });
      return;
    }
    const session_id = match[1];

    (async () => {
      try {
        const res = await api.post("/auth/session", { session_id });
        // Save token to localStorage (Bearer fallback for ingress CORS issues)
        if (res.data.session_token) saveToken(res.data.session_token);
        setUser(res.data.user);
        window.history.replaceState(null, "", "/dashboard");
        navigate("/dashboard", { replace: true, state: { user: res.data.user } });
      } catch (e) {
        const msg = e?.response?.data?.detail || e?.message || "Gagal otentikasi";
        console.error("Auth callback error:", e);
        window.history.replaceState(null, "", "/login");
        navigate("/login", { replace: true, state: { authError: msg } });
      }
    })();
  }, [navigate, setUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-white" data-testid="auth-callback">
      <div className="font-mono text-xs uppercase tracking-[0.3em] animate-pulse">
        MENGHUBUNGKAN…
      </div>
    </div>
  );
}
