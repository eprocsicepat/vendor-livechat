import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const worker = read('worker/index.js');
const directory = worker.match(/`(WITH directory_topics AS \([\s\S]*?d\.topic_id)`/)[1];

test('directory unread counts match global, project and room badges under each role and session unlock', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(read('docs/production-schema.sql'));
  db.exec(`
    INSERT INTO users(id,username,name,role,password_hash,password_salt,created_at) VALUES
      ('v','v','Vendor','vendor','h','s',10), ('p','p','PIC','procurement','h','s',0),
      ('a','a','Administrator','admin','h','s',5);
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES ('unlocked','v',10,9999);
    INSERT INTO projects(id,name,period,description,created_by,created_at,status,is_hidden) VALUES
      ('open','Open','2026','','p',1,'open',0), ('closed','Closed','2026','','p',1,'closed',0),
      ('hidden','Hidden','2026','','p',1,'open',1);
  `);
  const makeTopic = db.prepare('INSERT INTO topics(id,project_id,title,description,created_by,created_at,status,is_hidden,deleted_at) VALUES (?,?,?,\'\',\'p\',1,\'open\',?,?)');
  for (const [topic, project, hidden, deleted] of [
    ['public','open',0,null], ['private','open',0,null], ['inactive','closed',0,null],
    ['secret','open',1,null], ['hidden-project','hidden',0,null], ['deleted','open',0,20]
  ]) {
    makeTopic.run(topic,project,topic,hidden,deleted);
    db.prepare("INSERT INTO messages(id,project_id,topic_id,sender_id,body,created_at,unread_eligible) VALUES (?,?,?,'a','Message',11,1)").run(topic,project,topic);
  }
  db.exec(`
    INSERT INTO topic_passwords VALUES ('private','h','p','n');
    INSERT INTO topic_unlocks VALUES ('unlocked','private');
    INSERT INTO messages(id,project_id,topic_id,sender_id,body,created_at,unread_eligible,visibility) VALUES
      ('self','open','public','v','',11,1,'visible'), ('before-account','open','public','p','',9,1,'visible'),
      ('on-signup','open','public','p','',10,1,'visible'), ('read','open','public','p','',11,1,'visible'),
      ('moderated','open','public','p','',12,1,'hidden'), ('legacy','open','public','p','',12,0,'visible');
    INSERT INTO message_reads VALUES ('v','read');
  `);
  const source = worker.match(/^async function countUnreadMessages\([\s\S]*?^}/m)[0];
  const unread = Function('isProcurement', 'return ' + source)(user => user.role !== 'vendor');
  const env = {DB:{prepare: query => ({
    bind: (...args) => ({
      all: () => ({results:db.prepare(query).all(Object.fromEntries(args.map((value,i) => [i+1,value])))})
    })
  })}};
  const cases = [['v','locked',0],['v','unlocked',0],['p','p-session',1],['a','a-session',1]];
  for (const [user,session,staff] of cases) {
    const actual = db.prepare(directory).all({1:staff,2:session,3:user});
    const reader = {user:{id:user,role:{v:'vendor',p:'procurement',a:'admin'}[user]},tokenHash:session};
    for (const scope of [{},{projectId:'open'},{topicId:'private'},{projectId:'closed',topicId:'public'}]) {
      const expected = actual.filter(r => r.unread_count > 0 && (!scope.projectId || r.project_id === scope.projectId)
        && (!scope.topicId || r.topic_id === scope.topicId));
      const counts = await unread(env,reader,scope);
      assert.deepEqual(counts.byTopic,new Map(expected.map(r => [r.topic_id,r.unread_count])));
      const projects = new Map();
      for (const row of expected) projects.set(row.project_id,(projects.get(row.project_id)||0)+row.unread_count);
      assert.deepEqual(counts.byProject,projects);
      assert.equal(counts.totalUnread,expected.reduce((sum,row) => sum+row.unread_count,0));
    }
    if (user === 'v') {
      assert.equal(actual.find(r => r.topic_id === 'public').unread_count,2);
      assert.equal(actual.find(r => r.topic_id === 'private').unread_count,session === 'unlocked' ? 1 : 0);
      assert.equal(actual.find(r => r.topic_id === 'inactive').unread_count,0);
      assert.ok(actual.every(r => !['hidden-project','secret','deleted'].includes(r.topic_id)));
    }
  }
  db.close();
});
