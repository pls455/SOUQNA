import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs';
const file=process.argv[2]; const comp=process.argv[3];
const prog=ts.createProgram([file],{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,types:['vite/client']});
const sf=prog.getSourceFile(file); const chk=prog.getTypeChecker();
let fn; sf.forEachChild(n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text===comp)fn=n});
const body=fn.body;
// top-level declared names inside component body
const declared=new Map(); // name -> {stmtStart,stmtEnd}
for(const st of body.statements){
  const names=[];
  if(ts.isVariableStatement(st)) for(const d of st.declarationList.declarations){ collect(d.name,names)}
  else if(ts.isFunctionDeclaration(st)&&st.name) names.push(st.name.text);
  for(const n of names) declared.set(n,st);
}
function collect(b,out){ if(ts.isIdentifier(b)) out.push(b.text); else b.elements?.forEach(e=>{ if(!ts.isOmittedExpression(e)) collect(e.name,out)}) }
const renders=[...declared.entries()].filter(([n,st])=>/^render[A-Z]/.test(n));
const res=[];
for(const [name,st] of renders){
  const used=new Set();
  const visit=n=>{ if(ts.isIdentifier(n)){ const sym=chk.getSymbolAtLocation(n); const d=sym?.declarations?.[0]; if(d && declared.has(n.text) && n.text!==name){ // declared in component scope: ensure declaration is within comp body at top level
        const top=declared.get(n.text); if(top.pos<=d.pos && d.end<=top.end) used.add(n.text)}} ts.forEachChild(n,visit)};
  visit(st);
  res.push([name,st.getText().split('\n').length,[...used]]);
}
for(const [n,l,u] of res) console.log(n,l,u.length,u.join(','));
