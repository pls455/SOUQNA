import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs'; import path from 'path';
// usage: node gen.mjs <file> <Comp> <hookName> <ctxType> <screensDir> <shellName>
const [file,comp,hookName,ctxType,screensDirName,shellName]=process.argv.slice(2);
const dir=path.dirname(file); const base=path.basename(file,'.tsx');
const prog=ts.createProgram([file],{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,types:['vite/client']});
const sf=prog.getSourceFile(file); const chk=prog.getTypeChecker(); const text=sf.getFullText();
let fn; for(const n of sf.statements) if(ts.isFunctionDeclaration(n)&&n.name?.text===comp) fn=n;
const body=fn.body; const stmts=[...body.statements];
const namesOf=st=>{const o=[];const c=b=>{if(ts.isIdentifier(b))o.push(b.text);else b.elements?.forEach(e=>{if(!ts.isOmittedExpression(e))c(e.name)})};
  if(ts.isVariableStatement(st)) st.declarationList.declarations.forEach(d=>c(d.name)); else if(ts.isFunctionDeclaration(st)&&st.name)o.push(st.name.text); return o};
const isRender=st=>ts.isVariableStatement(st)&&st.declarationList.declarations.length===1&&/^render[A-Z]/.test(namesOf(st)[0])&&st.declarationList.declarations[0].initializer&&ts.isArrowFunction(st.declarationList.declarations[0].initializer);
const renders=stmts.filter(isRender); const renderNames=new Set(renders.map(s=>namesOf(s)[0]));
const hasRet=n=>{let f=false;const v=x=>{if(ts.isReturnStatement(x))f=true;else if(!ts.isFunctionLike(x))ts.forEachChild(x,v)};v(n);return f};
const shellStmts=stmts.filter(s=>ts.isReturnStatement(s)||(ts.isIfStatement(s)&&hasRet(s)));const ret=shellStmts[shellStmts.length-1];
const declared=new Map(); for(const st of stmts) for(const n of namesOf(st)) declared.set(n,st);
const freeOf=(node,self)=>{const used=new Set();const v=n=>{if(ts.isIdentifier(n)){const d=chk.getSymbolAtLocation(n)?.declarations?.[0];const top=declared.get(n.text);
   if(d&&top&&n.text!==self&&top.pos<=d.pos&&d.end<=top.end&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)&&!(ts.isPropertyAssignment(n.parent)&&n.parent.name===n)) used.add(n.text)} ts.forEachChild(n,v)};v(node);return used};
// module-level
const imports=sf.statements.filter(ts.isImportDeclaration);
const modOther=sf.statements.filter(s=>!ts.isImportDeclaration(s)&&s!==fn);
const modNames=[]; for(const st of modOther){ if(ts.isVariableStatement(st)) namesOf(st).forEach(n=>modNames.push(n)); else if(st.name) modNames.push(st.name.text);}
// imports to specifier map
const impSpecs=[]; // {name, isType, mod, kind, orig}
for(const im of imports){const mod=im.moduleSpecifier.text; const c=im.importClause; if(!c){continue}
  if(c.name) impSpecs.push({name:c.name.text,kind:'default',mod});
  if(c.namedBindings){ if(ts.isNamespaceImport(c.namedBindings)) impSpecs.push({name:c.namedBindings.name.text,kind:'ns',mod}); else for(const e of c.namedBindings.elements) impSpecs.push({name:e.name.text,kind:'named',mod,spec:e.getText(),clsType:c.isTypeOnly}); }}
const fixMod=(mod,toDir)=>{ if(!mod.startsWith('.')) return mod; const abs=path.resolve(dir,mod); let r=path.relative(toDir,abs); if(!r.startsWith('.')) r='./'+r; return r;};
const wordIn=(src,n)=>new RegExp('(?<![\\w$])(?<![\\w$)\\]]\\.)'+n.replace(/\$/g,'\\$')+'(?![\\w$])').test(src);
function importBlock(src,toDir,extra=[]){
  const byMod=new Map(); const lines=[];
  for(const s of impSpecs){ if(!wordIn(src,s.name)) continue; const m=fixMod(s.mod,toDir); if(!byMod.has(m)) byMod.set(m,{def:null,ns:null,named:[]}); const e=byMod.get(m);
    if(s.kind==='default')e.def=s.name; else if(s.kind==='ns')e.ns=s.name; else e.named.push(s.spec); }
  for(const [m,e] of byMod){ let parts=[]; if(e.def)parts.push(e.def); if(e.ns)parts.push('* as '+e.ns); if(e.named.length)parts.push('{ '+e.named.join(', ')+' }'); lines.push(`import ${parts.join(', ')} from '${m}';`);}
  for(const x of extra) lines.push(x);
  return lines.join('\n');
}
const outScreens=path.join(dir,screensDirName); fs.mkdirSync(outScreens,{recursive:true});
// parts file: module-level non-import statements, exported
let partsSrc=modOther.map(st=>{let t=st.getFullText(); return t.replace(/^(\s*)((?:\/\/.*\n\s*|\/\*[\s\S]*?\*\/\s*)*)(?!export)/,(m,a,b)=>m) }).join('\n');
// add export keyword to each statement start
partsSrc=modOther.map(st=>{const full=st.getFullText(); const start=st.getStart()-st.getFullStart(); const t=full.slice(0,start)+(/^export\b/.test(full.slice(start))?'':'export ')+full.slice(start); return t}).join('\n');
const partsName=base.replace(/App$/,'')+'Parts'; // e.g. MerchantParts
const partsHead=importBlock(partsSrc,dir);
if(modOther.length) fs.writeFileSync(path.join(dir,partsName+'.tsx'),partsHead+'\n'+partsSrc.replace(/^\n+/,'\n')+'\n');
const usesParts=src=>modNames.filter(n=>wordIn(src,n));
const partsImport=(src,toDir)=>{const u=usesParts(src); if(!u.length)return[]; let r=path.relative(toDir,path.join(dir,partsName)); if(!r.startsWith('.'))r='./'+r; return [`import { ${u.join(', ')} } from '${r}';`]};
// hook file
const hookStmts=stmts.filter(s=>!isRender(s)&&!shellStmts.includes(s));
const hookNames=[...new Set(hookStmts.flatMap(namesOf))];
let hookBody=hookStmts.map(s=>s.getFullText()).join('\n');
const hookSrcProbe=hookBody;
const hookFile=path.join(dir,hookName+'.ts'); // hook file has no JSX? may; use .tsx to be safe
const hookExt=/<[A-Za-z][^>]*>/.test(hookBody)&&/<\//.test(hookBody)?'.tsx':'.ts';
const hookSrcFull=`${hookBody}\n  return { ${hookNames.join(', ')} };`;
let hookOut=importBlock(hookSrcFull,dir,partsImport(hookSrcFull,dir))+`\n\nexport function ${hookName}() {\n${hookBody}\n\n  return {\n    ${hookNames.join(',\n    ')},\n  };\n}\n\nexport type ${ctxType} = ReturnType<typeof ${hookName}>;\n`;
fs.writeFileSync(path.join(dir,hookName+hookExt),hookOut);
// screens
const fileOf=n=>n==='renderScreen'?'ScreenRouter':n.replace(/^render/,'')+'Screen';
const screenFileName=n=>n==='$shell'?shellName:fileOf(n);
function emit(name,node,paramsText,bodyText,self){
  const free=[...freeOf(node,self)]; const rn=free.filter(n=>renderNames.has(n)); const vars=free.filter(n=>!renderNames.has(n));
  // rewrite calls to sibling renders
  const edits=[]; const v=n=>{ if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&renderNames.has(n.expression.text)){ edits.push([n.expression.end+0,n.end-1,n.arguments.length]); } ts.forEachChild(n,v)}; v(node);
  return {free,rn,vars,edits};
}
const mk=(node)=>{ // returns source text of node body with sibling renders called with ctx
  const start=node.getStart(), end=node.end; let src=text.slice(start,end); const edits=[];
  const v=n=>{ if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&renderNames.has(n.expression.text)){ if(n.arguments.length) throw new Error('render call with args '+n.getText()); edits.push(n.end-1-start);} ts.forEachChild(n,v)}; v(node);
  edits.sort((a,b)=>b-a); for(const p of edits) src=src.slice(0,p)+'ctx'+src.slice(p); return src;
};
const written=[];
function writeScreen(name,node,isShell){
  const free=freeOf(node,name); const rn=[...free].filter(n=>renderNames.has(n)); const vars=[...free].filter(n=>!renderNames.has(n));
  let bodySrc; let params='';
  if(isShell){ bodySrc=mk(node); bodySrc=bodySrc; }
  else { const arrow=node.declarationList.declarations[0].initializer; params=arrow.parameters.map(p=>p.getText()).join(', ');
    const b=arrow.body; const inner=mk(b);
    bodySrc=ts.isBlock(b)?inner:`{\n    return (${inner});\n  }`; }
  const fname=isShell?shellName:name;
  let fnSrc=`export function ${fname}(ctx: ${ctxType}${params?', '+params:''}) {\n  const {\n    ${vars.join(',\n    ')},\n  } = ctx;\n  ${isShell?'':''}`;
  fnSrc+= isShell? bodySrc.replace(/^return/,'return') : bodySrc.replace(/^\{/,'').replace(/\}\s*$/,'');
  fnSrc+= '\n}\n';
  if(!vars.length) fnSrc=fnSrc.replace(/  const \{\n    ,?\n  \} = ctx;\n/,'');
  const fnFile=isShell?shellName:fileOf(name);
  const extra=[`import type { ${ctxType} } from '../${hookName}';`,...partsImport(fnSrc,outScreens).map(x=>x.replace("from './","from '../")),...rn.map(n=>`import { ${n} } from './${fileOf(n)}';`)];
  fs.writeFileSync(path.join(outScreens,fnFile+'.tsx'),importBlock(fnSrc,outScreens,extra)+'\n\n'+fnSrc);
  written.push({fname,vars:vars.length,rn});
}
for(const r of renders) writeScreen(namesOf(r)[0],r,false);
// shell from return statement
{ const shellSrc=shellStmts.map(mk).join('\n\n  '); const free=new Set(shellStmts.flatMap(x=>[...freeOf(x,'')]));
  const rn=[...free].filter(n=>renderNames.has(n)); const vars=[...free].filter(n=>!renderNames.has(n));
  const fnSrc=`export function ${shellName}(ctx: ${ctxType}) {\n  const {\n    ${vars.join(',\n    ')},\n  } = ctx;\n\n  ${shellSrc}\n}\n`;
  const extra=[`import type { ${ctxType} } from '../${hookName}';`,...partsImport(fnSrc,outScreens).map(x=>x.replace("from './","from '../")),...rn.map(n=>`import { ${n} } from './${fileOf(n)}';`)];
  fs.writeFileSync(path.join(outScreens,shellName+'.tsx'),importBlock(fnSrc,outScreens,extra)+'\n\n'+fnSrc); written.push({fname:shellName,vars:vars.length,rn}); }
// component file
const compSrc=`import { ${hookName} } from './${hookName}';\nimport { ${shellName} } from './${screensDirName}/${shellName}';\n\nexport function ${comp}() {\n  const ctx = ${hookName}();\n  return ${shellName}(ctx);\n}\n`;
fs.writeFileSync(file,compSrc);
console.log(written.map(w=>w.fname+':'+w.vars+(w.rn.length?'->'+w.rn.join('+'):'')).join('\n'));
