import type { ApplicationDatabase } from "./database.js";

// Drafts have no assumed fare or distance. Admins price and publish each direction.
export function seedAirportRoutes(database: ApplicationDatabase): void {
  const db = database.connection;
  const importId = "airport-routes-v1";
  if (db.prepare("SELECT id FROM research_imports WHERE id = ?").get(importId)) return;
  database.transaction(() => {
    const now = new Date().toISOString();
    const location = (key: string, name: string) => {
      const existing = db
        .prepare("SELECT id FROM service_locations WHERE lower(trim(name)) = lower(?) LIMIT 1")
        .get(name);
      if (existing) return String(existing.id);
      const id = `airport-location-${key}`;
      db.prepare(
        "INSERT INTO service_locations (id, name, landmark, published, created_at) VALUES (?, ?, ?, 0, ?)",
      ).run(id, name, name, now);
      return id;
    };
    const abia = location("abia", "Abia");
    for (const [key, name] of [
      ["enugu", "Enugu Airport"],
      ["ph", "PH Airport"],
      ["owerri", "Owerri Airport"],
    ]) {
      const airport = location(key, name);
      for (const direction of ["to_airport", "from_airport"] as const) {
        const [origin, destination] =
          direction === "to_airport" ? [abia, airport] : [airport, abia];
        const existing = db
          .prepare("SELECT id FROM service_routes WHERE origin_id = ? AND destination_id = ?")
          .get(origin, destination);
        if (existing) {
          db.prepare("UPDATE service_routes SET airport_direction = ? WHERE id = ?").run(
            direction,
            String(existing.id),
          );
        } else {
          db.prepare(
            "INSERT INTO service_routes (id, origin_id, destination_id, published, airport_direction, updated_at) VALUES (?, ?, ?, 0, ?, ?)",
          ).run(`airport-abia-${key}-${direction}`, origin, destination, direction, now);
        }
      }
    }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(importId, "admin-managed-airport-routes", now);
  });
}
