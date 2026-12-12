export type ToastTone = "success" | "error" | "info";
export interface ToastNotification {
  id: string;
  message: string;
  tone: ToastTone;
}

let notifications: ToastNotification[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function notify(message: string, tone: ToastTone = "success"): void {
  if (!message) return;
  notifications = [...notifications, { id: crypto.randomUUID(), message, tone }].slice(-4);
  emit();
}

export function dismissToast(id: string): void {
  notifications = notifications.filter((item) => item.id !== id);
  emit();
}

export function subscribeToToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getToasts = () => notifications;
