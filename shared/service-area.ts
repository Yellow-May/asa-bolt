export const TOWN_HUB_NAME = "Umuahia Town";

export function isTownHub(location: { name: string }): boolean {
  return location.name === TOWN_HUB_NAME;
}
