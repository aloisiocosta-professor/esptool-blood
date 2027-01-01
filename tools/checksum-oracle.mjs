import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { checksum } = await import(pathToFileURL(resolve(process.argv[2], 'lib/util.js')));
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
console.log(checksum(Buffer.concat(chunks)));
