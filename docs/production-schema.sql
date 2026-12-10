-- Skema lengkap production vendor-livechat (referensi idempoten, tanpa data).

-- Diambil langsung dari D1 production vdp-livechat-db.

CREATE TABLE IF NOT EXISTS auction_assignments (
 auction_id TEXT NOT NULL REFERENCES auctions(id), vendor_id TEXT NOT NULL REFERENCES users(id),
 acknowledged_at INTEGER, PRIMARY KEY(auction_id,vendor_id)
);

CREATE TABLE IF NOT EXISTS auction_audit (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  accept_language TEXT,
  client_info TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auction_bid_documents (
  bid_id TEXT PRIMARY KEY REFERENCES auction_bids(id),
  filename TEXT NOT NULL,
  drive_id TEXT,
  local_pdf BLOB,
  CHECK ((drive_id IS NULL) <> (local_pdf IS NULL))
);

CREATE TABLE IF NOT EXISTS auction_bids (
 id TEXT PRIMARY KEY, auction_id TEXT NOT NULL REFERENCES auctions(id), vendor_id TEXT NOT NULL REFERENCES users(id),
 amount INTEGER NOT NULL CHECK(amount > 0 AND amount <= 9007199254740991), created_at INTEGER NOT NULL,
 FOREIGN KEY(auction_id,vendor_id) REFERENCES auction_assignments(auction_id,vendor_id)
);

CREATE TABLE IF NOT EXISTS auction_document_chunks (
  bid_id TEXT NOT NULL REFERENCES auction_bid_documents(bid_id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  content BLOB NOT NULL,
  PRIMARY KEY (bid_id, part)
);

CREATE TABLE IF NOT EXISTS auction_events (
 id TEXT PRIMARY KEY, auction_id TEXT NOT NULL REFERENCES auctions(id), actor_id TEXT REFERENCES users(id),
 type TEXT NOT NULL, created_at INTEGER NOT NULL, detail TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auction_questions (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  question TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  answer TEXT,
  answered_by TEXT REFERENCES users(id),
  answered_at INTEGER,
  FOREIGN KEY (auction_id,vendor_id) REFERENCES auction_assignments(auction_id,vendor_id)
);

CREATE TABLE IF NOT EXISTS auction_report_results (
  auction_id TEXT NOT NULL REFERENCES auction_reports(auction_id),
  vendor_id TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  rank INTEGER,
  amount INTEGER,
  bid_count INTEGER NOT NULL,
  acknowledged_at INTEGER,
  PRIMARY KEY(auction_id,vendor_id)
);

CREATE TABLE IF NOT EXISTS auction_reports (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id),
  reference TEXT NOT NULL,
  title TEXT NOT NULL,
  specification TEXT NOT NULL,
  rfq_version INTEGER NOT NULL,
  currency TEXT NOT NULL,
  closed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auction_revisions (
  auction_id TEXT NOT NULL REFERENCES auctions(id),
  version INTEGER NOT NULL,
  specification TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(auction_id,version)
);

CREATE TABLE IF NOT EXISTS auction_revoked_assignments (
  auction_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  PRIMARY KEY (auction_id, vendor_id),
  FOREIGN KEY (auction_id, vendor_id) REFERENCES auction_assignments(auction_id, vendor_id)
);

CREATE TABLE IF NOT EXISTS auction_rfqs (
 id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
 specification TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auctions (
 id TEXT PRIMARY KEY, rfq_id TEXT NOT NULL REFERENCES auction_rfqs(id),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','live','paused','closed','cancelled')),
 currency TEXT NOT NULL, deadline INTEGER NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL
, rfq_version INTEGER NOT NULL DEFAULT 1, close_method TEXT NOT NULL DEFAULT 'hard' CHECK (close_method IN ('hard','auto')), extension_window INTEGER NOT NULL DEFAULT 120 CHECK(extension_window > 0), extension_seconds INTEGER NOT NULL DEFAULT 120 CHECK(extension_seconds > 0), extension_limit INTEGER NOT NULL DEFAULT 3 CHECK(extension_limit >= 0), extensions_used INTEGER NOT NULL DEFAULT 0, paused_remaining_ms INTEGER, status_actor_id TEXT REFERENCES users(id));

CREATE TABLE IF NOT EXISTS audit_logs (   id TEXT PRIMARY KEY,   actor_id TEXT,   event_type TEXT NOT NULL,   target_id TEXT,   project_id TEXT,   reason TEXT,   created_at INTEGER NOT NULL , outcome TEXT NOT NULL DEFAULT 'success' CHECK(outcome IN ('success','failure')));

CREATE TABLE IF NOT EXISTS auth_attempts (   id TEXT PRIMARY KEY,   ip TEXT NOT NULL,   kind TEXT NOT NULL,   created_at INTEGER NOT NULL );

CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)), sort_order INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS "d1_migrations"(
		id         INTEGER PRIMARY KEY AUTOINCREMENT,
		name       TEXT UNIQUE,
		applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS files (   id TEXT PRIMARY KEY,   project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,   topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,   message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,   owner_id TEXT NOT NULL REFERENCES users(id),   name TEXT NOT NULL,   mime TEXT NOT NULL,   size INTEGER NOT NULL,   object_key TEXT NOT NULL UNIQUE,   access TEXT NOT NULL CHECK (access IN ('private', 'shared')),   original_file_id TEXT REFERENCES files(id) ON DELETE SET NULL,   created_at INTEGER NOT NULL );

CREATE TABLE IF NOT EXISTS local_auth_challenges (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK(purpose IN ('login','register','recover')),
  answer INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS message_reads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, message_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS messages (   id TEXT PRIMARY KEY,   project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,   topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,   sender_id TEXT NOT NULL REFERENCES users(id),   body TEXT NOT NULL,   reply_to TEXT REFERENCES messages(id),   visibility TEXT NOT NULL DEFAULT 'visible' CHECK (visibility IN ('visible', 'hidden', 'deleted')),   mod_reason TEXT,   mod_by TEXT REFERENCES users(id),   mod_at INTEGER,   created_at INTEGER NOT NULL , unread_eligible INTEGER NOT NULL DEFAULT 0 CHECK (unread_eligible IN (0, 1)));

CREATE TABLE IF NOT EXISTS participants (   id TEXT PRIMARY KEY,   project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,   user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   alias TEXT NOT NULL,   joined_at INTEGER NOT NULL,   UNIQUE(project_id, user_id),   UNIQUE(project_id, alias) );

CREATE TABLE IF NOT EXISTS "portal_announcement" (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS portal_catalog (
  kind TEXT NOT NULL CHECK (kind IN ('barang','alamat','vendor')),
  id TEXT NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (kind, id)
);

CREATE TABLE IF NOT EXISTS portal_presence (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, session_hash)
);

CREATE TABLE IF NOT EXISTS portal_timeline_updates (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  content_json TEXT NOT NULL CHECK (json_valid(content_json)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS portal_vendor_catalog_changes (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (   id TEXT PRIMARY KEY,   name TEXT NOT NULL,   description TEXT NOT NULL,   category TEXT NOT NULL DEFAULT 'Lainnya',   period TEXT NOT NULL,   status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),   created_by TEXT NOT NULL REFERENCES users(id),   created_at INTEGER NOT NULL , is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)), pinned_at INTEGER, last_opened_at INTEGER);

CREATE TABLE IF NOT EXISTS registration_consents (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_version TEXT NOT NULL,
  etiquette INTEGER NOT NULL CHECK (etiquette = 1),
  data_use INTEGER NOT NULL CHECK (data_use = 1),
  confidentiality INTEGER NOT NULL CHECK (confidentiality = 1),
  accepted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, policy_version)
);

CREATE TABLE IF NOT EXISTS sessions (   token_hash TEXT PRIMARY KEY,   user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   created_at INTEGER NOT NULL,   expires_at INTEGER NOT NULL , password_version INTEGER NOT NULL DEFAULT 0, password_change_required INTEGER NOT NULL DEFAULT 0
CHECK (password_change_required IN (0, 1)), last_activity INTEGER);

CREATE TABLE IF NOT EXISTS support_agent_sessions (
  token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS support_agents (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online','busy','offline')), updated_at INTEGER NOT NULL, session_token_hash TEXT);

CREATE TABLE IF NOT EXISTS support_conversation_stats (
  conversation_id TEXT PRIMARY KEY REFERENCES support_conversations(id) ON DELETE CASCADE,
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_body TEXT,
  last_message_at INTEGER,
  last_message_rowid INTEGER
);

CREATE TABLE IF NOT EXISTS support_conversations (id TEXT PRIMARY KEY, vendor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL, status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','closed')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_message_at INTEGER, first_agent_reply_at INTEGER, closed_at INTEGER, vendor_session_hash TEXT, vendor_seen_at INTEGER, assigned_at INTEGER, greeting_text TEXT);

CREATE TABLE IF NOT EXISTS support_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id), sender_role TEXT NOT NULL CHECK (sender_role IN ('vendor','procurement')), body TEXT NOT NULL, created_at INTEGER NOT NULL, sender_name_snapshot TEXT);

CREATE TABLE IF NOT EXISTS support_thread_stats (
  vendor_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_body TEXT,
  last_message_at INTEGER,
  last_message_rowid INTEGER,
  last_sender_role TEXT,
  last_agent_message_at INTEGER,
  first_unanswered_at INTEGER
);

CREATE TABLE IF NOT EXISTS topic_message_stats (
  topic_id TEXT PRIMARY KEY REFERENCES topics(id) ON DELETE CASCADE,
  message_count INTEGER NOT NULL DEFAULT 0,
  last_message_id TEXT,
  last_message_at INTEGER,
  last_message_body TEXT
);

CREATE TABLE IF NOT EXISTS topic_notification_activity (
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  tab_id TEXT NOT NULL,
  topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (session_hash, tab_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS topic_notification_detached_sessions (
  session_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS topic_notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  notification_sound INTEGER NOT NULL CHECK (notification_sound IN (0, 1))
);

CREATE TABLE IF NOT EXISTS topic_passwords (
  topic_id TEXT PRIMARY KEY REFERENCES topics(id) ON DELETE CASCADE,
  password_digest TEXT NOT NULL UNIQUE,
  encrypted_password TEXT NOT NULL,
  nonce TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topic_push_subscriptions (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  registered_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS topic_unlocks (
  session_token_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES topic_passwords(topic_id) ON DELETE CASCADE,
  PRIMARY KEY (session_token_hash, topic_id)
);

CREATE TABLE IF NOT EXISTS topic_vendor_aliases (
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias TEXT COLLATE BINARY NOT NULL CHECK (
    length(alias) = 4
    AND alias NOT GLOB '*[^A-Za-z0-9]*'
    AND alias GLOB '*[A-Z]*'
    AND alias GLOB '*[a-z]*'
    AND alias GLOB '*[0-9]*'
  ),
  PRIMARY KEY (topic_id, user_id),
  UNIQUE (topic_id, alias),
  UNIQUE (user_id, alias)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS topics (   id TEXT PRIMARY KEY,   project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,   title TEXT NOT NULL,   description TEXT NOT NULL,   status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),   created_by TEXT NOT NULL REFERENCES users(id),   created_at INTEGER NOT NULL,   sort_order INTEGER NOT NULL DEFAULT 1 , is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)), deleted_at INTEGER, reference_url TEXT, pinned_at INTEGER, is_priority INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS users (   id TEXT PRIMARY KEY,   username TEXT NOT NULL UNIQUE COLLATE NOCASE,   name TEXT NOT NULL,   password_hash TEXT NOT NULL,   password_salt TEXT NOT NULL,   role TEXT NOT NULL CHECK (role IN ('vendor', 'procurement', 'admin')),   status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'blocked')),   created_at INTEGER NOT NULL,   last_login INTEGER , removal_batch TEXT, password_version INTEGER NOT NULL DEFAULT 0, temporary_password_expires_at INTEGER, updated_at INTEGER);

CREATE TABLE IF NOT EXISTS vdp_google_oauth_states (
  state_hash TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vdp_integrations (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  iv TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vendor_recovery (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  UNIQUE(email, phone)
);

CREATE INDEX IF NOT EXISTS auction_audit_lookup ON auction_audit(auction_id, created_at);

CREATE INDEX IF NOT EXISTS auction_bid_ranking ON auction_bids(auction_id,amount,created_at,id);

CREATE INDEX IF NOT EXISTS auction_bid_vendor ON auction_bids(auction_id,vendor_id,created_at);

CREATE INDEX IF NOT EXISTS auction_event_history ON auction_events(auction_id,created_at);

CREATE INDEX IF NOT EXISTS auction_live_deadline ON auctions(deadline) WHERE status = 'live';

CREATE INDEX IF NOT EXISTS auction_question_list ON auction_questions(auction_id,vendor_id,created_at);

CREATE INDEX IF NOT EXISTS auction_vendor_room ON auction_assignments(vendor_id, auction_id);

CREATE INDEX IF NOT EXISTS idx_audit_project_created ON audit_logs(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_attempts_cleanup ON auth_attempts(created_at);

CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip_kind_time ON auth_attempts(ip, kind, created_at);

CREATE INDEX IF NOT EXISTS idx_categories_order ON categories(is_active,sort_order,name);

CREATE INDEX IF NOT EXISTS idx_files_message ON files(message_id);

CREATE INDEX IF NOT EXISTS idx_files_project ON files(project_id);

CREATE INDEX IF NOT EXISTS idx_files_topic ON files(topic_id);

CREATE INDEX IF NOT EXISTS idx_message_reads_message ON message_reads(message_id);

CREATE INDEX IF NOT EXISTS idx_messages_all_cursor ON messages(topic_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id);

CREATE INDEX IF NOT EXISTS idx_messages_topic_created ON messages(topic_id, created_at);

CREATE INDEX IF NOT EXISTS idx_messages_unread_global ON messages(created_at, topic_id, sender_id, id) WHERE unread_eligible = 1 AND visibility = 'visible';

CREATE INDEX IF NOT EXISTS idx_messages_unread_topic_created
ON messages(topic_id, created_at, sender_id, id)
WHERE unread_eligible = 1 AND visibility = 'visible';

CREATE INDEX IF NOT EXISTS idx_messages_visible_cursor ON messages(topic_id, created_at DESC, id DESC) WHERE visibility = 'visible';

CREATE INDEX IF NOT EXISTS idx_participants_project ON participants(project_id);

CREATE INDEX IF NOT EXISTS idx_portal_presence_seen ON portal_presence(seen_at);

CREATE INDEX IF NOT EXISTS idx_projects_last_opened ON projects(last_opened_at, created_at, id);

CREATE INDEX IF NOT EXISTS idx_projects_pin_order ON projects(pinned_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_status_created ON projects(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_one_per_user ON sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_support_agents_status ON support_agents(status,updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_assigned ON support_conversations(assigned_to,status,updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_conversations_vendor ON support_conversations(vendor_id);

CREATE INDEX IF NOT EXISTS idx_support_messages_conversation ON support_messages(conversation_id,created_at);

CREATE INDEX IF NOT EXISTS idx_support_messages_role_time ON support_messages(conversation_id, sender_role, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_support_one_open_per_vendor ON support_conversations(vendor_id) WHERE status IN ('waiting','active');

CREATE INDEX IF NOT EXISTS idx_support_queue ON support_conversations(status,updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_vendor_latest ON support_conversations(vendor_id, (status <> 'closed') DESC, COALESCE(last_message_at, created_at) DESC);

CREATE INDEX IF NOT EXISTS idx_topic_notification_activity_topic ON topic_notification_activity(topic_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_topic_push_session ON topic_push_subscriptions(session_hash);

CREATE INDEX IF NOT EXISTS idx_topic_push_user ON topic_push_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_topic_unlocks_topic ON topic_unlocks(topic_id);

CREATE INDEX IF NOT EXISTS idx_topics_portal_order
ON topics(project_id, sort_order, created_at) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_topics_priority ON topics(project_id, is_priority, pinned_at);

CREATE INDEX IF NOT EXISTS idx_topics_project ON topics(project_id, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_topics_project_pin_order
ON topics(project_id, pinned_at DESC, sort_order, created_at)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_removal_batch ON users(removal_batch) WHERE removal_batch IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vdp_google_oauth_states_created ON vdp_google_oauth_states(created_at);

CREATE INDEX IF NOT EXISTS local_auth_challenge_expiry ON local_auth_challenges(expires_at);

CREATE VIEW IF NOT EXISTS auction_current_assignments AS
SELECT a.auction_id, a.vendor_id, a.acknowledged_at
FROM auction_assignments a
WHERE NOT EXISTS (
  SELECT 1 FROM auction_revoked_assignments r
  WHERE r.auction_id=a.auction_id AND r.vendor_id=a.vendor_id
);

CREATE VIEW IF NOT EXISTS support_thread_rebuild AS
SELECT v.id AS vendor_id, COUNT(m.id) AS message_count,
  (SELECT sm.body FROM support_messages sm JOIN support_conversations sc ON sc.id = sm.conversation_id WHERE sc.vendor_id = v.id ORDER BY sm.created_at DESC, sm.rowid DESC LIMIT 1) AS last_message_body,
  MAX(m.created_at) AS last_message_at,
  (SELECT sm.rowid FROM support_messages sm JOIN support_conversations sc ON sc.id = sm.conversation_id WHERE sc.vendor_id = v.id ORDER BY sm.created_at DESC, sm.rowid DESC LIMIT 1) AS last_message_rowid,
  (SELECT sm.sender_role FROM support_messages sm JOIN support_conversations sc ON sc.id = sm.conversation_id WHERE sc.vendor_id = v.id ORDER BY sm.created_at DESC, sm.rowid DESC LIMIT 1) AS last_sender_role,
  MAX(CASE WHEN m.sender_role = 'procurement' THEN m.created_at END) AS last_agent_message_at,
  (SELECT MIN(sm.created_at) FROM support_messages sm JOIN support_conversations sc ON sc.id = sm.conversation_id
   WHERE sc.vendor_id = v.id AND sm.sender_role = 'vendor' AND sm.created_at > COALESCE((SELECT MAX(am.created_at) FROM support_messages am JOIN support_conversations ac ON ac.id = am.conversation_id WHERE ac.vendor_id = v.id AND am.sender_role = 'procurement'), 0)) AS first_unanswered_at
FROM users v JOIN support_conversations c ON c.vendor_id = v.id LEFT JOIN support_messages m ON m.conversation_id = c.id GROUP BY v.id;

CREATE TRIGGER IF NOT EXISTS auction_ack_event AFTER UPDATE OF acknowledged_at ON auction_assignments
WHEN OLD.acknowledged_at IS NULL AND NEW.acknowledged_at IS NOT NULL BEGIN
 INSERT INTO auction_events(id, auction_id, actor_id, type, created_at, detail)
 SELECT lower(hex(randomblob(16))), id, NEW.vendor_id, 'ack', NEW.acknowledged_at,
        json_object('rfqVersion', rfq_version) FROM auctions WHERE id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_apply_revision AFTER INSERT ON auction_revisions WHEN NEW.version > 1 BEGIN
  UPDATE auction_rfqs SET specification=NEW.specification
    WHERE id=(SELECT rfq_id FROM auctions WHERE id=NEW.auction_id);
  UPDATE auctions SET rfq_version=NEW.version,
    paused_remaining_ms=CASE WHEN status='live' THEN MAX(1,deadline-NEW.created_at) ELSE paused_remaining_ms END,
    status_actor_id=NEW.actor_id,
    status=CASE WHEN status='live' THEN 'paused' ELSE status END
    WHERE id=NEW.auction_id;
  UPDATE auction_assignments SET acknowledged_at=NULL WHERE auction_id=NEW.auction_id;
  INSERT INTO auction_events VALUES(lower(hex(randomblob(16))),NEW.auction_id,NEW.actor_id,'revision',
    NEW.created_at,json_object('version',NEW.version,'reason',NEW.reason));
END;

CREATE TRIGGER IF NOT EXISTS auction_apply_vendor_add AFTER INSERT ON auction_events WHEN NEW.type='vendor_added' BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM users WHERE id=json_extract(NEW.detail,'$.vendorId')
      AND role='vendor' AND status='active' AND removal_batch IS NULL
  ) THEN RAISE(ABORT,'Auction invite requires an active vendor') END;
  INSERT INTO auction_assignments(auction_id,vendor_id)
    VALUES(NEW.auction_id,json_extract(NEW.detail,'$.vendorId'))
    ON CONFLICT(auction_id,vendor_id) DO UPDATE SET acknowledged_at=NULL;
  DELETE FROM auction_revoked_assignments
    WHERE auction_id=NEW.auction_id AND vendor_id=json_extract(NEW.detail,'$.vendorId');
END;

CREATE TRIGGER IF NOT EXISTS auction_apply_vendor_removal AFTER INSERT ON auction_events WHEN NEW.type='vendor_removed' BEGIN
  INSERT INTO auction_revoked_assignments(auction_id,vendor_id)
    VALUES(NEW.auction_id,json_extract(NEW.detail,'$.vendorId'));
END;

CREATE TRIGGER IF NOT EXISTS auction_bid_event AFTER INSERT ON auction_bids BEGIN
 INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
 VALUES(NEW.id,NEW.auction_id,NEW.vendor_id,'bid',NEW.created_at,json_object('amount',NEW.amount));
END;

CREATE TRIGGER IF NOT EXISTS auction_bid_guard BEFORE INSERT ON auction_bids BEGIN
 SELECT CASE WHEN NOT EXISTS (
 SELECT 1 FROM auctions a JOIN auction_assignments av ON av.auction_id=a.id
 JOIN users u ON u.id=av.vendor_id
 WHERE a.id=NEW.auction_id AND av.vendor_id=NEW.vendor_id AND av.acknowledged_at IS NOT NULL
 AND a.status='live' AND a.deadline > CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
 AND u.role='vendor' AND u.status='active' AND u.removal_batch IS NULL
 ) THEN RAISE(ABORT,'Auction tidak aktif, belum ACK, atau akses vendor tidak valid.') END;
 SELECT CASE WHEN NEW.amount >= COALESCE((SELECT MIN(amount) FROM auction_bids
 WHERE auction_id=NEW.auction_id AND vendor_id=NEW.vendor_id),9007199254740992)
 THEN RAISE(ABORT,'Bid harus lebih rendah dari harga Anda sebelumnya.') END;
END;

CREATE TRIGGER IF NOT EXISTS auction_bid_requires_invitation BEFORE INSERT ON auction_bids
WHEN EXISTS(SELECT 1 FROM auction_revoked_assignments WHERE auction_id=NEW.auction_id AND vendor_id=NEW.vendor_id)
BEGIN
  SELECT RAISE(ABORT,'Auction tidak aktif untuk vendor ini.');
END;

CREATE TRIGGER IF NOT EXISTS auction_extend_on_bid AFTER INSERT ON auction_bids
WHEN EXISTS (SELECT 1 FROM auctions WHERE id=NEW.auction_id AND close_method='auto'
  AND extensions_used < extension_limit AND deadline - NEW.created_at BETWEEN 0 AND extension_window * 1000)
BEGIN
  UPDATE auctions SET deadline=deadline + extension_seconds * 1000, extensions_used=extensions_used+1
    WHERE id=NEW.auction_id;
  INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
    SELECT lower(hex(randomblob(16))),id,NULL,'extension',NEW.created_at,
      json_object('deadline',deadline,'extension',extensions_used)
    FROM auctions WHERE id=NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_initial_revision AFTER INSERT ON auctions BEGIN
  INSERT INTO auction_revisions
    SELECT NEW.id,1,specification,'RFQ awal',NEW.created_by,NEW.created_at
    FROM auction_rfqs WHERE id=NEW.rfq_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_snapshot_on_close AFTER UPDATE OF status ON auctions
WHEN NEW.status='closed' AND OLD.status<>'closed' BEGIN
  INSERT INTO auction_reports
    SELECT NEW.id, r.reference, r.title, r.specification, NEW.rfq_version, NEW.currency,
      CASE WHEN NEW.status_actor_id IS NULL THEN NEW.deadline
           ELSE CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) END
    FROM auction_rfqs r WHERE r.id=NEW.rfq_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_snapshot_results AFTER INSERT ON auction_reports BEGIN
  INSERT INTO auction_report_results(auction_id,vendor_id,vendor_name,rank,amount,bid_count,acknowledged_at)
  SELECT NEW.auction_id, av.vendor_id, u.name, ranking.position, ranking.amount,
         COALESCE(ranking.bid_count,0), av.acknowledged_at
    FROM auction_assignments av JOIN users u ON u.id=av.vendor_id
    LEFT JOIN (
      SELECT vendor_id, amount, bid_count, ROW_NUMBER() OVER(ORDER BY amount,created_at,sequence) AS position
        FROM (
          SELECT vendor_id,amount,created_at,rowid AS sequence,COUNT(*) OVER(PARTITION BY vendor_id) AS bid_count,
                 ROW_NUMBER() OVER(PARTITION BY vendor_id ORDER BY amount,created_at,rowid) AS best
          FROM auction_bids WHERE auction_id=NEW.auction_id
        ) WHERE best=1
    ) ranking ON ranking.vendor_id=av.vendor_id
    WHERE av.auction_id=NEW.auction_id AND (ranking.vendor_id IS NOT NULL OR NOT EXISTS(
      SELECT 1 FROM auction_revoked_assignments r WHERE r.auction_id=av.auction_id AND r.vendor_id=av.vendor_id
    ));
END;

CREATE TRIGGER IF NOT EXISTS auction_status_event AFTER UPDATE OF status ON auctions WHEN OLD.status <> NEW.status BEGIN
 INSERT INTO auction_events(id, auction_id, actor_id, type, created_at, detail)
 VALUES(lower(hex(randomblob(16))), NEW.id, NEW.status_actor_id, 'lifecycle',
        CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER),
        json_object('from', OLD.status, 'to', NEW.status));
END;

CREATE TRIGGER IF NOT EXISTS move_topic_project_refs AFTER UPDATE OF project_id ON topics
WHEN OLD.project_id <> NEW.project_id
BEGIN
  UPDATE messages SET project_id = NEW.project_id WHERE topic_id = NEW.id;
  UPDATE files SET project_id = NEW.project_id
    WHERE topic_id = NEW.id OR (topic_id IS NULL AND message_id IN
      (SELECT id FROM messages WHERE topic_id = NEW.id));

  INSERT INTO participants (id, project_id, user_id, alias, joined_at)
    SELECT 'pa_' || lower(hex(randomblob(16))), NEW.project_id, p.user_id,
      'pa_' || lower(hex(randomblob(16))), p.joined_at
    FROM participants p WHERE p.project_id = OLD.project_id AND p.user_id IN
      (SELECT user_id FROM topic_vendor_aliases WHERE topic_id = NEW.id
       UNION SELECT sender_id FROM messages WHERE topic_id = NEW.id)
    ON CONFLICT(project_id, user_id) DO NOTHING;
END;

CREATE TRIGGER IF NOT EXISTS preserve_project_content BEFORE DELETE ON projects
WHEN EXISTS (SELECT 1 FROM topics WHERE project_id = OLD.id)
  OR EXISTS (SELECT 1 FROM messages WHERE project_id = OLD.id)
  OR EXISTS (SELECT 1 FROM files WHERE project_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'Project content must be transferred before deletion');
END;

CREATE TRIGGER IF NOT EXISTS support_stats_conversation_delete AFTER DELETE ON support_conversations BEGIN
  DELETE FROM support_thread_stats WHERE vendor_id = OLD.vendor_id;
  INSERT INTO support_thread_stats SELECT * FROM support_thread_rebuild WHERE vendor_id = OLD.vendor_id;
END;

CREATE TRIGGER IF NOT EXISTS support_stats_delete AFTER DELETE ON support_messages BEGIN
  UPDATE support_conversation_stats SET message_count = MAX(0, message_count - 1),
    last_message_body = (SELECT body FROM support_messages WHERE conversation_id = OLD.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1),
    last_message_at = (SELECT created_at FROM support_messages WHERE conversation_id = OLD.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1),
    last_message_rowid = (SELECT rowid FROM support_messages WHERE conversation_id = OLD.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1)
  WHERE conversation_id = OLD.conversation_id;
  REPLACE INTO support_thread_stats SELECT * FROM support_thread_rebuild WHERE vendor_id = (SELECT vendor_id FROM support_conversations WHERE id = OLD.conversation_id);
END;

CREATE TRIGGER IF NOT EXISTS support_stats_insert AFTER INSERT ON support_messages BEGIN
  INSERT INTO support_conversation_stats VALUES (NEW.conversation_id, 1, NEW.body, NEW.created_at, NEW.rowid)
  ON CONFLICT(conversation_id) DO UPDATE SET
    message_count = message_count + 1,
    last_message_body = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.rowid) > (last_message_at, last_message_rowid) THEN NEW.body ELSE last_message_body END,
    last_message_rowid = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.rowid) > (last_message_at, last_message_rowid) THEN NEW.rowid ELSE last_message_rowid END,
    last_message_at = MAX(COALESCE(last_message_at, NEW.created_at), NEW.created_at);
  INSERT INTO support_thread_stats(vendor_id, message_count, last_message_body, last_message_at, last_message_rowid, last_sender_role, last_agent_message_at, first_unanswered_at)
  SELECT vendor_id, 1, NEW.body, NEW.created_at, NEW.rowid, NEW.sender_role,
    CASE WHEN NEW.sender_role = 'procurement' THEN NEW.created_at END,
    CASE WHEN NEW.sender_role = 'vendor' AND NEW.created_at > 0 THEN NEW.created_at END
  FROM support_conversations WHERE id = NEW.conversation_id
  ON CONFLICT(vendor_id) DO UPDATE SET
    message_count = message_count + 1,
    last_message_body = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.rowid) > (last_message_at, last_message_rowid) THEN NEW.body ELSE last_message_body END,
    last_sender_role = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.rowid) > (last_message_at, last_message_rowid) THEN NEW.sender_role ELSE last_sender_role END,
    last_message_rowid = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.rowid) > (last_message_at, last_message_rowid) THEN NEW.rowid ELSE last_message_rowid END,
    last_message_at = MAX(COALESCE(last_message_at, NEW.created_at), NEW.created_at),
    first_unanswered_at = CASE WHEN NEW.sender_role = 'procurement' THEN
      (SELECT MIN(sm.created_at) FROM support_messages sm JOIN support_conversations sc ON sc.id = sm.conversation_id
       WHERE sc.vendor_id = support_thread_stats.vendor_id AND sm.sender_role = 'vendor'
         AND sm.created_at > MAX(COALESCE(last_agent_message_at, 0), NEW.created_at))
      WHEN NEW.created_at > COALESCE(last_agent_message_at, 0) THEN MIN(COALESCE(first_unanswered_at, NEW.created_at), NEW.created_at)
      ELSE first_unanswered_at END,
    last_agent_message_at = CASE WHEN NEW.sender_role = 'procurement' THEN MAX(COALESCE(last_agent_message_at, NEW.created_at), NEW.created_at) ELSE last_agent_message_at END;
END;

CREATE TRIGGER IF NOT EXISTS support_stats_update AFTER UPDATE OF conversation_id, body, created_at, sender_role ON support_messages BEGIN
  INSERT OR IGNORE INTO support_conversation_stats(conversation_id) VALUES (NEW.conversation_id);
  UPDATE support_conversation_stats SET
    message_count = (SELECT COUNT(*) FROM support_messages WHERE conversation_id = support_conversation_stats.conversation_id),
    last_message_body = (SELECT body FROM support_messages WHERE conversation_id = support_conversation_stats.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1),
    last_message_at = (SELECT created_at FROM support_messages WHERE conversation_id = support_conversation_stats.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1),
    last_message_rowid = (SELECT rowid FROM support_messages WHERE conversation_id = support_conversation_stats.conversation_id ORDER BY created_at DESC, rowid DESC LIMIT 1)
  WHERE conversation_id IN (OLD.conversation_id, NEW.conversation_id);
  REPLACE INTO support_thread_stats SELECT * FROM support_thread_rebuild WHERE vendor_id IN (SELECT vendor_id FROM support_conversations WHERE id IN (OLD.conversation_id, NEW.conversation_id));
END;

CREATE TRIGGER IF NOT EXISTS topic_stats_delete AFTER DELETE ON messages WHEN OLD.visibility = 'visible' BEGIN
  UPDATE topic_message_stats SET message_count = MAX(0, message_count - 1),
    last_message_id = (SELECT id FROM messages WHERE topic_id = OLD.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1),
    last_message_at = (SELECT created_at FROM messages WHERE topic_id = OLD.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1),
    last_message_body = (SELECT body FROM messages WHERE topic_id = OLD.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1)
  WHERE topic_id = OLD.topic_id;
END;

CREATE TRIGGER IF NOT EXISTS topic_stats_insert AFTER INSERT ON messages WHEN NEW.visibility = 'visible' BEGIN
  INSERT INTO topic_message_stats(topic_id, message_count, last_message_id, last_message_at, last_message_body)
  VALUES (NEW.topic_id, 1, NEW.id, NEW.created_at, NEW.body)
  ON CONFLICT(topic_id) DO UPDATE SET
    message_count = message_count + 1,
    last_message_body = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.id) > (last_message_at, last_message_id) THEN NEW.body ELSE last_message_body END,
    last_message_id = CASE WHEN last_message_at IS NULL OR (NEW.created_at, NEW.id) > (last_message_at, last_message_id) THEN NEW.id ELSE last_message_id END,
    last_message_at = MAX(COALESCE(last_message_at, NEW.created_at), NEW.created_at);
END;

CREATE TRIGGER IF NOT EXISTS topic_stats_update AFTER UPDATE OF topic_id, visibility, body, created_at, id ON messages BEGIN
  INSERT OR IGNORE INTO topic_message_stats(topic_id) VALUES (NEW.topic_id);
  UPDATE topic_message_stats SET
    message_count = (SELECT COUNT(*) FROM messages WHERE topic_id = topic_message_stats.topic_id AND visibility = 'visible'),
    last_message_id = (SELECT id FROM messages WHERE topic_id = topic_message_stats.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1),
    last_message_at = (SELECT created_at FROM messages WHERE topic_id = topic_message_stats.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1),
    last_message_body = (SELECT body FROM messages WHERE topic_id = topic_message_stats.topic_id AND visibility = 'visible' ORDER BY created_at DESC, id DESC LIMIT 1)
  WHERE topic_id IN (OLD.topic_id, NEW.topic_id);
END;

CREATE TRIGGER IF NOT EXISTS user_profile_changed AFTER UPDATE OF name,username,status,password_version ON users
BEGIN
  UPDATE users SET updated_at=unixepoch()*1000 WHERE id=NEW.id;
END;

-- Staff poll this list frequently. Keep exact totals with the source change
-- in the same transaction, including invitation revocations and reinstatements.
CREATE TABLE IF NOT EXISTS auction_list_totals (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  bid_count INTEGER NOT NULL DEFAULT 0,
  vendor_count INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS auction_list_init AFTER INSERT ON auctions BEGIN
  INSERT INTO auction_list_totals(auction_id) VALUES (NEW.id);
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_insert AFTER INSERT ON auction_bids BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_delete AFTER DELETE ON auction_bids BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count - 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_bid_move AFTER UPDATE OF auction_id ON auction_bids
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET bid_count = bid_count - 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET bid_count = bid_count + 1 WHERE auction_id = NEW.auction_id;
END;

-- Every revoked row has a composite foreign key to its assignment, so the
-- active invitation count is the number of assignments minus revoked rows.
CREATE TRIGGER IF NOT EXISTS auction_list_invite_insert AFTER INSERT ON auction_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_invite_delete AFTER DELETE ON auction_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_invite_move AFTER UPDATE OF auction_id ON auction_assignments
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_insert AFTER INSERT ON auction_revoked_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = NEW.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_delete AFTER DELETE ON auction_revoked_assignments BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = OLD.auction_id;
END;

CREATE TRIGGER IF NOT EXISTS auction_list_revoke_move AFTER UPDATE OF auction_id ON auction_revoked_assignments
WHEN OLD.auction_id <> NEW.auction_id BEGIN
  UPDATE auction_list_totals SET vendor_count = vendor_count + 1 WHERE auction_id = OLD.auction_id;
  UPDATE auction_list_totals SET vendor_count = vendor_count - 1 WHERE auction_id = NEW.auction_id;
END;

INSERT INTO auction_list_totals(auction_id, bid_count, vendor_count)
SELECT a.id,
       (SELECT count(*) FROM auction_bids b WHERE b.auction_id = a.id),
       (SELECT count(*) FROM auction_current_assignments v WHERE v.auction_id = a.id)
FROM auctions a WHERE 1
ON CONFLICT(auction_id) DO UPDATE SET
  bid_count = excluded.bid_count, vendor_count = excluded.vendor_count
WHERE bid_count <> excluded.bid_count OR vendor_count <> excluded.vendor_count;

-- Increment a staff counter and the affected vendor's counter on each discussion change.
CREATE TABLE IF NOT EXISTS auction_discussion_revisions (
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (auction_id, viewer_id)
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS auction_discussion_revision_insert
AFTER INSERT ON auction_questions
BEGIN
  INSERT INTO auction_discussion_revisions(auction_id,viewer_id,revision)
    VALUES (NEW.auction_id,'',1),(NEW.auction_id,NEW.vendor_id,1)
    ON CONFLICT (auction_id,viewer_id) DO UPDATE SET revision=revision+1;
END;

CREATE TRIGGER IF NOT EXISTS auction_discussion_revision_answer
AFTER UPDATE OF question,answer,answered_at ON auction_questions WHEN NEW.question IS NOT OLD.question OR NEW.answer IS NOT OLD.answer OR NEW.answered_at IS NOT OLD.answered_at
BEGIN
  INSERT INTO auction_discussion_revisions(auction_id,viewer_id,revision)
    VALUES (NEW.auction_id,'',1),(NEW.auction_id,NEW.vendor_id,1)
    ON CONFLICT (auction_id,viewer_id) DO UPDATE SET revision=revision+1;
END;
CREATE TABLE IF NOT EXISTS auction_badge_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  audience TEXT NOT NULL,
  auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  UNIQUE(audience, source_id)
);
CREATE INDEX IF NOT EXISTS auction_badge_lookup ON auction_badge_events(audience, seq);
CREATE TABLE IF NOT EXISTS auction_badge_reads (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  audience TEXT NOT NULL,
  seen INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS auction_badge_bid AFTER INSERT ON auction_bids BEGIN
  INSERT INTO auction_badge_events(audience,auction_id,source_id) VALUES ('staff',NEW.auction_id,NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_invite AFTER INSERT ON auction_assignments
WHEN (SELECT status FROM auctions WHERE id=NEW.auction_id)<>'draft' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id) VALUES ('vendor:'||NEW.vendor_id,NEW.auction_id,NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_publish AFTER UPDATE OF status ON auctions
WHEN OLD.status='draft' AND NEW.status='live' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id)
    SELECT 'vendor:'||vendor_id,NEW.id,NEW.id FROM auction_current_assignments WHERE auction_id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_revoke AFTER INSERT ON auction_revoked_assignments BEGIN
  DELETE FROM auction_badge_events WHERE audience='vendor:'||NEW.vendor_id AND source_id=NEW.auction_id;
END;
CREATE TRIGGER IF NOT EXISTS auction_badge_reinvite AFTER DELETE ON auction_revoked_assignments
WHEN (SELECT status FROM auctions WHERE id=OLD.auction_id)<>'draft' BEGIN
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id) VALUES ('vendor:'||OLD.vendor_id,OLD.auction_id,OLD.auction_id);
END;


CREATE TABLE IF NOT EXISTS auction_deletions (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id),
  deleted_by TEXT NOT NULL,
  deleted_at INTEGER NOT NULL
);

CREATE VIEW IF NOT EXISTS visible_auctions AS
SELECT a.* FROM auctions a
WHERE NOT EXISTS (SELECT 1 FROM auction_deletions d WHERE d.auction_id=a.id);
CREATE INDEX IF NOT EXISTS idx_active_vendors_name
  ON users(name,id,username) WHERE role='vendor' AND status='active' AND removal_batch IS NULL;
CREATE INDEX IF NOT EXISTS idx_active_procurement_name
  ON users(name,id) WHERE role='procurement' AND status='active' AND removal_batch IS NULL;
CREATE INDEX IF NOT EXISTS idx_catalog_changes_vendor
  ON portal_vendor_catalog_changes(vendor_id,id DESC);

-- RFQ lines use the catalog item code. The catalog record ID is independent.
CREATE INDEX IF NOT EXISTS idx_barang_rfq_item_code
  ON portal_catalog(json_extract(record,'$.itemCode')) WHERE kind='barang';

-- One row per Live RFQ that actually differs, for previews and write-through updates.
-- A missing or ambiguous catalog match keeps the last effective specification.
CREATE VIEW IF NOT EXISTS auction_live_item_spec_updates AS
WITH live_sources AS (
  SELECT a.id AS auction_id, r.id AS rfq_id, r.specification AS original,
         instr(r.specification, char(10)||'%%RA-DATA%%') AS marker
    FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
   WHERE a.status='live' AND a.deadline > (julianday('now')-2440587.5)*86400000
), payloads AS (
  SELECT auction_id, rfq_id, substr(original,1,marker-1+length(char(10)||'%%RA-DATA%%')) AS prefix,
         substr(original,marker+length(char(10)||'%%RA-DATA%%')) AS payload
    FROM live_sources WHERE marker>0
), lines AS (
  SELECT p.*, item.key AS position, item.type AS item_type,
         CASE WHEN item.type='object' THEN item.value ELSE '{}' END AS item
    FROM payloads p, json_each(CASE WHEN json_valid(p.payload) THEN p.payload ELSE '{}' END,'$.items') item
   WHERE CASE WHEN json_valid(p.payload) THEN json_type(p.payload,'$.items') END='array'
), resolved AS (
  SELECT l.*, json_extract(l.item,'$.code') AS code,
         CASE WHEN json_type(c.record,'$.specification')='text'
              THEN json_extract(c.record,'$.specification') END AS catalog_spec
    FROM lines l LEFT JOIN portal_catalog c
      ON c.kind='barang' AND json_type(l.item,'$.code')='text' AND json_extract(l.item,'$.code')<>''
     AND json_extract(c.record,'$.itemCode')=json_extract(l.item,'$.code')
     AND NOT EXISTS (SELECT 1 FROM portal_catalog other
                      WHERE other.kind='barang' AND other.rowid<>c.rowid
                        AND json_extract(other.record,'$.itemCode')=json_extract(l.item,'$.code'))
), compared AS (
  SELECT *, catalog_spec IS NOT NULL AND catalog_spec IS NOT json_extract(item,'$.spec') AS differs
    FROM resolved
)
SELECT auction_id, rfq_id, json_group_array(code) FILTER (WHERE differs) AS changed_codes,
       prefix || json_set(payload,'$.items',json('[' || group_concat(
         CASE WHEN differs THEN json_set(item,'$.spec',catalog_spec) ELSE item END,
         ',' ORDER BY position) || ']')) AS specification
  FROM compared GROUP BY auction_id,rfq_id
HAVING max(differs) AND min(item_type='object');

CREATE TRIGGER IF NOT EXISTS auction_specs_on_catalog_insert
AFTER INSERT ON portal_catalog WHEN NEW.kind='barang' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND json_extract(NEW.record,'$.itemCode') IN (SELECT value FROM json_each(u.changed_codes));
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_catalog_update
AFTER UPDATE OF record ON portal_catalog WHEN NEW.kind='barang' AND (
  json_extract(NEW.record,'$.itemCode') IS NOT json_extract(OLD.record,'$.itemCode')
  OR json_extract(NEW.record,'$.specification') IS NOT json_extract(OLD.record,'$.specification')
) BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND EXISTS (SELECT 1 FROM json_each(u.changed_codes)
     WHERE value IN (json_extract(NEW.record,'$.itemCode'),json_extract(OLD.record,'$.itemCode')));
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_live_insert
AFTER INSERT ON auctions WHEN NEW.status='live' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND u.auction_id=NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS auction_specs_on_go_live
AFTER UPDATE OF status ON auctions WHEN NEW.status='live' AND OLD.status<>'live' BEGIN
  UPDATE auction_rfqs SET specification=u.specification FROM auction_live_item_spec_updates u
   WHERE auction_rfqs.id=u.rfq_id AND u.auction_id=NEW.id;
END;

-- Each list mutation publishes a monotonically increasing revision. Marking
-- rooms as well lets an invited vendor skip changes to unrelated RFQs.
CREATE TABLE IF NOT EXISTS auction_list_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  epoch TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  revision INTEGER NOT NULL
);
INSERT INTO auction_list_revision(id, revision) VALUES (1, 1)
ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS auction_list_room_revision (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id) ON UPDATE CASCADE ON DELETE CASCADE,
  revision INTEGER NOT NULL
) WITHOUT ROWID;

-- Centralize counter updates without storing an event log or writing a row per vendor.
CREATE VIEW IF NOT EXISTS auction_list_invalidations AS
SELECT auction_id FROM auction_list_room_revision WHERE 0;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_invalidate
INSTEAD OF INSERT ON auction_list_invalidations BEGIN
  UPDATE auction_list_revision SET revision = revision + 1 WHERE id = 1;
  INSERT INTO auction_list_room_revision(auction_id, revision)
  SELECT a.id, v.revision FROM auctions a JOIN auction_list_revision v ON v.id = 1
  WHERE a.id = NEW.auction_id
  ON CONFLICT(auction_id) DO UPDATE SET revision = excluded.revision;
END;

-- Existing totals triggers handle auction creation, bid counts and invitations
-- (including revocation and reinstatement) in the same transaction.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_insert AFTER INSERT ON auction_list_totals BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_delete AFTER DELETE ON auction_list_totals BEGIN
  INSERT INTO auction_list_invalidations VALUES (OLD.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_totals_update AFTER UPDATE ON auction_list_totals
WHEN OLD.auction_id IS NOT NEW.auction_id OR OLD.bid_count IS NOT NEW.bid_count
  OR OLD.vendor_count IS NOT NEW.vendor_count BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
  INSERT INTO auction_list_invalidations SELECT OLD.auction_id WHERE OLD.auction_id IS NOT NEW.auction_id;
END;

-- The list includes all auction fields, including the deadline, pause state and version.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_auction_update AFTER UPDATE ON auctions BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_rfq_update
AFTER UPDATE OF id, reference, title, specification ON auction_rfqs
WHEN OLD.id IS NOT NEW.id OR OLD.reference IS NOT NEW.reference OR OLD.title IS NOT NEW.title
  OR OLD.specification IS NOT NEW.specification BEGIN
  INSERT INTO auction_list_invalidations SELECT id FROM auctions WHERE rfq_id IN (OLD.id, NEW.id);
END;

-- These can change a vendor's list while the total counts stay the same.
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_assignment_update
AFTER UPDATE OF vendor_id, acknowledged_at ON auction_assignments
WHEN OLD.vendor_id IS NOT NEW.vendor_id OR OLD.acknowledged_at IS NOT NEW.acknowledged_at BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_bid_vendor AFTER UPDATE OF vendor_id ON auction_bids
WHEN OLD.vendor_id IS NOT NEW.vendor_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_revoked_vendor
AFTER UPDATE OF vendor_id ON auction_revoked_assignments WHEN OLD.vendor_id IS NOT NEW.vendor_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;

CREATE TRIGGER IF NOT EXISTS rfq_list_revision_hide AFTER INSERT ON auction_deletions BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_restore AFTER DELETE ON auction_deletions BEGIN
  INSERT INTO auction_list_invalidations VALUES (OLD.auction_id);
END;
CREATE TRIGGER IF NOT EXISTS rfq_list_revision_hidden_id AFTER UPDATE OF auction_id ON auction_deletions
WHEN OLD.auction_id IS NOT NEW.auction_id BEGIN
  INSERT INTO auction_list_invalidations VALUES (NEW.auction_id), (OLD.auction_id);
END;

-- 8811 covers RFQ metadata, visibility, invitations, bid counts and bid ownership.
-- Track the remaining inputs to the staff dashboard without invalidating RFQ lists.
CREATE TABLE IF NOT EXISTS auction_dashboard_revision (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO auction_dashboard_revision(id) VALUES(1) ON CONFLICT(id) DO NOTHING;

CREATE TRIGGER IF NOT EXISTS dashboard_rank_bid_update AFTER UPDATE ON auction_bids
WHEN OLD.id IS NOT NEW.id OR OLD.amount IS NOT NEW.amount OR OLD.created_at IS NOT NEW.created_at OR OLD.rowid IS NOT NEW.rowid
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

-- Bid tax is taken from the event with the bid's ID; replacement/import can
-- create that association even if the original event did not exist.
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_insert AFTER INSERT ON auction_events
WHEN EXISTS(SELECT 1 FROM auction_bids WHERE id=NEW.id)
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_delete AFTER DELETE ON auction_events
WHEN json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn'
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_event_update AFTER UPDATE OF id,detail ON auction_events
WHEN (json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn')
  IS NOT (json_extract(CASE WHEN json_valid(NEW.detail) THEN NEW.detail END,'$.taxMode') IS 'non_ppn')
  OR (OLD.id IS NOT NEW.id AND (
    json_extract(CASE WHEN json_valid(OLD.detail) THEN OLD.detail END,'$.taxMode') IS 'non_ppn'
    OR json_extract(CASE WHEN json_valid(NEW.detail) THEN NEW.detail END,'$.taxMode') IS 'non_ppn'))
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

-- INSERT also covers SQLite INSERT OR REPLACE; ordinary status/name checks
-- during authentication do not write to the dashboard revision.
CREATE TRIGGER IF NOT EXISTS dashboard_rank_user_insert AFTER INSERT ON users
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_user_update AFTER UPDATE OF id,name ON users
WHEN OLD.id IS NOT NEW.id OR OLD.name IS NOT NEW.name
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_rfq_insert AFTER INSERT ON auction_rfqs
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_insert AFTER INSERT ON auction_reports
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_delete AFTER DELETE ON auction_reports
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_report_update AFTER UPDATE OF auction_id,closed_at ON auction_reports
WHEN OLD.auction_id IS NOT NEW.auction_id OR OLD.closed_at IS NOT NEW.closed_at
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_insert AFTER INSERT ON auction_report_results
WHEN NEW.amount IS NOT NULL OR EXISTS(SELECT 1 FROM auction_bids WHERE auction_id=NEW.auction_id AND vendor_id=NEW.vendor_id)
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_delete AFTER DELETE ON auction_report_results
WHEN OLD.amount IS NOT NULL
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS dashboard_rank_result_update AFTER UPDATE OF auction_id,vendor_id,amount ON auction_report_results
WHEN OLD.amount IS NOT NEW.amount OR ((OLD.amount IS NOT NULL OR NEW.amount IS NOT NULL)
  AND (OLD.auction_id IS NOT NEW.auction_id OR OLD.vendor_id IS NOT NEW.vendor_id))
BEGIN UPDATE auction_dashboard_revision SET revision=revision+1 WHERE id=1; END;

-- One restricted window per RFQ. Its creation, access list, badge and history
-- commit together. The previous final report stays available to other invitees.
CREATE TABLE auction_extensions (
  auction_id TEXT PRIMARY KEY REFERENCES auctions(id),
  event_id TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  started_at INTEGER NOT NULL,
  deadline INTEGER NOT NULL CHECK(deadline > started_at),
  previous_closed_at INTEGER NOT NULL,
  previous_close_method TEXT NOT NULL,
  vendor_ids TEXT NOT NULL CHECK(json_type(vendor_ids)='array')
);

CREATE VIEW auction_bidding_assignments AS
SELECT av.auction_id,av.vendor_id,av.acknowledged_at
FROM auction_current_assignments av
WHERE NOT EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=av.auction_id
  AND av.vendor_id NOT IN (SELECT value FROM json_each(x.vendor_ids)));

CREATE TABLE auction_previous_reports (
  extension_id TEXT PRIMARY KEY REFERENCES auction_events(id),
  auction_id TEXT NOT NULL REFERENCES auctions(id),
  reference TEXT NOT NULL, title TEXT NOT NULL, specification TEXT NOT NULL,
  rfq_version INTEGER NOT NULL, currency TEXT NOT NULL, closed_at INTEGER NOT NULL
);
CREATE TABLE auction_previous_report_results (
  extension_id TEXT NOT NULL REFERENCES auction_previous_reports(extension_id), vendor_id TEXT NOT NULL,
  vendor_name TEXT NOT NULL, rank INTEGER, amount INTEGER, bid_count INTEGER NOT NULL, acknowledged_at INTEGER,
  PRIMARY KEY(extension_id,vendor_id)
);

CREATE TRIGGER auction_start_extension AFTER INSERT ON auction_extensions BEGIN
  INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
    VALUES(NEW.event_id,NEW.auction_id,NEW.actor_id,'restricted_extension',NEW.started_at,
      json_object('deadline',NEW.deadline,'previousClosedAt',NEW.previous_closed_at,'vendorIds',json(NEW.vendor_ids)));
  INSERT INTO auction_previous_reports
    SELECT NEW.event_id,r.auction_id,r.reference,r.title,r.specification,r.rfq_version,r.currency,r.closed_at
    FROM auction_reports r WHERE r.auction_id=NEW.auction_id;
  INSERT INTO auction_previous_report_results
    SELECT NEW.event_id,s.vendor_id,s.vendor_name,s.rank,s.amount,s.bid_count,s.acknowledged_at
    FROM auction_report_results s WHERE s.auction_id=NEW.auction_id;
  UPDATE auctions SET status='live',status_actor_id=NEW.actor_id,deadline=NEW.deadline,
    paused_remaining_ms=NULL,close_method='hard' WHERE id=NEW.auction_id;
  INSERT OR REPLACE INTO auction_badge_events(audience,auction_id,source_id)
    SELECT 'vendor:'||value,NEW.auction_id,NEW.auction_id FROM json_each(NEW.vendor_ids);
END;

-- Check the audience again at commit time, including after a slow PDF upload.
CREATE TRIGGER auction_extension_bid_guard BEFORE INSERT ON auction_bids
WHEN EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=NEW.auction_id
  AND (x.deadline<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
    OR NEW.vendor_id NOT IN (SELECT value FROM json_each(x.vendor_ids))))
BEGIN
  SELECT RAISE(ABORT,'Auction tidak aktif untuk vendor ini.');
END;

CREATE TRIGGER auction_extension_revoke AFTER INSERT ON auction_revoked_assignments
WHEN EXISTS (SELECT 1 FROM auction_extensions WHERE auction_id=NEW.auction_id)
BEGIN
  UPDATE auction_extensions SET vendor_ids=(SELECT json_group_array(value) FROM json_each(vendor_ids)
    WHERE value<>NEW.vendor_id) WHERE auction_id=NEW.auction_id;
END;

-- Free the single current report slot before the existing close trigger
-- regenerates it from every bid. Only the temporary access list expires.
CREATE TRIGGER auction_finish_extension BEFORE UPDATE OF status ON auctions
WHEN NEW.status='closed' AND OLD.status='live' AND EXISTS (
  SELECT 1 FROM auction_extensions WHERE auction_id=NEW.id)
BEGIN
  DELETE FROM auction_report_results WHERE auction_id=NEW.id;
  DELETE FROM auction_reports WHERE auction_id=NEW.id;
END;

CREATE TRIGGER auction_clear_extension AFTER UPDATE OF status ON auctions
WHEN NEW.status='closed' AND OLD.status='live' AND EXISTS (
  SELECT 1 FROM auction_extensions WHERE auction_id=NEW.id)
BEGIN
  UPDATE auctions SET close_method=(SELECT previous_close_method FROM auction_extensions WHERE auction_id=NEW.id)
    WHERE id=NEW.id;
  DELETE FROM auction_extensions WHERE auction_id=NEW.id;
END;
