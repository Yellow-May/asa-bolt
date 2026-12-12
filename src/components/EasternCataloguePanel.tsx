import { ToastMessage } from "./ToastNotifications";
import { notify } from "../notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "../api";
import { ConfirmationDialog } from "./ConfirmationDialog";

interface CatalogueOverview {
  locations: number;
  possibleRoutes: number;
  configured: boolean;
  missingPins: number;
}

export function EasternCataloguePanel({
  token,
  onSaved,
}: {
  token: string;
  onSaved: () => Promise<void>;
}) {
  const [overview, setOverview] = useState<CatalogueOverview>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<CatalogueOverview>("/owner/eastern-catalogue", {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(setOverview)
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load the South-East catalogue. Refresh the page.");
      });
    return () => controller.abort();
  }, [token]);
  const handleOpen = useCallback(() => {
    setOpen(true);
    setError("");
  }, []);
  const handleClose = useCallback(() => setOpen(false), []);
  const handleCalculate = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<
        CatalogueOverview & {
          updated: number;
          preserved: number;
          unavailable: number;
          published: number;
          prefilled: number;
          unpriced: number;
          warning?: string;
        }
      >("/owner/eastern-catalogue", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: { publish: true },
      });
      setOverview(result);
      await onSaved();
      notify(
        `${result.prefilled} prices filled · ${result.published} routes activated${result.unpriced ? ` · ${result.unpriced} still need pricing data` : ""}.`,
      );
      if (result.warning) notify(result.warning, "error");
      setOpen(false);
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.message
          : "Could not calculate catalogue distances. Try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [onSaved, token]);
  return (
    <section className="eastern-catalogue-panel" aria-label="South-East catalogue">
      <div>
        <strong>Route prices</strong>
        <p className="field-help">
          {overview
            ? `${overview.locations} mapped locations${overview.missingPins ? ` · ${overview.missingPins} need map pins` : ""}`
            : "Loading catalogue…"}
        </p>
      </div>
      <button
        className="button button-secondary"
        type="button"
        onClick={handleOpen}
        disabled={busy}
      >
        Prefill & activate routes
      </button>
      {!open && error && <ToastMessage message={error} tone="error" />}
      <ConfirmationDialog
        open={open}
        title="Prefill and activate routes?"
        description="Use road kilometres and configured rates to fill missing fixed prices and activate priced routes. Existing prices are kept."
        busy={busy}
        error={error}
        onClose={handleClose}
        footer={
          <button
            type="button"
            className="button button-primary"
            onClick={handleCalculate}
            disabled={busy}
          >
            {busy ? "Calculating…" : "Prefill & activate"}
          </button>
        }
      />
    </section>
  );
}
