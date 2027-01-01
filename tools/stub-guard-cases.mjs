// Convert source fake-memBegin outcomes into explicit replay contract.
import {readFileSync} from 'node:fs';
const j=JSON.parse(readFileSync(process.argv[2]??'evidence/port-004-stub-validation/baseline.json','utf8'));
let overflow=0,missing=0,intentional=0;
const cases=j.cases.map(([chip,rev,resident,offset,size,source,count])=>{
 if(count!==(source===0?1:0))throw Error('inconsistent source command count');
 let expected=source;
 if(offset+size>2**32){expected=-3;overflow++;}
 else if(chip===11&&resident){expected=-2;missing++;}
 if(expected!==source)intentional++;
 return [chip,rev??0,resident?1:0,offset,size,expected];
});
const hardened={overflow,missing,intentional};
// Independent caller boundary guards, outside original selection corpus.
for(const [chip,rev,resident,offset,size,result] of [[0,0,0,0,0,-1],[16,0,1,0,0,-1],[4,0,-1,0,0,-8],[4,0,2,0,0,-8],[4,0,1,4294967296,0,-3],[4,0,1,0,4294967296,-3]])cases.push([chip,rev,resident,offset,size,result]);
console.log(JSON.stringify({hardened,sourceCases:j.cases.length,cases}));
