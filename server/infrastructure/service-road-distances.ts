import { createHash } from "node:crypto";
import roadData from "../data/service-road-distances.json" with { type: "json" };
import { formatCoordinates, parseCoordinates } from "../../shared/map-points.js";
import type { ApplicationDatabase } from "./database.js";

export function importServiceRoadDistances(database: ApplicationDatabase): void {
  const db = database.connection;
  if (db.prepare("SELECT id FROM research_imports WHERE id=?").get(roadData.id)) return;
  database.transaction(() => {
    const locations = roadData.locations.map((reference) => {
      const location = db
        .prepare("SELECT id, coordinates FROM service_locations WHERE name=? AND archived=0")
        .get(reference.name);
      const point = location && parseCoordinates(String(location.coordinates));
      // A staff-adjusted pin must not inherit a distance calculated for another point.
      return point && formatCoordinates(point) === reference.coordinates ? location : undefined;
    });
    for (const route of roadData.routes) {
      const origin = locations[route.origin];
      const destination = locations[route.destination];
      if (!origin || !destination) continue;
      db.prepare(
        "UPDATE service_routes SET distance_km=?, source_label=?, collected_at=?, updated_at=? WHERE origin_id=? AND destination_id=? AND distance_km IS NULL",
      ).run(
        route.distanceKm,
        "OpenRouteService driving-car · OpenStreetMap",
        roadData.calculatedAt,
        new Date().toISOString(),
        String(origin.id),
        String(destination.id),
      );
    }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(
      roadData.id,
      createHash("sha256").update(JSON.stringify(roadData)).digest("hex"),
      new Date().toISOString(),
    );
  });
}
