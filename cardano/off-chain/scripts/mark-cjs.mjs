// dist/cjs holds the CommonJS build of the "./ledger" and "./points" subpaths. The package is
// "type": "module", so that folder needs its own marker for Node and TypeScript.
import { writeFileSync } from "node:fs";

writeFileSync(new URL("../dist/cjs/package.json", import.meta.url), '{ "type": "commonjs" }\n');
