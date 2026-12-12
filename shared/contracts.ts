import type { Actor, BookingStatus, RequestStatus } from "./config.js";
import type { EmailState } from "./notifications.js";

export interface ServiceLocation {
  category?: LocationCategory;
  archived?: boolean;
  id: string;
  name: string;
  landmark: string;
  mapsUrl: string;
  coordinates: string;
  published: boolean;
  researchId?: string;
  researchArea?: string;
  researchCategory?: string;
  researchSourceUrl?: string;
}

export type LocationCategory = "place" | "hotel" | "restaurant" | "airport" | "area";

export interface OperatingSchedule {
  id: string;
  dayOfWeek: number;
  dayLabel: string;
  startTime: string;
  endTime: string;
  active: boolean;
}

export interface ScheduleException {
  id: string;
  date: string;
  note: string;
  closed: boolean;
}

export interface FareRule {
  id: string;
  originId: string;
  destinationId: string;
  amountKobo: number;
  currency: string;
  effectiveFrom: string;
  active: boolean;
  originName?: string;
  destinationName?: string;
  roundedAmountKobo?: number;
}

export interface AvailableSchedule {
  date: string;
  startTime: string;
  endTime: string;
  label: string;
}

export interface FarePreview {
  amountKobo: number;
  currency: string;
  originName: string;
  destinationName: string;
  pricing?: PricingBreakdown;
}

export interface PricingBreakdown {
  restaurantDirection?: RestaurantDirection | null;
  hotelDirection?: HotelDirection | null;
  airportDirection?: AirportDirection | null;
  routeId: string;
  method: "fixed" | "distance";
  distanceKm: string | null;
  ratePerKm: string | null;
  fixedAmountNaira: string | null;
  fixedRuleId: string | null;
  unroundedNaira: string;
  roundingNaira: 50;
  pricingAreaId?: string | null;
  pricingAreaName?: string | null;
  rateSource?: "fixed" | "area" | "default";
}

export interface PricingArea {
  id: string;
  name: string;
  ratePerKm: string | null;
}

export interface ServiceRoute {
  pricingMode?: "fixed" | "distance";
  restaurantDirection?: RestaurantDirection | null;
  hotelDirection?: HotelDirection | null;
  airportDirection?: AirportDirection | null;
  id: string;
  originId: string;
  destinationId: string;
  originName: string;
  destinationName: string;
  distanceKm: string | null;
  published: boolean;
  researchDistanceKm: string | null;
  sourceUrl: string;
  sourceLabel: string;
  collectedAt: string;
  sourcePairKey: string;
  sourceRow: number | null;
  distanceNote: string;
  pricingAreaId: string | null;
}

export type AirportDirection = "to_airport" | "from_airport";
export type HotelDirection = "to_hotel" | "from_hotel";
export type RestaurantDirection = "to_restaurant" | "from_restaurant";
export type TransferDirection = AirportDirection | HotelDirection | RestaurantDirection;
export type JourneyType = "standard" | "airport" | "hotel" | "restaurant";
export type CustomerRoute = Pick<
  ServiceRoute,
  | "id"
  | "originId"
  | "destinationId"
  | "airportDirection"
  | "hotelDirection"
  | "restaurantDirection"
>;

export interface PricingSettings {
  defaultRatePerKm: string | null;
}

export interface PricingOverview {
  settings: PricingSettings;
  areas: PricingArea[];
  routes: ServiceRoute[];
  fares: FareRule[];
  locations: ServiceLocation[];
  research: {
    workbook: string;
    sha256: string;
    collectionDate: string;
    locationCount: number;
    routePairCount: number;
    directionalRouteCount: number;
    suggestedRatePerKm: string;
  };
}

export interface BookingStatusEvent {
  fromStatus: BookingStatus | "";
  toStatus: BookingStatus;
  reason: string;
  actor: Actor;
  createdAt: string;
}

export interface OfferPreview {
  amountNaira: string;
  roundedAmountKobo: number;
}

export interface PriceOffer extends OfferPreview {
  note: string;
}

export interface BookingScheduleEvent {
  id: string;
  fromPickupAt: string;
  toPickupAt: string;
  fromReservedMinutes: number | null;
  toReservedMinutes: number | null;
  reason: string;
  actor: "owner";
  createdAt: string;
}

export interface RideConflict {
  id: string;
  reference: string;
  pickupAt: string;
  route: string;
  kind: "same_pickup" | "same_day";
}

export interface ConflictReview {
  conflicts: RideConflict[];
  token: string;
}

export interface Booking {
  id: string;
  reference: string;
  accessToken: string;
  customerName: string;
  phone: string;
  email?: string;
  whatsappNumber?: string;
  whatsappUpdates?: boolean;
  whatsappConsentAt?: string;
  whatsappOptOutAt?: string;
  rejectionReason?: string;
  origin: ServiceLocation;
  destination: ServiceLocation;
  pickupNote: string;
  pickupAt: string;
  reservedMinutes?: number | null;
  scheduleRevision?: number;
  scheduleEvents?: BookingScheduleEvent[];
  fare: FarePreview;
  offer?: PriceOffer;
  agreedAmountKobo?: number;
  status: BookingStatus;
  cancellationReason: string;
  notificationStatus: string;
  customerEmailStatus?: EmailState;
  createdAt: string;
  events: BookingStatusEvent[];
}

export type ContactMethod = "email" | "whatsapp";

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface RoadDistance {
  distanceKm: string;
  provider: "openrouteservice" | "catalogue";
  calculatedAt: string;
}

export interface RoutePricePreview {
  fare: FarePreview;
  previousAmountKobo?: number;
  calculated: boolean;
}

export interface LocationRequestTrip {
  origin: string;
  destination: string;
  pickupAt: string;
  pickupNote: string;
  customLocations?: string[];
  originPin?: MapPoint;
  destinationPin?: MapPoint;
}

export interface LocationRequest {
  id: string;
  requesterName: string;
  phone: string;
  email?: string;
  trip?: LocationRequestTrip;
  idempotencyKey?: string;
  locationName: string;
  landmark: string;
  mapsUrl: string;
  status: RequestStatus;
  responseNote: string;
  createdAt: string;
}

export interface BookingCreationInput {
  contactMethod?: ContactMethod;
  idempotencyKey: string;
  customerName?: string;
  phone?: string;
  email?: string;
  whatsappNumber?: string;
  whatsappUpdates?: boolean;
  whatsappConsentAt?: string;
  whatsappOptOutAt?: string;
  quotedAmountKobo?: number;
  priceChoice?: "accept" | "negotiate";
  proposedAmountNaira?: string;
  proposedAmountKobo?: number;
  negotiationNote?: string;
  originId: string;
  destinationId: string;
  pickupAt: string;
  pickupNote: string;
}

export interface BookingAccessResponse {
  booking: Booking;
  statusUrl: string;
}

export interface OwnerSession {
  token: string;
  expiresAt: number;
}

export interface RequestHistory {
  email: string;
  contact?: string;
  contactMethod?: ContactMethod;
  locationRequests?: LocationRequest[];
  bookings: Booking[];
  expiresAt: number;
}
