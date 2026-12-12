import type {
  CustomerRoute,
  JourneyType,
  TransferDirection,
  ServiceLocation,
} from "./contracts.js";

export const TRANSFER_DIRECTION_LABELS: Record<TransferDirection, string> = {
  to_airport: "To the airport",
  from_airport: "From the airport",
  to_hotel: "To the hotel",
  from_hotel: "From the hotel",
  to_restaurant: "To the restaurant",
  from_restaurant: "From the restaurant",
};

export function routeType(route: CustomerRoute): JourneyType {
  return route.airportDirection
    ? "airport"
    : route.hotelDirection
      ? "hotel"
      : route.restaurantDirection
        ? "restaurant"
        : "standard";
}

export function transferDirection(route: CustomerRoute): TransferDirection | undefined {
  return route.airportDirection ?? route.hotelDirection ?? route.restaurantDirection ?? undefined;
}

export function transferRouteKey(route: CustomerRoute): string {
  const from = transferDirection(route)?.startsWith("from_");
  return JSON.stringify(
    from ? [route.destinationId, route.originId] : [route.originId, route.destinationId],
  );
}

export function classifyTransfer(
  origin: Pick<ServiceLocation, "category"> | undefined,
  destination: Pick<ServiceLocation, "category"> | undefined,
): TransferDirection | null {
  for (const category of ["airport", "hotel", "restaurant"] as const) {
    if (origin?.category === category) return `from_${category}`;
    if (destination?.category === category) return `to_${category}`;
  }
  return null;
}
