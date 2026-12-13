import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const config=JSON.parse(readFileSync('wrangler.json','utf8'));
const db=config.d1_databases[0];
if(config.name!=='vendor-livechat-gesit-staging' || config.d1_databases.length!==1 ||
  db.database_name!=='vendor-livechat-gesit-staging-db' || db.database_id!=='86556587-6026-4959-95d3-c070427df5d0' ||
  db.migrations_dir!=='staging-migrations' || config.triggers || config.vars || config.routes ||
  (process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH!=='staging/si-gesit')) throw Error('Wrong staging target');
mkdirSync(db.migrations_dir,{recursive:true});
writeFileSync('staging-migrations/0001_empty_portal.sql',readFileSync('docs/production-schema.sql','utf8')+'\n'+readFileSync('migrations/8810-supplier-sap.sql','utf8'));
const run=(cmd,args)=>execFileSync(cmd,args,{stdio:'inherit',env:{...process.env,VITE_SI_GESIT:'1',CI:'true'}});
run('npm',['run','build:ui']);
run('npm',['run','sync:assets']);
run('npx',['--no-install','wrangler','d1','migrations','apply',db.database_name,'--remote','--config','wrangler.json']);
