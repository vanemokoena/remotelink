CREATE TABLE users (id SERIAL PRIMARY KEY, full_name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE devices (id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users ON DELETE CASCADE,
  device_name TEXT NOT NULL, device_code TEXT UNIQUE NOT NULL, lat REAL, lng REAL,
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE connection_requests (id SERIAL PRIMARY KEY, requester_id INT NOT NULL REFERENCES users,
  recipient_id INT NOT NULL REFERENCES users,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE remote_sessions (id SERIAL PRIMARY KEY, host_id INT NOT NULL REFERENCES users,
  guest_id INT NOT NULL REFERENCES users, status TEXT NOT NULL DEFAULT 'active',
  started_at TIMESTAMPTZ DEFAULT now(), ended_at TIMESTAMPTZ);
CREATE TABLE messages (id SERIAL PRIMARY KEY, session_id INT NOT NULL REFERENCES remote_sessions ON DELETE CASCADE,
  sender_id INT NOT NULL REFERENCES users, message TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());

CREATE TABLE session_activity (id SERIAL PRIMARY KEY, session_id INT NOT NULL REFERENCES remote_sessions ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users, event TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
