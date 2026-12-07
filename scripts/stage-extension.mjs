import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const windows = process.platform === "win32";
const host = windows ? "windows" : "linux";
const desktop = resolve(root, "src", windows ? "VSCode-win32-x64" : "VSCode-linux-x64");
const extension = join(root, "src/backend/packages/kilo-vscode");
const target = join(desktop, "resources/app/extensions/sovereign-kilo");
const bin = join(root, "src/backend/packages/opencode/dist/@kilocode", `cli-${host}-x64/bin`);
if (!existsSync(join(desktop, windows ? "Sovereign IDE.exe" : "code-oss"))) throw new Error("Missing desktop build.");
mkdirSync(target, { recursive: true });
for (const name of ["package.json", "dist", "assets", "audio-wav", "LICENSE", "THIRD_PARTY_LICENSES"]) {
  cpSync(join(extension, name), join(target, name), { recursive: true, filter: file => !file.endsWith(".map") });
}
cpSync(bin, join(target, "bin"), { recursive: true, filter: file => !file.endsWith(".map") });
cpSync(join(root, "src/plugins/parallel.mjs"), join(target, "dist/sovereign-parallel.mjs"));
cpSync(join(root, "src/plugins/verify.mjs"), join(target, "dist/verify.mjs"));
writeFileSync(join(target, "sovereign.local.jsonc"), execFileSync(process.execPath, [join(root, "src/local-config.mjs")]));
