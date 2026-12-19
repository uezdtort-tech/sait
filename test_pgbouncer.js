
const { Client } = require('pg');
const client = new Client({ host: 'conditera-supabase-pooler', port: 5432, user: 'supabase_admin', database: 'supabase', password: 'postgres' });
client.connect().then(() => { console.log('Connected via PgBouncer with password'); client.end(); }).catch(e => console.error('PgBouncer error:', e.message));
