import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  dismissToast,
  getToasts,
  notify,
  subscribeToToasts,
  type ToastNotification,
  type ToastTone,
} from "../notifications";

export function ToastMessage({ message, tone = "success" }: { message: string; tone?: ToastTone }) {
  const previous = useRef("");
  useEffect(() => {
    const key = `${tone}:${message}`;
    if (previous.current === key) return;
    previous.current = key;
    notify(message, tone);
  }, [message, tone]);
  return null;
}

function Toast({ notification }: { notification: ToastNotification }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(
      () => dismissToast(notification.id),
      notification.tone === "error" ? 9000 : 5000,
    );
    return () => window.clearTimeout(timer);
  }, [notification.id, notification.tone, paused]);
  return (
    <div
      className={`notification-toast notification-toast-${notification.tone}`}
      role={notification.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <span className="notification-toast-icon" aria-hidden="true">
        {notification.tone === "error" ? "!" : notification.tone === "success" ? "✓" : "i"}
      </span>
      <span>{notification.message}</span>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismissToast(notification.id)}
      >
        ×
      </button>
    </div>
  );
}

export function ToastNotifications() {
  const notifications = useSyncExternalStore(subscribeToToasts, getToasts);
  return createPortal(
    <div
      className="notification-toasts"
      aria-label="Notifications"
      aria-live="polite"
      aria-relevant="additions"
    >
      {notifications.map((notification) => (
        <Toast key={notification.id} notification={notification} />
      ))}
    </div>,
    document.body,
  );
}
