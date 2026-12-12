import type { CustomerRoute, ServiceLocation, TransferDirection } from "../../shared/contracts";
import {
  TRANSFER_DIRECTION_LABELS,
  routeType,
  transferDirection,
  transferRouteKey,
} from "../../shared/transfer-routes";
import type { BookingFieldErrors, BookingFormValues } from "../booking-form";
import { BookingField } from "./BookingField";
import { Dropdown } from "./Dropdown";

export type TransferJourneyChange = (
  name: "journeyType" | "transferRoute" | "transferDirection",
  value: Partial<Pick<BookingFormValues, "journeyType" | "transferRoute" | "transferDirection">>,
) => void;

export function TransferJourneyFields({
  form,
  routes,
  locations,
  errors,
  onChange,
}: {
  form: BookingFormValues;
  routes: CustomerRoute[];
  locations: ServiceLocation[];
  errors: BookingFieldErrors;
  onChange: TransferJourneyChange;
}) {
  const typeRoutes = routes.filter((route) => routeType(route) === form.journeyType);
  const names = new Map(locations.map((location) => [location.id, location.name]));
  const options = Array.from(
    new Map(
      typeRoutes.map((route) => {
        const from = transferDirection(route)?.startsWith("from_");
        const label = from
          ? `${names.get(route.destinationId)} → ${names.get(route.originId)}`
          : `${names.get(route.originId)} → ${names.get(route.destinationId)}`;
        const key = transferRouteKey(route);
        return [key, { value: key, label }] as const;
      }),
    ).values(),
  ).sort((a, b) => a.label.localeCompare(b.label));
  const selected = typeRoutes.filter((route) => transferRouteKey(route) === form.transferRoute);
  const place = form.journeyType === "standard" ? "airport" : form.journeyType;
  const label = `${place.charAt(0).toUpperCase()}${place.slice(1)} route`;
  const directions = [`to_${place}`, `from_${place}`] as TransferDirection[];
  return (
    <>
      <fieldset className="contact-method-choice journey-type-choice">
        <legend>Ride type</legend>
        <div>
          {(
            [
              ["standard", "Regular ride"],
              ["airport", "Airport routes"],
              ["hotel", "Hotel routes"],
              ["restaurant", "Restaurant routes"],
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="journeyType"
                value={value}
                checked={form.journeyType === value}
                onChange={() => onChange("journeyType", { journeyType: value })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {form.journeyType === "airport" && (
        <>
          <div className="booking-fields-row">
            <BookingField name="transferRoute" label={label} required error={errors.transferRoute}>
              <Dropdown
                id="booking-transferRoute"
                name="transferRoute"
                label={label}
                value={form.transferRoute}
                required
                invalid={Boolean(errors.transferRoute)}
                describedBy="booking-transferRoute-help"
                placeholder={`Choose ${place} route`}
                options={options}
                onValueChange={(value) => onChange("transferRoute", { transferRoute: value })}
              />
            </BookingField>
            <BookingField
              name="transferDirection"
              label="Travel direction"
              required
              error={errors.transferDirection}
            >
              <Dropdown
                id="booking-transferDirection"
                name="transferDirection"
                label="Travel direction"
                value={form.transferDirection}
                required
                invalid={Boolean(errors.transferDirection)}
                describedBy="booking-transferDirection-help"
                placeholder="Choose direction"
                options={directions.map((direction) => ({
                  value: direction,
                  label: TRANSFER_DIRECTION_LABELS[direction],
                  disabled: !selected.some((route) => transferDirection(route) === direction),
                }))}
                onValueChange={(value) =>
                  onChange("transferDirection", { transferDirection: value as TransferDirection })
                }
              />
            </BookingField>
          </div>
          {!options.length && (
            <p className="field-help" role="status">
              No {place} routes are available yet.
            </p>
          )}
          {form.originId && form.destinationId && (
            <p className="field-help" aria-live="polite">
              Pickup: {names.get(form.originId)} · Destination: {names.get(form.destinationId)}
            </p>
          )}
        </>
      )}
    </>
  );
}
