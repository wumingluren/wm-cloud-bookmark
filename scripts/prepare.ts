// generate stub index.html files for dev entry
import { join } from "node:path";
import fs from "fs-extra";
import chokidar from "chokidar";
import { writeManifest } from "./manifest";
import { extensionDir, isDev, log, port, r } from "./utils";

/**
 * Stub index.html to use Vite in development
 */
async function stubIndexHtml() {
  const views = ["options", "popup", "sidepanel", "newtab"];

  for (const view of views) {
    let data = await fs.readFile(r(`src/${view}/index.html`), "utf-8");
    data = data
      .replace('"./main.ts"', `"http://localhost:${port}/${view}/main.ts"`)
      .replace(
        '<div id="app"></div>',
        '<div id="app">Vite server did not start</div>'
      );
    await fs.outputFile(join(extensionDir, "dist", view, "index.html"), data, "utf-8");
    log("PRE", `stub ${view}`);
  }
}

async function prepare() {
  await writeManifest();
  if (!isDev) return;

  await stubIndexHtml();
  chokidar.watch(r("src/**/*.html")).on("change", () => {
    void stubIndexHtml().catch(console.error);
  });
  chokidar.watch([r("src/manifest.ts"), r("package.json")]).on("change", () => {
    void writeManifest().catch(console.error);
  });
}

void prepare().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
