// Build the GitHub Pages version from the same UI as the Spring application.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const web = path.join(root, "server/src/main/resources/static");
const file = (name) => readFileSync(path.join(web, name), "utf8");
const uri = (name, type) =>
  "data:" + type + ";base64," + readFileSync(path.join(web, name)).toString("base64");
const logo = uri("mark.svg", "image/svg+xml");
const css = file("style.css")
  .replace("/inter.woff2", uri("inter.woff2", "font/woff2"))
  .replace("hills.svg", uri("hills.svg", "image/svg+xml"));
const iconset = file("icons.svg")
  .replaceAll('<symbol id="', '<symbol id="csicon-')
  .replace(
    "<svg ",
    '<svg style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" ',
  );
function section(s, start, end, content) {
  const a = s.indexOf(start),
    b = s.indexOf(end, a);
  if (a < 0 || b < 0) throw Error("UI changed. Update the browser build for " + start);
  return s.slice(0, a) + content + "\n" + s.slice(b);
}
const localDemo = {
  name: "isolated-demo",
  setup(b) {
    b.onLoad({ filter: /(ui|app|charts|forms)\.js$/ }, ({ path: filename }) => {
      if (path.dirname(filename) !== web) return;
      const name = path.basename(filename);
      let s = file(name);
      if (name === "ui.js") {
        s = section(
          s,
          "export async function api(",
          "export const post =",
          'import {api} from "./store.mjs"; export {api};',
        )
          .replaceAll("/icons.svg#", "#csicon-")
          .replaceAll("/mark.svg", logo);
      }
      if (name === "app.js") {
        s = section(
          s,
          "function login()",
          "async function start(",
          [
            "let signedOut=false;",
            'function login(){state.me=null;$("#app").innerHTML=`<main class="login"><section class="panel" id="login">${brand}<h1>Explore CareSync</h1><p>Choose a role to continue. Use fictional data only. Changes stay in this tab.</p><div class="buttons">${demoButtons()}</div></section></main>`;}',
          ].join("\n"),
        );
        // Repository preview services can set a base URL that would send fragment links
        // to the raw source. Keep hash navigation in the current document.
        s = s
          .replace(
            "if (anchor.hash && anchor.hash === location.hash) route();",
            'if (anchor.getAttribute("href")?.startsWith("#")) { e.preventDefault(); if(anchor.hash===location.hash)route();else location.hash=anchor.hash; }',
          )
          .replaceAll("sessionStorage.signedOut", "signedOut")
          .replaceAll("delete signedOut;", "signedOut=false;")
          .replace('location.replace("/");', "login();")
          .replace(
            'history.replaceState(null, "", "#dashboard");',
            'if(location.hash!=="#dashboard")location.hash="dashboard";',
          )
          .replace("Fictional patient data", "Fictional data · This tab only")
          .replace('href="/"', 'href="./"');
        s = section(s, 'if (f.id === "login")', 'if (f.id === "filters")', "");
        s =
          'import {exportCsv} from "./store.mjs";\n' +
          s.replace(
            'case "switch":',
            [
              'case "download": {',
              'const url=URL.createObjectURL(new Blob([exportCsv(id)],{type:"text/csv;charset=utf-8"}));',
              'const a=document.createElement("a"); a.download="caresync-risk.csv"; a.href=url; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000);return;',
              '} case "switch":',
            ].join("\n"),
          );
      }
      if (name === "charts.js") {
        s = s
          .replace(
            '<a class="btn primary" href="/api/reports/risk.csv?${query}">',
            '<button class="btn primary" data-do="download" data-id="${query}">',
          )
          .replace("Export CSV</a>", "Export CSV</button>")
          .replace(".toReversed()", ".slice().reverse()");
      }
      if (name === "forms.js")
        s = s.replace(
          "Use fictional records only.",
          "Use fictional records only. Role switching is simulated. Edits are kept in this tab for the current UTC day. Close the tab to end the demo.",
        );
      return { contents: s, loader: "js", resolveDir: web };
    });
    b.onResolve({ filter: /^\.\/store\.mjs$/ }, () => ({ path: path.join(here, "store.mjs") }));
  },
};
const result = await build({
  entryPoints: [path.join(web, "app.js")],
  write: false,
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  plugins: [localDemo],
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
if (js.includes('fetch("/api/') || js.includes('href="/api/') || js.includes("sessionStorage.signedOut"))
  throw Error("An inaccessible server call remains.");
const licenses = ["Inter", "Lucide"]
  .map((n) => readFileSync(path.join(root, "docs", n + "-LICENSE.txt"), "utf8"))
  .join("\n");
const html = file("index.html")
  .replace(/<link rel="preload".*\n/, "")
  .replace("/mark.svg", logo)
  .replace('<link rel="stylesheet" href="/style.css" />', () => "<style>" + css + "</style>")
  .replace('    <script type="module" src="/app.js"></script>', "")
  .replace("<body>", "<body>" + iconset)
  .replace(
    "</body>",
    () => "<script>" + js + "</script>\n<!--\n" + licenses.replaceAll("--", "—") + "\n-->\n</body>",
  );
writeFileSync(path.join(root, "docs/index.html"), html);
console.log("Built docs/index.html with embedded assets and scoring model.");
