import fs from 'fs';
let m=fs.readFileSync('src/store/MarketplaceContext.tsx','utf8');
const a=m.indexOf('interface MarketplaceContextValue {'); const b=m.indexOf('\n}\n',a)+3; const iface=m.slice(a,b);
m=m.slice(0,a)+m.slice(b);
// collect import lines from main (all) for the new file; prune by word
const imps=[...m.matchAll(/import\s+(?:type\s+)?[\s\S]*?from\s+'[^']+';/g)].map(x=>x[0]);
const wordIn=(src,n)=>new RegExp('(?<![\\w$])'+n+'(?![\\w$])').test(src);
function prune(imp,src){const mm=imp.match(/^import\s+([\s\S]*?)\s+from\s+('[^']+');$/);let clause=mm[1];const mod=mm[2];
 let def=null,named=[];const nm=clause.match(/\{([\s\S]*)\}/); if(nm) named=nm[1].split(',').map(s=>s.trim()).filter(Boolean); const d=clause.replace(/\{[\s\S]*\}/,'').replace(',','').trim(); if(d) def=d;
 const keepN=named.filter(s=>wordIn(src,s.replace(/^type\s+/,'').split(/\s+as\s+/).pop())); const keepD=def&&wordIn(src,def)?def:null;
 if(!keepN.length&&!keepD)return null; return `import ${[keepD,keepN.length?'{ '+keepN.join(', ')+' }':null].filter(Boolean).join(', ')} from ${mod};`}
const head=imps.map(i=>prune(i,iface)).filter(Boolean).join('\n');
fs.writeFileSync('src/store/contextValue.ts',head+`\n\nexport `+iface);
// main: import it
m=m.replace("import { useMarketplaceCore","import type { MarketplaceContextValue } from './contextValue';\nimport { useMarketplaceCore");
fs.writeFileSync('src/store/MarketplaceContext.tsx',m);
for(const g of ['ui','buyer','stores','plans','staff','admin']){const p=`src/store/actions/${g}Actions.ts`;let s=fs.readFileSync(p,'utf8');if(/MarketplaceContextValue/.test(s)){s=`import type { MarketplaceContextValue } from '../contextValue';\n`+s;fs.writeFileSync(p,s)}}
