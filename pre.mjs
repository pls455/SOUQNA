import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs';
const [file,comp,rname,prefix,minLines]=process.argv.slice(2);
let text=fs.readFileSync(file,'utf8'); const sf=ts.createSourceFile(file,text,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
let fn; sf.forEachChild(n=>{if(ts.isFunctionDeclaration(n)&&n.name?.text===comp)fn=n});
const decl=fn.body.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations[0].name.getText()===rname);
const arrow=decl.declarationList.declarations[0].initializer; const b=arrow.body;
const sw=b.statements.filter(ts.isSwitchStatement); if(b.statements.length!==1||sw.length!==1) throw new Error('shape: '+b.statements.map(s=>ts.SyntaxKind[s.kind]));
const edits=[]; const newFns=[];
const pas=l=>l.split(/[-_]/).map(w=>w[0].toUpperCase()+w.slice(1)).join('');
for(const c of sw[0].caseBlock.clauses){ if(!ts.isCaseClause(c)) continue; const label=c.expression.text; const lines=c.getText().split('\n').length; if(lines<=Number(minLines)) continue;
  const last=c.statements[c.statements.length-1]; const stmts=c.statements; let bodyText;
  if(stmts.length===1&&ts.isBlock(stmts[0])) {bodyText=stmts[0].getText(); if(!ts.isReturnStatement(stmts[0].statements[stmts[0].statements.length-1])) throw new Error('no return '+label);}
  else { if(!ts.isReturnStatement(last)) throw new Error('no return '+label); bodyText='{\n'+text.slice(stmts[0].getFullStart(),last.end)+'\n}'; }
  const name=prefix+pas(label); newFns.push(`  const ${name} = () => ${bodyText};\n`);
  edits.push([stmts[0].getFullStart(),last.end,`\n        return ${name}();`]);
}
edits.sort((a,b)=>b[0]-a[0]); for(const [s,e,r] of edits) text=text.slice(0,s)+r+text.slice(e);
const ins=decl.getStart(); text=text.slice(0,ins)+newFns.join('\n')+'\n  '+text.slice(ins);
fs.writeFileSync(file,text); console.log(newFns.length,'cases extracted');
