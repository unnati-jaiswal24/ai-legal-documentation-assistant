import { Prisma } from '@prisma/client';
export function retrievalTables(schema=new URL(process.env.DATABASE_URL).searchParams.get('schema')||'public') {
 if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema))throw new Error('Invalid retrieval schema.');
 return Object.fromEntries(['legal_knowledge_chunks','templates','document_types','clause_versions'].map(t=>[t,Prisma.raw(`"${schema}"."${t}"`)]));
}
