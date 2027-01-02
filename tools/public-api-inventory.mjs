/** Documentation-only inventory of the pinned public entrypoint. Never executes device code. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
const UPSTREAM='a7d2f6ff48eafa1a51b13986d9ea4a975e565912';
const CANDIDATE='c3926bb08ce32783a4bd297c31a239fa7f9523b5';
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',maxBuffer:8*1024*1024});
const sha256=x=>createHash('sha256').update(x).digest('hex');
const ordered=(xs)=>[...xs].sort((a,b)=>a<b?-1:a>b?1:0);
function exactKeys(o,keys,label){
  if (!o || typeof o!=='object'||Array.isArray(o)||JSON.stringify(ordered(Object.keys(o)))!==JSON.stringify(ordered(keys))) throw Error(`${label}: keys differ from pinned inventory`);
}
export function validateMapping(row){
  if(!row||!['partial','pending'].includes(row.status)||typeof row.remaining!=='string'||!row.remaining.trim()||!Array.isArray(row.evidence)||row.evidence.some(p=>typeof p!=='string'||! /^(docs|tests|evidence)\/[A-Za-z0-9_.\/-]+$/.test(p)||p.split('/').some(s=>s==='..'||s==='.'||s===''))||new Set(row.evidence).size!==row.evidence.length) throw Error('invalid/unsupported status or evidence mapping');
  if(row.status==='partial'&&row.evidence.length===0)throw Error('partial requires related evidence');
}
function sourceFile(ts,root,path){
  const body=git(root,'show',`${UPSTREAM}:${path}`);
  const ast=ts.createSourceFile(path,body,ts.ScriptTarget.Latest,true,path.endsWith('.js')?ts.ScriptKind.JS:ts.ScriptKind.TS);
  if(ast.parseDiagnostics.length)throw Error(`parse errors: ${path}`);
  return {ast,path,sha256:sha256(body)};
}
function publicDeclaration(ts,root,path,name){
  const f=sourceFile(ts,root,path); const hits=[];
  for(const s of f.ast.statements){
    if(s.name && ts.isIdentifier(s.name)&&s.name.text===name) hits.push(s);
    if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)if(ts.isIdentifier(d.name)&&d.name.text===name)hits.push(d);
  }
  if(!hits.length)throw Error(`declaration absent: ${path}#${name}`);
  const declarations=hits.map(d=>{
    const line=f.ast.getLineAndCharacterOfPosition(d.getStart(f.ast)).line+1;
    const members=[];
    if(ts.isClassDeclaration(d)||ts.isInterfaceDeclaration(d))for(const m of d.members){
      if(m.modifiers?.some(x=>x.kind===ts.SyntaxKind.PrivateKeyword)||m.name&&ts.isPrivateIdentifier(m.name))continue;
      const visibility=m.modifiers?.some(x=>x.kind===ts.SyntaxKind.ProtectedKeyword)?'protected':'public';
      const memberName=ts.isConstructorDeclaration(m)?'constructor':m.name?.getText(f.ast)??'(unnamed signature)';
      members.push({name:memberName,kind:ts.SyntaxKind[m.kind],visibility,optional:Boolean(m.questionToken),static:Boolean(m.modifiers?.some(x=>x.kind===ts.SyntaxKind.StaticKeyword)),parameterCount:m.parameters?.length??null,line:f.ast.getLineAndCharacterOfPosition(m.getStart(f.ast)).line+1});
    }
    return {kind:ts.SyntaxKind[d.kind],line,members};
  });
  return {path,sha256:f.sha256,kind:declarations[0].kind,line:declarations[0].line,members:declarations.flatMap(x=>x.members),overloads:declarations.length};
}
export function buildInventory({upstream,root,mapping}){
  if(mapping.upstream!==UPSTREAM||mapping.candidate!==CANDIDATE||git(upstream,'rev-parse',UPSTREAM).trim()!==UPSTREAM||git(root,'rev-parse',CANDIDATE).trim()!==CANDIDATE)throw Error('pinned Git object mismatch');
  const require=createRequire(resolve(upstream,'package.json'));
  const ts=require('typescript');
  const lock=JSON.parse(git(upstream,'show',`${UPSTREAM}:package-lock.json`));
  if(ts.version!==lock.packages['node_modules/typescript'].version||ts.version!=='5.3.3')throw Error('pinned parser version mismatch');
  const pkg=JSON.parse(git(upstream,'show',`${UPSTREAM}:package.json`));
  const f=sourceFile(ts,upstream,'src/index.ts');const runtime=[],types=[];
  for(const s of f.ast.statements){
    if(!ts.isExportDeclaration(s)||!s.moduleSpecifier||!ts.isStringLiteral(s.moduleSpecifier)||!s.exportClause||!ts.isNamedExports(s.exportClause))throw Error('unexpected entrypoint export syntax');
    const path=posix.normalize(posix.join('src',s.moduleSpecifier.text.replace(/\.js$/,'.ts')));
    if(!path.startsWith('src/'))throw Error('export declaration escapes source root');
    for(const e of s.exportClause.elements){
      const name=e.name.text; const declared=e.propertyName?.text??name;
      const row={name,declared,declaration:publicDeclaration(ts,upstream,path,declared)};
      (s.isTypeOnly||e.isTypeOnly?types:runtime).push(row);
    }
  }
  const byName=(a,b)=>a.name<b.name?-1:a.name>b.name?1:0;
  runtime.sort(byName);types.sort(byName);
  if(runtime.length!==22||types.length!==19||new Set([...runtime,...types].map(x=>x.name)).size!==41)throw Error('pinned export count changed');
  exactKeys(mapping.runtime,runtime.map(x=>x.name),'runtime');
  const evidenceRef=path=>({path,source:CANDIDATE,sha256:sha256(git(root,'show',`${CANDIDATE}:${path}`))});
  for(const row of runtime){const m=mapping.runtime[row.name];validateMapping(m);if(typeof m.boundary!=='string'||!m.boundary.trim())throw Error('boundary missing');Object.assign(row,{status:m.status,boundary:m.boundary,relatedEvidence:m.evidence.map(evidenceRef),remaining:m.remaining});}
  for(const row of types)Object.assign(row,{status:'pending',remaining:'Exact candidate public TypeScript declaration compatibility is not established in this snapshot.'});
  const paths=git(upstream,'ls-tree','-r','--name-only',UPSTREAM,'test').trim().split('\n').filter(p=>p.endsWith('.test.js')).sort();
  exactKeys(mapping.tests,paths.map(p=>posix.basename(p)),'test files');
  const testFiles=paths.map(path=>{
    const f=sourceFile(ts,upstream,path);const m=mapping.tests[posix.basename(path)];
    validateMapping({status:'partial',remaining:m.remaining,evidence:m.evidence});
    const cases=[];
    // Only syntactic original top-level test declarations. Refuse non-literal titles.
    for(const s of f.ast.statements){if(!ts.isExpressionStatement(s)||!ts.isCallExpression(s.expression))continue;const c=s.expression;
      if(!ts.isIdentifier(c.expression)||c.expression.text!=='test')continue;
      if(!c.arguments.length||!ts.isStringLiteral(c.arguments[0]))throw Error('unsupported nonliteral baseline test title');
      cases.push({title:c.arguments[0].text,line:f.ast.getLineAndCharacterOfPosition(c.getStart(f.ast)).line+1});
    }
    if(cases.length!==m.cases.length||new Set(cases.map(x=>x.title)).size!==cases.length)throw Error(`case mapping count mismatch: ${path}`);
    for(const [i,c] of cases.entries()){if(!['partial','pending'].includes(m.cases[i]))throw Error(`unverified completed baseline case: ${path}`);c.status=m.cases[i];c.evidenceScope=c.status==='partial'?'related test-family evidence only; individual equivalence not certified':'no mapped individual candidate evidence';}
    return {path,sha256:f.sha256,cases,relatedEvidence:m.evidence.map(evidenceRef),remaining:m.remaining};
  });
  if(testFiles.length!==9||testFiles.flatMap(x=>x.cases).length!==42)throw Error('baseline test count changed');
  const logged=git(root,'show',`${CANDIDATE}:evidence/upstream-tests.log`);
  const historicalTitles=logged.split('\n').filter(x=>x.startsWith('✔ ')).map(x=>x.replace(/^✔ /,'').replace(/ \(\d+(?:\.\d+)?ms\)$/,''));
  const originalTitles=testFiles.flatMap(f=>f.cases.map(c=>c.title));
  if(JSON.stringify(ordered(historicalTitles))!==JSON.stringify(ordered(originalTitles))||!logged.includes('ℹ pass 42')||!logged.includes('ℹ fail 0'))throw Error('historical baseline titles/counts differ');
  return {schema:1,scope:'Documentation-only public contract inventory. Partial denotes related historical evidence, not certified equivalence or a new execution.',upstream:UPSTREAM,version:pkg.version,parser:`typescript@${ts.version}`,entrypoint:{path:f.path,sha256:f.sha256},candidate:CANDIDATE,candidateTree:git(root,'rev-parse',`${CANDIDATE}^{tree}`).trim(),historicalOriginalTestLog:{...evidenceRef('evidence/upstream-tests.log'),tests:42,passed:42,failed:0,scope:'Historical run of original only; not rerun by this inventory'},runtime,types,testFiles,summary:{runtimeExports:runtime.length,typeOnlyExports:types.length,originalTestFiles:testFiles.length,originalTestCases:42,partialRuntimeContracts:runtime.filter(x=>x.status==='partial').length,pendingRuntimeContracts:runtime.filter(x=>x.status==='pending').length,partialOriginalCases:testFiles.flatMap(x=>x.cases).filter(x=>x.status==='partial').length,pendingOriginalCases:testFiles.flatMap(x=>x.cases).filter(x=>x.status==='pending').length,declaredMemberOccurrences:[...runtime,...types].reduce((n,x)=>n+x.declaration.members.length,0),completeRuntimeContracts:0,completeTypeContracts:0,completeOriginalCaseEquivalents:0,physical:'not tested',releaseReady:false},limitations:['Direct named entrypoint exports; public/protected declared member names and counts only, not signatures, inherited methods, defaults or full type equivalence.','Related evidence references are content hashes on a historical integrated candidate, not new executions. Open or blocked branches excluded.','No aggregate percentage or full parity claim; do not use as merge or release authorization.']};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
  const upstream=resolve(process.argv[2]??'../upstream');
  const mapping=JSON.parse(readFileSync(resolve(root,'docs/public-api-evidence-map.json'),'utf8'));
  process.stdout.write(JSON.stringify(buildInventory({upstream,root,mapping}),null,2)+'\n');
}
