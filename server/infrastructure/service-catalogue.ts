import { randomUUID } from "node:crypto";
import places from "../data/service-places.json" with { type: "json" };
import hotelData from "../data/umuahia-hotels.json" with { type: "json" };
import restaurantData from "../data/umuahia-restaurants.json" with { type: "json" };
import type { LocationCategory } from "../../shared/contracts.js";
import type { ApplicationDatabase } from "./database.js";
import { TOWN_HUB_NAME } from "../../shared/service-area.js";
import { classifyTransfer } from "../../shared/transfer-routes.js";

interface Venue {
  id: string;
  name: string;
  address: string;
  sourceUrl: string;
}

export function syncServiceCatalogue(database: ApplicationDatabase): void {
  const db = database.connection;
  const version = "service-catalogue-2026-12-12-v2";
  if (db.prepare("SELECT id FROM research_imports WHERE id = ?").get(version)) return;
  database.transaction(() => {
    const now = new Date().toISOString();
    const keep = new Set<string>();
    function location(
      id: string,
      name: string,
      category: LocationCategory,
      address: string,
      sourceUrl = "",
      aliases: string[] = [],
    ) {
      const names = [name, ...aliases].map((value) => value.trim().toLowerCase());
      const existing = db
        .prepare(
          `SELECT id FROM service_locations WHERE id = ? OR lower(trim(name)) IN (${names.map(() => "?").join(",")}) ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, published DESC, created_at, id LIMIT 1`,
        )
        .get(id, ...names, id);
      const savedId = existing ? String(existing.id) : id;
      db.prepare(
        "INSERT INTO service_locations (id, name, landmark, maps_url, published, created_at, category, research_area, research_category, research_source_url) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, archived=0, landmark=CASE WHEN service_locations.landmark='' THEN excluded.landmark ELSE service_locations.landmark END, maps_url=CASE WHEN service_locations.maps_url='' THEN excluded.maps_url ELSE service_locations.maps_url END, research_source_url=CASE WHEN excluded.research_source_url!='' THEN excluded.research_source_url ELSE service_locations.research_source_url END",
      ).run(
        savedId,
        name,
        address,
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`,
        now,
        category,
        "Abia State",
        category,
        sourceUrl,
      );
      keep.add(savedId);
      return savedId;
    }
    const placeIds = places.map((place) =>
      location(`place-${place.id}`, place.name, "place", "Abia State, Nigeria", "", place.aliases),
    );
    const town = location("hotel-town-umuahia", "Umuahia", "area", "Umuahia, Abia State");
    for (const category of ["hotel", "restaurant"] as const) {
      const venues: Venue[] = category === "hotel" ? hotelData.hotels : restaurantData.restaurants;
      for (const venue of venues) {
        const venueId = location(
          `${category}-${venue.id}`,
          venue.name,
          category,
          venue.address,
          venue.sourceUrl,
        );
        for (const direction of [`to_${category}`, `from_${category}`]) {
          const [origin, destination] = direction.startsWith("to_")
            ? [town, venueId]
            : [venueId, town];
          const existing = db
            .prepare("SELECT id FROM service_routes WHERE origin_id = ? AND destination_id = ?")
            .get(origin, destination);
          // Only the column name is selected here; all values remain bound SQL parameters.
          db.prepare(
            `INSERT INTO service_routes (id, origin_id, destination_id, published, ${category}_direction, source_url, source_label, collected_at, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?) ON CONFLICT(origin_id, destination_id) DO UPDATE SET ${category}_direction=excluded.${category}_direction, airport_direction=NULL, ${category === "hotel" ? "restaurant" : "hotel"}_direction=NULL`,
          ).run(
            existing ? String(existing.id) : `${category}-umuahia-${venue.id}-${direction}`,
            origin,
            destination,
            direction,
            venue.sourceUrl,
            venue.sourceUrl
              ? `Umuahia ${category} directory`
              : "Name and landmark supplied by user",
            hotelData.collectedAt,
            now,
          );
        }
      }
    }
    // Keep airport service endpoints while replacing the general-place catalogue.
    const airportRoutes = db
      .prepare(
        "SELECT origin_id, destination_id, airport_direction FROM service_routes WHERE airport_direction IS NOT NULL",
      )
      .all();
    for (const route of airportRoutes) {
      const airportId = String(
        route.airport_direction === "to_airport" ? route.destination_id : route.origin_id,
      );
      const areaId = String(
        route.airport_direction === "to_airport" ? route.origin_id : route.destination_id,
      );
      keep.add(airportId);
      keep.add(areaId);
      db.prepare("UPDATE service_locations SET category='airport', archived=0 WHERE id=?").run(
        airportId,
      );
      if (!placeIds.includes(areaId))
        db.prepare("UPDATE service_locations SET category='area', archived=0 WHERE id=?").run(
          areaId,
        );
    }
    // Preserve records for booking history; excluded locations disappear from current catalogues.
    db.prepare(
      `UPDATE service_locations SET archived=1, published=0 WHERE id NOT IN (${Array.from(keep, () => "?").join(",")})`,
    ).run(...keep);
    for (const origin of placeIds)
      for (const destination of placeIds) {
        if (origin === destination) continue;
        db.prepare(
          "INSERT OR IGNORE INTO service_routes (id, origin_id, destination_id, published, updated_at) VALUES (?, ?, ?, 0, ?)",
        ).run(randomUUID(), origin, destination, now);
      }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(version, "user-approved-places-hotels-restaurants", now);
  });
}

// Apply later additions without rerunning the catalogue replacement or archiving admin additions.
export function addRestaurantLocations(database: ApplicationDatabase): void {
  const db = database.connection;
  const version = "restaurant-additions-2026-12-12-v1";
  if (db.prepare("SELECT id FROM research_imports WHERE id = ?").get(version)) return;
  const addedIds = new Set([
    "chicken-republic-azikiwe",
    "jovit-bank-road",
    "jovit-bca-road",
    "market-square",
  ]);
  database.transaction(() => {
    const now = new Date().toISOString();
    const town = db
      .prepare(
        "SELECT l.id FROM service_locations l WHERE l.archived=0 AND (l.id='hotel-town-umuahia' OR lower(trim(l.name))='umuahia' OR (l.category='area' AND EXISTS (SELECT 1 FROM service_routes r WHERE r.origin_id=l.id AND r.restaurant_direction='to_restaurant'))) ORDER BY CASE WHEN lower(trim(l.name))='umuahia' THEN 0 ELSE 1 END, l.created_at, l.id LIMIT 1",
      )
      .get();
    if (!town) throw new Error("The Umuahia service area is required before adding restaurants.");
    const townId = String(town.id);
    for (const venue of restaurantData.restaurants.filter((item) => addedIds.has(item.id))) {
      const existing = db
        .prepare(
          "SELECT id FROM service_locations WHERE id=? OR lower(trim(name))=lower(?) ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END, created_at, id LIMIT 1",
        )
        .get(`restaurant-${venue.id}`, venue.name, `restaurant-${venue.id}`);
      const id = existing ? String(existing.id) : `restaurant-${venue.id}`;
      db.prepare(
        "INSERT INTO service_locations (id, name, landmark, maps_url, published, created_at, category, research_area, research_category, research_source_url) VALUES (?, ?, ?, ?, 0, ?, 'restaurant', 'Umuahia', 'restaurant', ?) ON CONFLICT(id) DO UPDATE SET category='restaurant', archived=0",
      ).run(
        id,
        venue.name,
        venue.address,
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${venue.address}`)}`,
        now,
        venue.sourceUrl,
      );
      for (const direction of ["to_restaurant", "from_restaurant"] as const) {
        const [origin, destination] = direction === "to_restaurant" ? [townId, id] : [id, townId];
        db.prepare(
          "INSERT INTO service_routes (id, origin_id, destination_id, published, restaurant_direction, source_url, source_label, collected_at, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?) ON CONFLICT(origin_id, destination_id) DO UPDATE SET restaurant_direction=excluded.restaurant_direction, airport_direction=NULL, hotel_direction=NULL",
        ).run(
          `restaurant-umuahia-${venue.id}-${direction}`,
          origin,
          destination,
          direction,
          venue.sourceUrl,
          venue.sourceUrl ? "Umuahia restaurant directory" : "Branch and road supplied by user",
          restaurantData.collectedAt,
          now,
        );
      }
    }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(version, "four-additional-restaurant-locations", now);
  });
}

export function enableInterchangeableRoutes(database: ApplicationDatabase): void {
  const db = database.connection;
  const version = "interchangeable-town-routes-2026-12-12-v1";
  if (db.prepare("SELECT id FROM research_imports WHERE id=?").get(version)) return;
  database.transaction(() => {
    const now = new Date().toISOString();
    const town = db
      .prepare(
        "SELECT id FROM service_locations WHERE archived=0 AND (name=? OR lower(trim(name))='umuahia' OR id='hotel-town-umuahia') ORDER BY CASE WHEN name=? THEN 0 ELSE 1 END, created_at, id LIMIT 1",
      )
      .get(TOWN_HUB_NAME, TOWN_HUB_NAME);
    if (!town) throw new Error("The Umuahia service area is required before configuring routes.");
    const townId = String(town.id);
    db.prepare("UPDATE service_locations SET name=?, category='area' WHERE id=?").run(
      TOWN_HUB_NAME,
      townId,
    );
    const locations = db
      .prepare(
        "SELECT id, category FROM service_locations WHERE archived=0 AND (category IN ('place','hotel','restaurant','airport') OR id=?) ORDER BY id",
      )
      .all(townId);
    for (const origin of locations)
      for (const destination of locations) {
        if (origin.id === destination.id) continue;
        const direction = classifyTransfer(
          { category: String(origin.category) as LocationCategory },
          { category: String(destination.category) as LocationCategory },
        );
        db.prepare(
          "INSERT OR IGNORE INTO service_routes (id, origin_id, destination_id, published, airport_direction, hotel_direction, restaurant_direction, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)",
        ).run(
          randomUUID(),
          String(origin.id),
          String(destination.id),
          direction?.endsWith("_airport") ? direction : null,
          direction?.endsWith("_hotel") ? direction : null,
          direction?.endsWith("_restaurant") ? direction : null,
          now,
        );
      }
    db.prepare(
      "INSERT INTO research_imports (id, source_sha256, imported_at) VALUES (?, ?, ?)",
    ).run(version, "all-location-pairs-with-umuahia-town-default", now);
  });
}
