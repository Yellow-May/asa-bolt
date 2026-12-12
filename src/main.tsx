import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { restoreOwnerRoute } from "./owner-session";
import "./styles.css";
import "./booking.css";
import "./controls.css";
import "./admin.css";
import "./toasts.css";
import { ToastNotifications } from "./components/ToastNotifications";

restoreOwnerRoute();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <ToastNotifications />
  </StrictMode>,
);
