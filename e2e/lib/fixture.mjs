import { randomBytes } from 'node:crypto';
import { TOKEN, REF, SUPA_URL, TEST_EMAIL, IDS } from './env.mjs';

const mgmt = 'https://api.supabase.com/v1/projects/' + REF;
const H = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };

export async function sql(query) {
  const r = await fetch(mgmt + '/database/query', { method: 'POST', headers: H, body: JSON.stringify({ query }) });
  const j = await r.json();
  if (!r.ok) throw new Error('sql failed: ' + JSON.stringify(j).slice(0, 300));
  return j;
}

async function keys() {
  const r = await fetch(mgmt + '/api-keys', { headers: H });
  const j = await r.json();
  const pick = (n) => j.find((k) => k.name === n)?.api_key;
  return { anon: pick('anon'), service: pick('service_role') };
}

/** Creates 3 auth users (admin, merchant, buyer), one approved store with 2 products, 1 order, 2 pending applications. */
export async function setup() {
  const k = await keys();
  const password = randomBytes(10).toString('hex');
  const ids = {};
  for (const who of ['admin', 'merch', 'buyer']) {
    const r = await fetch(SUPA_URL + '/auth/v1/admin/users', {
      method: 'POST',
      headers: { apikey: k.service, Authorization: `Bearer ${k.service}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL(who), password, email_confirm: true }),
    });
    const j = await r.json(); ids[who] = j.id; if (!ids[who]) console.error('create user failed', JSON.stringify(j).slice(0,200));
    if (!ids[who]) throw new Error('could not create test user ' + who);
  }
  const S = IDS.store;
  await sql(`begin; set local session_replication_role=replica;
insert into profiles(id,full_name,email,role) values
 ('${ids.admin}','zzqa admin','${TEST_EMAIL('admin')}','platform_owner'),
 ('${ids.merch}','zzqa merch','${TEST_EMAIL('merch')}','merchant'),
 ('${ids.buyer}','zzqa buyer','${TEST_EMAIL('buyer')}','buyer')
 on conflict (id) do update set role=excluded.role, full_name=excluded.full_name;
insert into stores(id,name,username,owner_name,email,phone,whatsapp,region,owner_id,status,plan) values
 ('${S}','zzqa store','zzqa_store','zzqa','${TEST_EMAIL('merch')}','0599000000','0599000000','مدينة غزة','${ids.merch}','approved','free');
insert into products(id,store_id,name,price,stock,available) values
 ('${IDS.p1}','${S}','zzqa منتج',40,5,true),('${IDS.p2}','${S}','zzqa منتج 2',25,3,true);
insert into orders(order_number,store_id,store_name,customer_name,customer_phone,region,address,subtotal,total) values
 ('ZZQA-1','${S}','zzqa store','زبون اختبار','0599111222','مدينة غزة','عنوان',40,40);
insert into store_applications(store_name,username,owner_name,email,phone,whatsapp,region) values
 ('zzqa app A','zzqa_app','zzqa','${TEST_EMAIL('appa')}','0599000001','0599000001','مدينة غزة'),
 ('zzqa app B','zzqa_appb','zzqa','${TEST_EMAIL('appb')}','0599000002','0599000002','مدينة غزة');
commit; select 1`);
  return { ids, password, anon: k.anon, service: k.service };
}

/** Removes everything the tests created (only rows named zzqa / test emails). Safe to run twice. */
export async function cleanup(fx) {
  const fks = await sql(`select c.conrelid::regclass::text t, a.attname col from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.confrelid='public.stores'::regclass`);
  const zs = `(select id from stores where username like 'zzqa%' or name like 'zzqa%')`;
  let q = 'begin; set local session_replication_role=replica;';
  for (const { t, col } of fks) q += ` delete from ${t} where ${col} in ${zs};`;
  q += ` delete from stores where id in ${zs};
 delete from store_applications where username like 'zzqa%' or store_name like 'zzqa%';
 delete from audit_logs where created_at > now() - interval '6 hours' and target ilike '%zzqa%';
 delete from notifications where created_at > now() - interval '6 hours' and (title ilike '%zzqa%' or body ilike '%zzqa%');
 delete from profiles where email like 'souqnaps1+zzqa%';
 delete from rate_limits where key like 'order:0599111222%';
 delete from coupons where code like 'ZZQA%'; commit; select 1`;
  await sql(q);
  if (fx?.service) {
    for (const id of Object.values(fx.ids || {})) {
      await fetch(`${SUPA_URL}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: { apikey: fx.service, Authorization: `Bearer ${fx.service}` } });
    }
  }
}

export async function signIn(fx, who) {
  const r = await fetch(SUPA_URL + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: fx.anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL(who), password: fx.password }),
  });
  return r.json();
}
