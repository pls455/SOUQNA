import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs'; import path from 'path';
const file='src/store/MarketplaceContext.tsx'; const dir='src/store'; const groups=JSON.parse(fs.readFileSync('/tmp/ctxgroups.json','utf8'));
const prog=ts.createProgram([file],{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,skipLibCheck:true,noEmit:true,allowImportingTsExtensions:true,types:['vite/client']});
const sf=prog.getSourceFile(file); const chk=prog.getTypeChecker(); const text=sf.getFullText();
let fn; sf.forEachChild(n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text==='MarketplaceProvider')fn=n});
const stmts=[...fn.body.statements];
const namesOf=st=>{const o=[];const c=b=>{if(ts.isIdentifier(b))o.push(b.text);else b.elements?.forEach(e=>{if(!ts.isOmittedExpression(e))c(e.name)})};
 if(ts.isVariableStatement(st)) st.declarationList.declarations.forEach(d=>c(d.name)); else if(ts.isFunctionDeclaration(st)&&st.name)o.push(st.name.text);return o};
const declared=new Map(); for(const s of stmts) for(const n of namesOf(s)) declared.set(n,s);
const actionNames=new Set(Object.keys(groups)); const isAct=s=>namesOf(s).length===1&&actionNames.has(namesOf(s)[0])&&declared.get(namesOf(s)[0])===s;
const retIdx=stmts.findIndex(s=>ts.isReturnStatement(s)); const startIdx=stmts.findIndex(s=>namesOf(s)[0]==='showToast');
const coreStmts=stmts.filter((s,i)=>!isAct(s)&&i!==retIdx&&(i<startIdx||ts.isVariableStatement(s)));  // state/refs before + later var statements (refs)
const effectLate=stmts.filter((s,i)=>!isAct(s)&&i!==retIdx&&i>=startIdx&&!ts.isVariableStatement(s));
const coreNames=[...new Set(coreStmts.flatMap(namesOf))];
const free=(nodes,own)=>{const used=new Set();const v=n=>{if(ts.isIdentifier(n)){const d=chk.getSymbolAtLocation(n)?.declarations?.[0];const top=declared.get(n.text);
  if(d&&top&&top.pos<=d.pos&&d.end<=top.end&&!own.has(n.text)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)&&!(ts.isPropertyAssignment(n.parent)&&n.parent.name===n)&&!(ts.isShorthandPropertyAssignment(n.parent)&&false))used.add(n.text)}ts.forEachChild(n,v)};nodes.forEach(v);return used};
// imports
const impSpecs=[]; for(const im of sf.statements.filter(ts.isImportDeclaration)){const mod=im.moduleSpecifier.text;const c=im.importClause;if(!c)continue;
 if(c.name)impSpecs.push({name:c.name.text,kind:'default',mod}); if(c.namedBindings){if(ts.isNamespaceImport(c.namedBindings))impSpecs.push({name:c.namedBindings.name.text,kind:'ns',mod});else for(const e of c.namedBindings.elements)impSpecs.push({name:e.name.text,kind:'named',mod,spec:e.getText()})}}
const wordIn=(src,n)=>new RegExp('(?<![\\w$])(?<![\\w$)\\]]\\.)'+n.replace(/\$/g,'\\$')+'(?![\\w$])').test(src);
function importBlock(src,extra=[]){const by=new Map();for(const s of impSpecs){if(!wordIn(src,s.name))continue;if(!by.has(s.mod))by.set(s.mod,{def:null,ns:null,named:[]});const e=by.get(s.mod);if(s.kind==='default')e.def=s.name;else if(s.kind==='ns')e.ns=s.name;else e.named.push(s.spec)}
 const L=[];for(const [m,e] of by){const p=[];if(e.def)p.push(e.def);if(e.ns)p.push('* as '+e.ns);if(e.named.length)p.push('{ '+e.named.join(', ')+' }');L.push(`import ${p.join(', ')} from '${m}';`)}return [...L,...extra].join('\n')}
const T=n=>n.getFullText();
// module-level IntegrationStatus
const intf=sf.statements.find(s=>ts.isInterfaceDeclaration(s)&&s.name.text==='IntegrationStatus');
const intfSrc=intf?'export '+intf.getText().replace(/^export /,'')+'\n\n':'';
// core hook
const coreBody=coreStmts.map(T).join('\n');
const coreSrc=`${coreBody}\n  return { ${coreNames.join(', ')} };`;
fs.writeFileSync(path.join(dir,'useMarketplaceCore.ts'),importBlock(coreSrc)+'\n\n'+intfSrc+`export function useMarketplaceCore() {\n${coreBody}\n\n  return {\n    ${coreNames.join(',\n    ')},\n  };\n}\n\nexport type MarketplaceCore = ReturnType<typeof useMarketplaceCore>;\n`);
// action groups
const order=['ui','buyer','stores','plans','staff','admin']; const cap=g=>g[0].toUpperCase()+g.slice(1);
const grpNames={}; for(const g of order) grpNames[g]=Object.keys(groups).filter(n=>groups[n]===g);
for(const g of order){ const sts=stmts.filter(s=>isAct(s)&&groups[namesOf(s)[0]]===g); const own=new Set(grpNames[g]);
  const fr=free(sts,own); const fromCore=[...fr].filter(n=>coreNames.includes(n)); const fromUi=[...fr].filter(n=>!coreNames.includes(n)&&groups[n]==='ui'&&g!=='ui'); const other=[...fr].filter(n=>!coreNames.includes(n)&&!(groups[n]==='ui'&&g!=='ui'));
  if(other.length) console.log('WARN',g,'unresolved',other);
  const body=sts.map(T).join('\n'); const retNames=grpNames[g];
  const src=`${body}\n return {${retNames.join(',')}}`;
  const head=[ `import type { MarketplaceCore } from './useMarketplaceCore';`, ...(g!=='ui'?[`import type { UiActions } from './actions/uiActions';`]:[]) ];
  const dest=`  const {\n    ${fromCore.join(',\n    ')},\n  } = core;\n`+(fromUi.length?`  const {\n    ${fromUi.join(',\n    ')},\n  } = ui;\n`:'');
  fs.mkdirSync(path.join(dir,'actions'),{recursive:true});
  const hp=head.map(x=>x.replace("'./","'../"));
  fs.writeFileSync(path.join(dir,'actions',g+'Actions.ts'),importBlock(src+dest,hp.map(x=>x))+'\n\n'+`export function create${cap(g)}Actions(core: MarketplaceCore${g!=='ui'?', ui: UiActions':''}) {\n${dest}\n${body}\n\n  return {\n    ${retNames.join(',\n    ')},\n  };\n}\n`+(g==='ui'?`\nexport type UiActions = ReturnType<typeof createUiActions>;\n`:''));
}
// fix relative import paths for actions dir (they were written relative to src/store)
for(const g of order){const p=path.join(dir,'actions',g+'Actions.ts');let s=fs.readFileSync(p,'utf8');s=s.replace(/from '\.\.\/(?!useMarketplaceCore|actions)/g,"from '../../").replace(/from '\.\/(?!\.)/g,"from './");fs.writeFileSync(p,s)}
// provider
const frP=free([...effectLate,stmts[retIdx]],new Set()); 
const allActNames=Object.keys(groups);
const ctxDecl=`  const core = useMarketplaceCore();\n  const {\n    ${coreNames.join(',\n    ')},\n  } = core;\n  const uiActions = createUiActions(core);\n`+order.slice(1).map(g=>`  const ${g}Actions = create${cap(g)}Actions(core, uiActions);\n`).join('')+order.map(g=>`  const {\n    ${grpNames[g].join(',\n    ')},\n  } = ${g==='ui'?'uiActions':g+'Actions'};\n`).join('');
const provSrc=ctxDecl+effectLate.map(T).join('\n')+'\n'+T(stmts[retIdx]);
// rebuild main file
const pre=text.slice(0,fn.getStart()); const post=text.slice(fn.end);
const sig=text.slice(fn.getStart(),fn.body.getStart()+1);
let main=pre+sig+'\n'+provSrc+'\n}'+post;
// remove IntegrationStatus interface from main if moved
if(intf) main=main.replace(intf.getText(),'');
const importsEnd=sf.statements.filter(ts.isImportDeclaration).pop().end;
const rest=main.slice(importsEnd);
const mainImports=importBlock(rest,[`import { useMarketplaceCore${intf?', type IntegrationStatus':''} } from './useMarketplaceCore';`,...order.map(g=>`import { create${cap(g)}Actions } from './actions/${g}Actions';`)]);
fs.writeFileSync(file,mainImports+'\n'+rest);
console.log('core names',coreNames.length,'late effects',effectLate.length);
