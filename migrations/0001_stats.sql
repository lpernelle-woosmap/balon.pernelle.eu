-- Visit statistics: no IP address, no name (the password is shared), only coarse facts.

-- One row per successful login, i.e. roughly one per device every 180 days.
CREATE TABLE logins (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,      -- ISO 8601, UTC
  city TEXT,
  country TEXT,
  device TEXT NOT NULL
);

-- One row per photo opened in the viewer ("open") or saved as an original ("save").
CREATE TABLE photo_events (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,      -- ISO 8601, UTC
  kind TEXT NOT NULL CHECK (kind IN ('open', 'save')),
  section TEXT NOT NULL,
  photo TEXT NOT NULL
);

CREATE INDEX photo_events_by_photo ON photo_events (section, photo, kind);
