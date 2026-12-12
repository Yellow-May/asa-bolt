import { ToastMessage } from "./ToastNotifications";
import { notify } from "../notifications";
import { EasternCataloguePanel } from "./EasternCataloguePanel";
import { Dropdown } from "./Dropdown";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FarePreview,
  FareRule,
  JourneyType,
  PricingArea,
  PricingOverview,
  ServiceRoute,
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { formatNaira } from "../format";
import { Message } from "./Message";
import { classifyTransfer } from "../../shared/transfer-routes";
import { isTownHub } from "../../shared/service-area";
import { BookingField } from "./BookingField";
import { useBookingValidation } from "../useBookingValidation";
import { ConfirmationDialog } from "./ConfirmationDialog";

type Draft = Record<string, unknown>;
const ALL_PICKUPS = "__all_pickups__";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const failureText = (error: unknown) =>
  error instanceof Error ? error.message : "The change could not be saved. Try again.";

function usePreview(token: string, draft: Draft | null) {
  const key = draft ? JSON.stringify(draft) : "";
  const [result, setResult] = useState<{ key: string; fare?: FarePreview; error?: string }>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiFetch<FarePreview>("/owner/pricing/preview", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.parse(key),
        signal: controller.signal,
      })
        .then((fare) => setResult({ key, fare }))
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setResult({ key, error: failureText(error) });
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, token]);
  return {
    fare: result?.key === key ? result.fare : undefined,
    error: result?.key === key ? result.error : undefined,
    pending: Boolean(key && result?.key !== key),
  };
}

function Preview({ value }: { value: ReturnType<typeof usePreview> }) {
  if (!value.pending && !value.error && !value.fare) return null;
  return (
    <div className="pricing-preview" aria-live="polite">
      <span className="eyebrow">Fare preview</span>
      {value.pending ? (
        <p>Calculating…</p>
      ) : value.error ? (
        <p>
          {value.error.startsWith("This route has no usable price.")
            ? "Set a fixed price or a distance and rate."
            : value.error}
        </p>
      ) : value.fare ? (
        <>
          <strong className="fare-preview-amount">{formatNaira(value.fare.amountKobo)}</strong>
          <p>
            {value.fare.pricing?.method === "fixed"
              ? "Fixed price"
              : `${value.fare.pricing?.distanceKm} km × ₦${value.fare.pricing?.ratePerKm}/km`}
            {value.fare.pricing?.rateSource === "area" && value.fare.pricing.pricingAreaName
              ? ` · ${value.fare.pricing.pricingAreaName}`
              : value.fare.pricing?.rateSource === "default"
                ? " · Default rate"
                : ""}
          </p>
        </>
      ) : null}
    </div>
  );
}

export function PricingPanel({ token, onSaved }: { token: string; onSaved: () => void }) {
  const [data, setData] = useState<PricingOverview>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [routeType, setRouteType] = useState<JourneyType>("standard");
  const [pickupSelection, setPickupSelection] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const handleFilterChange = useCallback((value: string) => {
    setFilter(value);
    setPage(0);
  }, []);
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<{
    id: string;
    open: boolean;
    type?: JourneyType;
    originId?: string;
  }>();
  const selection = editor?.id ?? "";
  const setSelection = useCallback((id: string) => setEditor({ id, open: true }), []);
  const closeEditor = useCallback(() => {
    setEditor((current) => (current ? { ...current, open: false } : current));
  }, []);
  const load = useCallback(async () => {
    const overview = await apiFetch<PricingOverview>("/owner/pricing", {
      headers: { Authorization: `Bearer ${token}` },
    });
    setData(overview);
  }, [token]);
  useEffect(() => {
    let active = true;
    apiFetch<PricingOverview>("/owner/pricing", { headers: { Authorization: `Bearer ${token}` } })
      .then((overview) => {
        if (active) setData(overview);
      })
      .catch((error: unknown) => {
        if (active) setError(failureText(error));
      });
    return () => {
      active = false;
    };
  }, [token]);
  async function saved(message: string, route?: ServiceRoute) {
    notify(message);
    setError("");
    const mergeRoute = (current: PricingOverview | undefined) => {
      if (!current || !route) return current;
      const exists = current.routes.some((item) => item.id === route.id);
      return {
        ...current,
        routes: exists
          ? current.routes.map((item) => (item.id === route.id ? route : item))
          : [...current.routes, route],
      };
    };
    if (route) setData(mergeRoute);
    await load();
    if (route) setData(mergeRoute);
    if (route) setSelection(route.id);
    onSaved();
  }
  const handleCatalogueSaved = useCallback(async () => {
    await load();
    onSaved();
  }, [load, onSaved]);
  if (!data)
    return (
      <section className="owner-content">
        {error ? (
          <ToastMessage message={error} tone="error" />
        ) : (
          <p>Loading pricing and research routes…</p>
        )}
      </section>
    );
  const search = query.trim().toLowerCase();
  const areaNames = new Map(data.areas.map((area) => [area.id, area.name]));
  const pickups = data.locations.filter((location) =>
    routeType === "standard"
      ? location.category === "place" || isTownHub(location)
      : location.category === routeType,
  );
  const pickupId =
    pickupSelection === ALL_PICKUPS || pickups.some((location) => location.id === pickupSelection)
      ? pickupSelection
      : (pickups.find(isTownHub)?.id ?? pickups[0]?.id ?? "");
  const pickupIds = new Set(pickups.map((location) => location.id));
  const matchesPickup = (originId: string) =>
    pickupId === ALL_PICKUPS ? pickupIds.has(originId) : originId === pickupId;
  const newPickupId =
    pickupId === ALL_PICKUPS ? (pickups.find(isTownHub)?.id ?? pickups[0]?.id ?? "") : pickupId;
  const matches = data.routes.filter(
    (route) =>
      `${route.originName} ${route.destinationName} ${areaNames.get(route.pricingAreaId ?? "") ?? ""}`
        .toLowerCase()
        .includes(search) &&
      (filter === "all" || route.published === (filter === "published")) &&
      matchesPickup(route.originId),
  );
  const pageCount = Math.max(1, Math.ceil(matches.length / 20));
  const currentPage = Math.min(page, pageCount - 1);
  const publishedCount = data.routes.filter(
    (item) => item.published && matchesPickup(item.originId),
  ).length;
  const route = data.routes.find((item) => item.id === selection);
  return (
    <section className="owner-content pricing-content">
      <div className="section-heading">
        <div>
          <div className="eyebrow">Pricing & locations</div>
          <h2>Pricing & routes</h2>
        </div>
        <div className="pricing-page-actions">
          <span className="count-badge">{publishedCount} published</span>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setConfigOpen(true)}
          >
            Config
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() =>
              setEditor({ id: "new", open: true, type: routeType, originId: newPickupId })
            }
          >
            Add Route
          </button>
        </div>
      </div>
      {error && <ToastMessage message={error} tone="error" />}
      <div className="pricing-route-tabs" role="tablist" aria-label="Route categories">
        {(
          [
            ["standard", "Places"],
            ["airport", "Airport"],
            ["hotel", "Hotel"],
            ["restaurant", "Restaurants"],
          ] as const
        ).map(([type, label]) => (
          <button
            key={type}
            id={`pricing-tab-${type}`}
            type="button"
            role="tab"
            aria-selected={routeType === type}
            aria-controls="pricing-route-panel"
            className={routeType === type ? "active" : ""}
            onClick={() => {
              setRouteType(type);
              setPickupSelection("");
              setPage(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        id="pricing-route-panel"
        className="pricing-route-panel"
        role="tabpanel"
        aria-labelledby={`pricing-tab-${routeType}`}
      >
        <EasternCataloguePanel token={token} onSaved={handleCatalogueSaved} />
        <div className="pricing-filters">
          <label>
            Pickup
            <Dropdown
              label="Route pickup filter"
              value={pickupId}
              onValueChange={(value) => {
                setPickupSelection(value);
                setPage(0);
              }}
              options={[
                { value: ALL_PICKUPS, label: "All" },
                ...pickups.map((location) => ({ value: location.id, label: location.name })),
              ]}
            />
          </label>
          <label>
            Search routes
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              placeholder="Pickup, destination or pricing area"
            />
          </label>
          <label>
            Show
            <Dropdown
              label="Publication"
              value={filter}
              onValueChange={handleFilterChange}
              options={[
                { value: "all", label: "All routes" },
                { value: "published", label: "Published" },
                { value: "draft", label: "Drafts" },
              ]}
            />
          </label>
        </div>
        <div className="route-list">
          {matches.slice(currentPage * 20, (currentPage + 1) * 20).map((item) => (
            <button
              type="button"
              key={item.id}
              className={`route-choice ${item.id === selection ? "selected" : ""}`}
              aria-pressed={item.id === selection}
              onClick={() => setSelection(item.id)}
            >
              <strong>
                {item.originName} → {item.destinationName}
              </strong>
              <span>
                {routePriceLabel(item, data.fares)} · {item.published ? "Published" : "Draft"}
              </span>
              <span>
                Pricing area: {areaNames.get(item.pricingAreaId ?? "") ?? "None · default rate"}
              </span>
              <span className="text-link">Review & edit →</span>
            </button>
          ))}
          {matches.length === 0 && <Message tone="info">No routes match your search.</Message>}
        </div>
        <div className="action-row pagination">
          <button
            type="button"
            className="button button-secondary"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <span>
            {matches.length} routes · Page {currentPage + 1} of {pageCount}
          </span>
          <button
            type="button"
            className="button button-secondary"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      </div>
      <ConfirmationDialog
        open={configOpen}
        title="Pricing configuration"
        description="Set the default rate and configure pricing areas."
        cancelLabel="Done"
        onClose={() => setConfigOpen(false)}
        footer={<span className="field-help">Each section saves independently.</span>}
        className="pricing-config-dialog"
      >
        <div className="pricing-config-grid">
          <DefaultRate
            key={data.settings.defaultRatePerKm ?? "unset"}
            token={token}
            initial={data.settings.defaultRatePerKm ?? ""}
            onSaved={() => saved("Default rate saved.")}
          />
          <PricingAreas token={token} data={data} onSaved={saved} />
        </div>
      </ConfirmationDialog>
      {(route || selection === "new") && (
        <RouteEditor
          key={route?.id ?? `new-${editor?.type ?? routeType}-${editor?.originId ?? newPickupId}`}
          initialOriginId={editor?.originId ?? newPickupId}
          open={editor?.open ?? false}
          token={token}
          data={data}
          route={route}
          initialType={editor?.type ?? "standard"}
          onSaved={saved}
          onClose={closeEditor}
        />
      )}
    </section>
  );
}

function DefaultRate({
  token,
  initial,
  onSaved,
}: {
  token: string;
  initial: string;
  onSaved: () => Promise<void>;
}) {
  const [rate, setRate] = useState(initial);
  const [sampleDistance, setSampleDistance] = useState("8.12");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = usePreview(
    token,
    rate && sampleDistance
      ? { mode: "distance", date: today(), distanceKm: sampleDistance, defaultRatePerKm: rate }
      : null,
  );
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch("/owner/pricing/settings", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: { defaultRatePerKm: rate || null },
      });
      await onSaved();
    } catch (error) {
      setError(failureText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pricing-card">
      <h3>Default rate per kilometre</h3>
      {error && <ToastMessage message={error} tone="error" />}
      <form className="stack-form" onSubmit={save}>
        <fieldset disabled={busy} className="plain-fieldset">
          <div className="form-grid">
            <label>
              Default rate (₦/km)
              <input
                inputMode="decimal"
                value={rate}
                onChange={(event) => setRate(event.target.value)}
                placeholder="Not configured"
              />
            </label>
            <label>
              Example distance (km)
              <input
                inputMode="decimal"
                value={sampleDistance}
                onChange={(event) => setSampleDistance(event.target.value)}
              />
            </label>
          </div>
          <Preview value={preview} />
          <button
            type="submit"
            className="button button-primary"
            disabled={Boolean(rate) && !preview.fare}
          >
            {busy ? "Saving…" : rate ? "Save default rate" : "Clear default rate"}
          </button>
        </fieldset>
      </form>
    </div>
  );
}

function PricingAreas({
  token,
  data,
  onSaved,
}: {
  token: string;
  data: PricingOverview;
  onSaved: (message: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState("new");
  const area = data.areas.find((item) => item.id === selected);
  return (
    <section className="pricing-card" aria-label="Pricing areas">
      <h3>Pricing areas</h3>
      <label>
        Choose an area to edit
        <Dropdown
          label="Choose an area to edit"
          value={selected}
          onValueChange={setSelected}
          options={[
            { value: "new", label: "Add a pricing area" },
            ...data.areas.map((item) => ({
              value: item.id,
              label: `${item.name} · ${item.ratePerKm ? `₦${item.ratePerKm}/km` : "Default rate"}`,
            })),
          ]}
        />
      </label>
      <AreaEditor
        key={JSON.stringify([area ?? "new", data.settings])}
        token={token}
        area={area}
        defaultRate={data.settings.defaultRatePerKm}
        onSaved={async (result) => {
          await onSaved("Pricing area saved.");
          setSelected(result.id);
        }}
      />
    </section>
  );
}

function AreaEditor({
  token,
  area,
  defaultRate,
  onSaved,
}: {
  token: string;
  area?: PricingArea;
  defaultRate: string | null;
  onSaved: (area: PricingArea) => Promise<void>;
}) {
  const [name, setName] = useState(area?.name ?? "");
  const [rate, setRate] = useState(area?.ratePerKm ?? "");
  const [distance, setDistance] = useState("8.12");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = usePreview(
    token,
    distance
      ? {
          mode: "distance",
          date: today(),
          distanceKm: distance,
          pricingAreaId: area?.id ?? null,
          areaRatePerKm: rate || null,
          defaultRatePerKm: defaultRate,
        }
      : null,
  );
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<PricingArea>(`/owner/pricing/areas/${area?.id ?? "new"}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: { name, ratePerKm: rate || null },
      });
      await onSaved(result);
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack-form" onSubmit={save}>
      <h4>{area ? "Edit pricing area" : "Add pricing area"}</h4>
      {error && <ToastMessage message={error} tone="error" />}
      <fieldset className="plain-fieldset" disabled={busy}>
        <div className="form-grid">
          <label>
            Area name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
            />
          </label>
          <label>
            Area rate (₦/km)
            <input
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              placeholder={defaultRate ? `Default: ₦${defaultRate}/km` : "Use default rate"}
            />
          </label>
          <label>
            Area example distance (km)
            <input
              inputMode="decimal"
              value={distance}
              onChange={(event) => setDistance(event.target.value)}
            />
          </label>
        </div>
        <Preview value={preview} />
        <button
          type="submit"
          className="button button-primary"
          disabled={!name.trim() || (Boolean(rate) && (!preview.fare || preview.pending))}
        >
          {busy ? "Saving…" : "Save pricing area"}
        </button>
      </fieldset>
    </form>
  );
}

function currentFixedFare(fares: FareRule[], originId: string, destinationId: string) {
  return fares.find(
    (fare) =>
      fare.active &&
      fare.originId === originId &&
      fare.destinationId === destinationId &&
      fare.effectiveFrom <= today(),
  );
}

function routePriceLabel(route: ServiceRoute, fares: FareRule[]): string {
  const fixed =
    route.pricingMode !== "distance" &&
    currentFixedFare(fares, route.originId, route.destinationId);
  return fixed
    ? formatNaira(fixed.roundedAmountKobo ?? fixed.amountKobo)
    : route.distanceKm
      ? `${route.distanceKm} km`
      : "Price not set";
}

function RouteEditor({
  open,
  token,
  data,
  route,
  initialType,
  initialOriginId,
  onSaved,
  onClose,
}: {
  open: boolean;
  token: string;
  data: PricingOverview;
  route?: ServiceRoute;
  initialType: JourneyType;
  initialOriginId: string;
  onSaved: (message: string, route?: ServiceRoute) => Promise<void>;
  onClose: () => void;
}) {
  const [originId, setOriginId] = useState(route?.originId ?? initialOriginId);
  const [destinationId, setDestinationId] = useState(route?.destinationId ?? "");
  const [pricingMode, setPricingMode] = useState<"fixed" | "distance">(
    route?.pricingMode ?? "fixed",
  );
  const [fixedAmount, setFixedAmount] = useState(() => {
    const fare = route && currentFixedFare(data.fares, route.originId, route.destinationId);
    return fare ? String(fare.amountKobo / 100) : "";
  });
  const [distance, setDistance] = useState(route?.distanceKm ?? "");
  const [pricingAreaId, setPricingAreaId] = useState(route?.pricingAreaId ?? "");
  const [published, setPublished] = useState(route?.published ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const { fieldErrors, handleBlur, handleChange, validate } = useBookingValidation();
  const usesDistance = pricingMode === "distance" || !fixedAmount.trim();
  const origin = data.locations.find((location) => location.id === originId);
  const destination = data.locations.find((location) => location.id === destinationId);
  const direction = classifyTransfer(origin, destination);
  const preview = usePreview(
    token,
    originId && destinationId && (usesDistance ? distance.trim() : fixedAmount.trim())
      ? {
          originId,
          destinationId,
          date: today(),
          mode: usesDistance ? "distance" : "fixed",
          ...(usesDistance
            ? { distanceKm: distance || null, pricingAreaId: pricingAreaId || null }
            : { fixedAmountNaira: fixedAmount.trim() }),
        }
      : null,
  );
  const pickups = data.locations.filter((location) =>
    initialType === "standard"
      ? location.category === "place" || isTownHub(location)
      : location.category === initialType,
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !validate(event.currentTarget)) return;
    if (
      (published || (!usesDistance && fixedAmount.trim())) &&
      (preview.pending || !preview.fare)
    ) {
      setError(
        preview.pending
          ? "Wait for the fare preview, then save again."
          : preview.error || "Set a fixed price or distance and rate before publishing.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<ServiceRoute>(`/owner/routes/${route?.id ?? "new"}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: {
          originId,
          destinationId,
          published,
          pricingMode,
          ...(pricingMode === "fixed" ? { fixedAmountNaira: fixedAmount.trim() || null } : {}),
          distanceKm: distance || null,
          pricingAreaId: pricingAreaId || null,
          airportDirection: direction?.endsWith("_airport") ? direction : null,
          hotelDirection: direction?.endsWith("_hotel") ? direction : null,
          restaurantDirection: direction?.endsWith("_restaurant") ? direction : null,
        },
      });
      await onSaved("Route saved.", result);
      onClose();
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <ConfirmationDialog
      open={open}
      title={route ? `${route.originName} → ${route.destinationName}` : "Add route"}
      description="Set the pickup, destination and fare."
      descriptionClassName="sr-only"
      className="route-editor-dialog"
      cancelLabel="Cancel"
      showClose
      busy={busy}
      error={error}
      onClose={onClose}
      footer={
        <button
          type="submit"
          form="route-editor-form"
          className="button button-primary"
          disabled={busy}
        >
          {busy ? "Saving…" : "Save route"}
        </button>
      }
    >
      <form
        id="route-editor-form"
        className="stack-form"
        onSubmit={save}
        onBlur={handleBlur}
        onChange={handleChange}
        noValidate
      >
        <fieldset className="plain-fieldset" disabled={busy}>
          <div className="form-grid">
            <BookingField name="originId" label="Pickup" required error={fieldErrors.originId}>
              <Dropdown
                id="booking-originId"
                name="originId"
                label="Pickup"
                value={originId}
                disabled={Boolean(route)}
                required
                invalid={Boolean(fieldErrors.originId)}
                placeholder="Choose pickup"
                onValueChange={(value) => {
                  setOriginId(value);
                  setDestinationId("");
                }}
                options={(route && origin ? [origin] : pickups).map((location) => ({
                  value: location.id,
                  label: location.name,
                }))}
              />
            </BookingField>
            <BookingField
              name="destinationId"
              label="Destination"
              required
              error={fieldErrors.destinationId}
            >
              <Dropdown
                id="booking-destinationId"
                name="destinationId"
                label="Destination"
                value={destinationId}
                disabled={Boolean(route)}
                required
                invalid={Boolean(fieldErrors.destinationId)}
                placeholder="Choose destination"
                onValueChange={setDestinationId}
                options={data.locations
                  .filter((location) => location.id !== originId)
                  .map((location) => ({ value: location.id, label: location.name }))}
              />
            </BookingField>
            <label>
              Pricing
              <Dropdown
                label="Pricing"
                value={pricingMode}
                onValueChange={(value) => setPricingMode(value as "fixed" | "distance")}
                options={[
                  { value: "fixed", label: "Fixed price" },
                  { value: "distance", label: "By distance" },
                ]}
              />
            </label>
            {pricingMode === "fixed" && (
              <BookingField
                name="fixedAmount"
                label="Fixed price (₦)"
                error={fieldErrors.fixedAmount}
              >
                <input
                  id="booking-fixedAmount"
                  name="fixedAmount"
                  inputMode="decimal"
                  value={fixedAmount}
                  onChange={(event) => setFixedAmount(event.target.value)}
                  pattern="\d+(\.\d{1,2})?"
                  aria-invalid={Boolean(fieldErrors.fixedAmount)}
                  aria-describedby="booking-fixedAmount-help"
                />
              </BookingField>
            )}
            {usesDistance && (
              <>
                <BookingField
                  name="routeDistance"
                  label="Distance (km)"
                  required={published}
                  error={fieldErrors.routeDistance}
                >
                  <input
                    id="booking-routeDistance"
                    name="routeDistance"
                    inputMode="decimal"
                    value={distance}
                    onChange={(event) => setDistance(event.target.value)}
                    required={published}
                    pattern="\d+(\.\d+)?"
                    aria-invalid={Boolean(fieldErrors.routeDistance)}
                    aria-describedby="booking-routeDistance-help"
                  />
                </BookingField>
                <label>
                  Pricing area
                  <Dropdown
                    label="Pricing area"
                    value={pricingAreaId}
                    onValueChange={setPricingAreaId}
                    options={[
                      { value: "", label: "Default rate" },
                      ...data.areas.map((area) => ({ value: area.id, label: area.name })),
                    ]}
                  />
                </label>
              </>
            )}
          </div>
          <Preview value={preview} />
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={published}
              onChange={(event) => setPublished(event.target.checked)}
            />
            Published
          </label>
        </fieldset>
      </form>
    </ConfirmationDialog>
  );
}
