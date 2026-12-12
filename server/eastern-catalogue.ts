import catalogueData from "./data/eastern-locations.json" with { type: "json" };
import type { ApplicationDatabase as Database } from "./infrastructure/database.js";
import type { Repository } from "./infrastructure/repository.js";
import type { PricingService } from "./pricing.js";
import { localPickupParts } from "../shared/scheduling.js";
import type { MapPoint, ServiceLocation } from "../shared/contracts.js";
import type { RoadRouting } from "./road-routing.js";
import { formatCoordinates, parseCoordinates, pointMapUrl } from "../shared/map-points.js";
import { HttpError } from "./errors.js";
import { isTownHub } from "../shared/service-area.js";
import { randomUUID } from "node:crypto";
import { BRAND_CONFIG } from "../shared/config.js";

interface CatalogueEntry {
  location: ServiceLocation;
  point: MapPoint;
}

const source = catalogueData as {
  id: string;
  collectedAt: string;
  locations: {
    osmId: number;
    name: string;
    latitude: number;
    longitude: number;
    sourceUrl: string;
  }[];
};

export function importEasternCatalogue(database: Database): void {
  const db = database.connection;
  if (db.prepare("SELECT id FROM research_imports WHERE id = ?").get(source.id)) return;
  return database.transaction(() => {
    const entries = source.locations.map((item) => {
      const old = db
        .prepare(
          "SELECT id FROM service_locations WHERE lower(trim(name)) = lower(?) ORDER BY created_at, id LIMIT 1",
        )
        .get(item.name);
      const id = old ? String(old.id) : `osm-node-${item.osmId}`;
      db.prepare(
        "INSERT OR IGNORE INTO service_locations (id, name, landmark, maps_url, coordinates, published, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
      ).run(
        id,
        item.name,
        "South-East Nigeria · town centre",
        pointMapUrl(item),
        formatCoordinates(item),
        new Date().toISOString(),
      );
      db.prepare(
        "UPDATE service_locations SET coordinates = ? WHERE id = ? AND coordinates = ''",
      ).run(formatCoordinates(item), id);
      return { id, item };
    });
    for (const origin of entries)
      for (const destination of entries) {
        if (origin.id === destination.id) continue;
        db.prepare(
          "INSERT OR IGNORE INTO service_routes (id, origin_id, destination_id, published, source_url, source_label, collected_at, distance_note, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)",
        ).run(
          `eastern-${origin.item.osmId}-${destination.item.osmId}`,
          origin.id,
          destination.id,
          origin.item.sourceUrl,
          "OpenStreetMap town centres; road distance pending",
          source.collectedAt,
          "Draft. Road distance and service coverage need admin review.",
          new Date().toISOString(),
        );
      }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(source.id, "public-osm-node-centres", new Date().toISOString());
  });
}

export class EasternCatalogue {
  private busy = false;
  constructor(
    private readonly database: Database,
    private readonly repository: Repository,
    private readonly services: { routing: RoadRouting; pricing: PricingService },
  ) {}

  overview() {
    const entries = this.entries();
    return {
      locations: entries.length,
      missingPins:
        this.repository
          .listLocations()
          .filter((location) => location.category !== "area" || isTownHub(location)).length -
        entries.length,
      possibleRoutes: entries.length * (entries.length - 1),
      configured: this.services.routing.configured(),
      source: "Saved location pins",
      collectedAt: source.collectedAt,
    };
  }

  initializeSavedPrices(): void {
    const version = "kilometre-price-prefill-2026-12-12-v1";
    const db = this.database.connection;
    if (db.prepare("SELECT id FROM research_imports WHERE id=?").get(version)) return;
    this.database.transaction(() => {
      this.prefillAndActivateSavedRoutes();
      db.prepare(
        "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
      ).run(version, "saved-kilometres-and-configured-rates", new Date().toISOString());
    });
  }

  async calculateAndActivate() {
    if (this.busy)
      throw new HttpError(
        409,
        "Catalogue distances are already being calculated. Refresh shortly.",
      );
    this.busy = true;
    try {
      const initial = this.prefillAndActivateSavedRoutes();
      const entries = this.entries();
      let distances = { updated: 0, preserved: 0, unavailable: 0 };
      let warning = "";
      const pinned = new Set(entries.map((entry) => entry.location.id));
      const needsCalculation = this.services.pricing
        .routes()
        .some(
          (route) =>
            !route.distanceKm && pinned.has(route.originId) && pinned.has(route.destinationId),
        );
      if (needsCalculation) {
        try {
          const matrix = await this.services.routing.matrix(entries.map((item) => item.point));
          distances = this.saveMatrix(entries, matrix);
        } catch (failure) {
          if (!(failure instanceof HttpError)) throw failure;
          warning = failure.message;
        }
      }
      const final = this.prefillAndActivateSavedRoutes();
      return {
        ...distances,
        prefilled: initial.prefilled + final.prefilled,
        published: initial.published + final.published,
        unpriced: final.unpriced,
        missingPins: this.overview().missingPins,
        ...(warning ? { warning } : {}),
      };
    } finally {
      this.busy = false;
    }
  }

  private entries(): CatalogueEntry[] {
    return this.repository.listLocations().flatMap((location) => {
      if (location.category === "area" && !isTownHub(location)) return [];
      const point = parseCoordinates(location.coordinates);
      return point ? [{ location, point }] : [];
    });
  }

  private saveMatrix(entries: CatalogueEntry[], matrix: (number | null)[][]) {
    const db = this.database.connection;
    let updated = 0,
      preserved = 0,
      unavailable = 0;
    return this.database.transaction(() => {
      entries.forEach((origin, i) =>
        entries.forEach((destination, j) => {
          if (i === j) return;
          const meters = matrix[i]?.[j];
          if (!meters || meters > 1_500_000) {
            unavailable += 1;
            return;
          }
          this.services.routing.saveDistance(origin.point, destination.point, meters);
          const row = db
            .prepare(
              "UPDATE service_routes SET distance_km=?, source_label=?, distance_note=?, updated_at=? WHERE origin_id=? AND destination_id=? AND distance_km IS NULL RETURNING id",
            )
            .get(
              (meters / 1000).toFixed(3),
              "OpenRouteService driving-car · OpenStreetMap",
              "Road distance between saved map pins. Review service coverage before publishing.",
              new Date().toISOString(),
              origin.location.id,
              destination.location.id,
            );
          if (row) updated += 1;
          else preserved += 1;
        }),
      );
      return { updated, preserved, unavailable };
    });
  }
  prefillAndActivateSavedRoutes(): { prefilled: number; published: number; unpriced: number } {
    const { date } = localPickupParts(new Date().toISOString());
    const db = this.database.connection;
    const routes = this.services.pricing.routes();
    const fixedPairs = new Set(
      this.repository
        .listFares()
        .filter((fare) => fare.active)
        .map((fare) => JSON.stringify([fare.originId, fare.destinationId])),
    );
    let published = 0,
      prefilled = 0,
      unpriced = 0;
    return this.database.transaction(() => {
      for (const route of routes) {
        if (
          route.pricingMode !== "distance" &&
          route.distanceKm &&
          !fixedPairs.has(JSON.stringify([route.originId, route.destinationId]))
        ) {
          try {
            const fare = this.services.pricing.preview({
              originId: route.originId,
              destinationId: route.destinationId,
              date,
              mode: "distance",
            });
            this.repository.saveFare({
              id: randomUUID(),
              originId: route.originId,
              destinationId: route.destinationId,
              amountKobo: fare.amountKobo,
              currency: BRAND_CONFIG.currency,
              effectiveFrom: date,
              active: true,
            });
            prefilled += 1;
          } catch (failure) {
            if (!(failure instanceof HttpError && failure.status === 400)) throw failure;
          }
        }
        try {
          this.services.pricing.preview({
            originId: route.originId,
            destinationId: route.destinationId,
            date,
          });
        } catch (failure) {
          if (failure instanceof HttpError && failure.status === 400) {
            unpriced += 1;
            continue;
          }
          throw failure;
        }
        if (!route.published) {
          db.prepare("UPDATE service_routes SET published=1 WHERE id=?").run(route.id);
          db.prepare("UPDATE service_locations SET published=1 WHERE id IN (?, ?)").run(
            route.originId,
            route.destinationId,
          );
          published += 1;
        }
      }
      return { prefilled, published, unpriced };
    });
  }
}
