import {createRequire} from 'module'; const ts=createRequire('/tmp/tsapi/')('typescript'); import fs from 'fs';
const file=process.argv[2]; const comp=process.argv[3];
const sf=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
const L=n=>sf.getLineAndCharacterOfPosition(n.getStart()).line+1;
for(const st of sf.statements){ if(ts.isImportDeclaration(st))continue; let nm=ts.isVariableStatement(st)?st.declarationList.declarations.map(d=>d.name.getText()).join(','):(st.name?.text||ts.SyntaxKind[st.kind]); console.log(L(st),sf.getLineAndCharacterOfPosition(st.end).line+1,ts.SyntaxKind[st.kind],nm.slice(0,60)); 
 if(ts.isFunctionDeclaration(st)&&st.name?.text===comp){ for(const s of st.body.statements){ let n=ts.isVariableStatement(s)?s.declarationList.declarations.map(d=>d.name.getText().slice(0,30)).join(','):(s.name?.text||ts.SyntaxKind[s.kind]); console.log('   ',L(s),sf.getLineAndCharacterOfPosition(s.end).line+1,n.slice(0,50)); } } }
