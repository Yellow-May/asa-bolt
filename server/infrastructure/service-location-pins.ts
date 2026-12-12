import { createHash } from "node:crypto";
import pinData from "../data/service-location-pins.json" with { type: "json" };
import { formatCoordinates, pointMapUrl } from "../../shared/map-points.js";
import type { ApplicationDatabase } from "./database.js";

export function importServiceLocationPins(database: ApplicationDatabase): void {
  const db = database.connection;
  if (db.prepare("SELECT id FROM research_imports WHERE id=?").get(pinData.id)) return;
  database.transaction(() => {
    for (const pin of pinData.pins) {
      db.prepare(
        "UPDATE service_locations SET coordinates=?, maps_url=CASE WHEN maps_url='' THEN ? ELSE maps_url END, research_source_url=CASE WHEN research_source_url='' THEN ? ELSE research_source_url END WHERE name=? AND category=? AND archived=0 AND trim(coordinates)=''",
      ).run(formatCoordinates(pin), pointMapUrl(pin), pin.sources[0], pin.name, pin.category);
    }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(
      pinData.id,
      createHash("sha256").update(JSON.stringify(pinData)).digest("hex"),
      new Date().toISOString(),
    );
  });
}
