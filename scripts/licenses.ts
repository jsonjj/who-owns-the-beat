import { readFileSync, writeFileSync } from "node:fs";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
  packages: Record<
    string,
    { name?: string; version?: string; license?: string; resolved?: string }
  >;
};
const items = Object.entries(lock.packages)
  .filter(([path]) => path)
  .map(([path, p]) => ({
    name: p.name || path.split("node_modules/").at(-1),
    version: p.version,
    license: p.license || "See upstream package license",
    source: p.resolved,
  }))
  .sort((a, b) => String(a.name).localeCompare(String(b.name)));
writeFileSync(
  "docs/dependency-licenses.json",
  JSON.stringify(
    {
      note: "Dependency metadata from the pinned npm lockfile. Fonts have separate OFL notices in their packages. No third-party musical recordings are included.",
      packages: items,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Recorded ${items.length} pinned dependency license entries.`);
