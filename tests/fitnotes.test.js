import test from 'node:test';
import assert from 'node:assert/strict';
import { sql, memoryStore } from './helpers.js';
import { readFitNotes, importFitNotes } from '../js/fitnotes.js';

const SQL = await sql();
function sample(extra = '') {
  const db = new SQL.Database();
  db.run(`create table Category(_id integer primary key, name text);
    insert into Category values (1,'Chest'),(8,'Cardio');
    create table exercise(_id integer primary key, name text, category_id int, exercise_type_id int, notes text);
    insert into exercise values (5,'- Bench',1,0,''),(6,'Run',8,1,null);
    create table training_log(_id integer primary key, exercise_id int, date text, metric_weight real, reps int, distance real, duration_seconds int);
    insert into training_log values (1,5,'2020-01-01',51.8,12,0,0),(2,6,'2020-01-02',0,0,5,2044);
    create table Comment(_id integer primary key, date text, owner_type_id int, owner_id int, comment text);
    insert into Comment values (1,'x',1,1,'להעלות');
    create table MeasurementUnit(_id integer primary key, short_name text); insert into MeasurementUnit values (1,'kgs'),(2,'%');
    create table Measurement(_id integer primary key, name text, unit_id int); insert into Measurement values (1,'Bodyweight',1),(2,'Body Fat',2);
    create table MeasurementRecord(_id integer primary key, measurement_id int, date text, time text, value real, comment text);
    insert into MeasurementRecord values (1,1,'2020-01-01','07:00:00',73.3,''),(2,2,'2020-01-01','07:00:00',20,'');
    create table BodyWeight(_id integer primary key, date text, body_weight_metric real, body_fat real, comments text);
    insert into BodyWeight values (1,'2020-01-01 07:00:00',73.3,0,''),(2,'2019-01-01 07:00:00',72,0,'');
    create table settings(_id integer primary key, body_weight_goal_weight real); insert into settings values (1,68); ${extra}`);
  return db.export();
}

test('קריאת גיבוי וייבוא חוזר', async () => {
  const store = memoryStore();
  assert.deepEqual(await importFitNotes(store, readFitNotes(SQL, sample())), { exercise: 2, set: 2, weight: 2, measure: 1 });
  const [bench, run] = store.list('set');
  assert.equal(bench.weight, 51.8); assert.equal(bench.note, 'להעלות');
  assert.deepEqual([run.distance, run.seconds, run.weight], [5, 2044, undefined]);
  assert.equal(store.setting('goalWeight'), 68);
  await store.remove('set', bench.id);
  const again = await importFitNotes(store, readFitNotes(SQL, sample("insert into training_log values (3,5,'2020-01-05',55,10,0,0);")));
  assert.equal(again.set, 1);
  assert.equal(store.get('set', bench.id), undefined, 'סט שנמחק לא חוזר');
});
test('קובץ שאינו גיבוי נדחה', () => { assert.throws(() => readFitNotes(SQL, new Uint8Array([1, 2, 3])), /FitNotes/); });
