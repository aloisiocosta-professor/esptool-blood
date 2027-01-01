// Project the transport recording to the initial checkCommand-only recording.
import {readFile} from 'node:fs/promises';
const d=JSON.parse(await readFile(process.argv[2],'utf8'));
console.log(JSON.stringify({upstream:d.upstream,scope:'actual ESPLoader.writeFlash compressed; checkCommand intercepted; synthetic input; no MD5 or physical device',cases:d.cases.map(({events,...c})=>c)}));
