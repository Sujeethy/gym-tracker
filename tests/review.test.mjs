import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { review } from '../supabase/functions/workout-review/review.ts';

it('upgrades an existing PostgreSQL log twice and isolates review data', async () => {
	const pg = new PGlite();
	const owner = crypto.randomUUID(),
		other = crypto.randomUUID(),
		id = crypto.randomUUID();
	await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key);
 insert into auth.users values ('${owner}'),('${other}');
 create function auth.uid() returns uuid language sql as $$ select '${owner}'::uuid $$;`);
	await pg.exec(
		readFileSync('supabase/schema.sql', 'utf8').replace(
			'create extension if not exists pgcrypto;',
			''
		)
	);
	await pg.exec(`insert into workout_sessions (id,user_id,started_at,ended_at,split_name,session_note)
 values ('${id}','${owner}',now(),now(),'Push','private');
 insert into workout_sets(user_id,session_id,exercise_name,set_number,weight_kg,reps,completed_at)
 values ('${owner}','${id}','Press',1,22.5,10,now()),('${other}','${id}','Other',2,50,10,now());
 grant select on all tables in schema public to service_role;`);
	const original = await pg.query('select * from workout_sets order by id');
	const sql = readFileSync('supabase/upgrade.sql', 'utf8');
	await pg.exec(sql);
	await pg.exec(sql);
	expect(await pg.query('select * from workout_sets order by id')).toEqual(original);
	for (const user of [owner, other])
		await pg.exec(
			`insert into check_ins(id,user_id,day,kg) values ('${user}:'||current_date,'${user}',current_date,80);
			 insert into active_workout_drafts(id,user_id,session_id,draft) values ('${user}','${user}','${id}','{"sessionId":"${id}"}'::jsonb);`
		);
	await pg.exec(`insert into workout_coach_updates(user_id, session_id, plan)
		select user_id, session_id, '{}' from active_workout_drafts`);
	await pg.exec('set role authenticated');
	expect((await pg.query('select user_id from workout_coach_updates')).rows).toEqual([
		{ user_id: owner },
	]);
	await expect(pg.query("update workout_coach_updates set plan = '{}'")).rejects.toThrow(
		/permission denied/
	);
	await pg.exec(`delete from active_workout_drafts where id = '${owner}'`);
	expect((await pg.query('select * from workout_coach_updates')).rows).toHaveLength(0);
	await pg.exec(
		`insert into active_workout_drafts(id,user_id,session_id,draft) values ('${owner}','${owner}','${id}','{}')`
	);
	await pg.exec('set role authenticated');
	expect((await pg.query('select * from check_ins')).rows).toHaveLength(1);
	expect((await pg.query('select * from active_workout_drafts')).rows).toHaveLength(1);
	expect((await pg.query('select user_id from active_workout_drafts')).rows[0].user_id).toBe(owner);
	await expect(pg.query(`select ironlog_review('${other}',28)`)).rejects.toThrow(
		/permission denied/
	);
	await pg.exec('set role service_role');
	const data = (await pg.query(`select ironlog_review('${owner}',28) data`)).rows[0].data;
	expect(data.check_ins).toHaveLength(1);
	expect(data.sessions[0].sets).toEqual([['Press', 1, 22.5, 10, null, 120, null, null]]);
	expect(JSON.stringify(data)).not.toContain('private');
	await pg.close();
}, 30000);

it('rejects missing credentials, writes, owner overrides and out of range queries', async () => {
	const cfg = { url: 'https://db.example', key: 'server-only', owner: 'me', token: 'x'.repeat(48) };
	const call = (query = '', method = 'GET', token = cfg.token) =>
		review(
			new Request('https://app.example/' + query, {
				method,
				headers: { Authorization: 'Bearer ' + token },
			}),
			cfg
		);
	const fetch = vi.fn(async () => Response.json({ sessions: [] }));
	vi.stubGlobal('fetch', fetch);
	expect((await call('', 'GET', 'wrong')).status).toBe(401);
	expect((await call('', 'POST')).status).toBe(405);
	expect((await call('?owner=other')).status).toBe(400);
	expect((await call('?days=91')).status).toBe(400);
	expect(fetch).not.toHaveBeenCalled();
	expect((await call('?days=7')).status).toBe(200);
	expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ owner_id: 'me', days: 7 });
	vi.unstubAllGlobals();
});
