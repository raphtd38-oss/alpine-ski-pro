import { readFile, mkdir, writeFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import { readHouses } from "../src/render/mountains/relief.ts";

export const sitesFor = (edition) => {
  if (edition === "demo") return ["planai"];
  if (edition === "full") return ["planai", "adelboden", "cortina", "wengen"];
  throw Error("Unknown edition");
};

// Use the same binary reader as the skier sees. Do not mix other parts of
// the terrain database (trees, digital elevation grids) into the ODbL export.
export async function records(dir, site) {
  const name = site === "cortina" ? "cortina-veneto" : site;
  const json = async (path) =>
    JSON.parse(await readFile(join(dir, path), "utf8"));
  const terrain = await json("terrain/" + name + ".json");
  const map = await json("mountains/" + site + ".json");
  const data = await readFile(join(dir, "mountains", site + ".bin"));
  if (
    map.site !== site ||
    map.version !== 1 ||
    terrain.crs !== map.crs ||
    !map.houses ||
    !terrain.axis.length
  )
    throw Error("Invalid open data for " + site);
  return {
    site,
    license: "https://opendatacommons.org/licenses/odbl/1-0/",
    attribution:
      "© OpenStreetMap contributors · https://www.openstreetmap.org/copyright · Overture Maps Foundation · https://docs.overturemaps.org/attribution/",
    axisSource: terrain.axisSource,
    buildingSource: "Overture Maps 2026-12-16.0 buildings/building",
    crs: terrain.crs,
    start: terrain.start,
    direction: terrain.direction,
    coordinates:
      "Metres. [E,N] = start + z * direction + x * [-direction[1],direction[0]]. Axis rows [z,x]. House y relative to base, way in radians from +z to +x, long/wide/tall in metres.",
    axis: terrain.axis,
    finishProjectedDistance: terrain.finishProjectedDistance,
    rasterOrigin: [map.east, map.north],
    base: map.base,
    houses: readHouses(map, data),
  };
}
export async function exportData(dir, edition) {
  const dest = join(dir, "open-data");
  await mkdir(dest, { recursive: true });
  for (const [source, file] of [
    ["scripts/mountains/houses.py", "roads.py"],
    ["scripts/odbl/place.py", "place.py"],
  ])
    await copyFile(source, join(dest, file));
  for (const site of sitesFor(edition))
    await writeFile(
      join(dest, site + ".json"),
      JSON.stringify(await records(dir, site)) + "\n",
    );
}
