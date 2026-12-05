import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs';
const file='src/store/MarketplaceContext.tsx';
const prog=ts.createProgram([file],{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,types:['vite/client']});
const sf=prog.getSourceFile(file); const chk=prog.getTypeChecker();
let fn; sf.forEachChild(n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text==='MarketplaceProvider')fn=n});
const stmts=[...fn.body.statements]; const declared=new Map();
const namesOf=st=>{const o=[];const c=b=>{if(ts.isIdentifier(b))o.push(b.text);else b.elements?.forEach(e=>{if(!ts.isOmittedExpression(e))c(e.name)})};
 if(ts.isVariableStatement(st)) st.declarationList.declarations.forEach(d=>c(d.name)); else if(ts.isFunctionDeclaration(st)&&st.name)o.push(st.name.text);return o};
for(const s of stmts) for(const n of namesOf(s)) declared.set(n,s);
const isAction=s=>{ if(ts.isFunctionDeclaration(s)) return true; if(!ts.isVariableStatement(s))return false; const d=s.declarationList.declarations; if(d.length!==1||!ts.isIdentifier(d[0].name)) return false; const i=d[0].initializer; if(!i) return false; if(ts.isArrowFunction(i)||ts.isFunctionExpression(i))return true; if(ts.isCallExpression(i)&&ts.isIdentifier(i.expression)&&i.expression.text==='useCallback') return true; return false};
const L=s=>sf.getLineAndCharacterOfPosition(s.getStart()).line+1;
const startIdx=stmts.findIndex(s=>namesOf(s)[0]==='showToast');
const acts=stmts.map((s,i)=>({s,i})).filter(({s,i})=>i>=startIdx&&isAction(s));
const names=new Set(acts.map(a=>namesOf(a.s)[0]));
const edges={};
for(const {s} of acts){const n=namesOf(s)[0];const used=new Set();const v=x=>{if(ts.isIdentifier(x)&&names.has(x.text)&&x.text!==n){const d=chk.getSymbolAtLocation(x)?.declarations?.[0];if(d&&declared.get(x.text)&&declared.get(x.text).pos<=d.pos&&d.end<=declared.get(x.text).end)used.add(x.text)}ts.forEachChild(x,v)};v(s);edges[n]=[...used]}
fs.writeFileSync('/tmp/ctxedges.json',JSON.stringify({edges,order:acts.map(a=>namesOf(a.s)[0]),nonActionAfter:stmts.map((s,i)=>({s,i})).filter(({s,i})=>i>=startIdx&&!isAction(s)).map(({s})=>L(s)+':'+ts.SyntaxKind[s.kind]+':'+s.getText().slice(0,50).replace(/\n/g,' '))},null,1));
console.log(acts.length,'actions;',Object.values(edges).flat().length,'edges');
