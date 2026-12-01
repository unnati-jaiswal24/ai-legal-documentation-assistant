import { prisma } from '../lib/db.js';
import { indexKnowledge } from '../ai/retrieval/knowledgeIndex.js';
try {if(process.argv.slice(2).some(a=>a!=='--rebuild'))throw new Error('Supported option: --rebuild');console.log(await indexKnowledge({rebuild:process.argv.includes('--rebuild')}));}
catch(e){console.error('Knowledge indexing failed.',{code:e.code||'index_unavailable'});process.exitCode=1;}
finally{await prisma.$disconnect();}
