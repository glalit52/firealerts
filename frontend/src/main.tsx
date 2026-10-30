import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./styles/global.css";
import "./styles/app.css";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { ToastProvider } from "./components/Toast";

// After a redeploy, an open tab still runs the old build and asks for code chunks that no longer exist.
// Reload once to pick up the new build (at most once a minute, so a real outage can't cause a reload loop).
window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem("fa_reloaded_at") || 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("fa_reloaded_at", String(Date.now()));
  } catch {
    /* storage unavailable: still reload once */
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
