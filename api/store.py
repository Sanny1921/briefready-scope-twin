"""Improvement 2: the store.

One interface, two backends. Postgres (Supabase, through the transaction
pooler) when a connection string is configured; SQLite otherwise, so the app
runs and the tests pass on a machine with no database and no secrets.

Nothing here holds a credential. The connection string is assembled at runtime
from environment variables, and the password never reaches a file or a log.
"""
from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from typing import Any, Dict, List, Optional
from decimal import Decimal
from urllib.parse import quote

SCHEMA_SQLITE = """
create table if not exists projects (
  id text primary key,
  owner_token text not null,
  title text not null,
  brief text not null,
  fingerprint text not null,
  engine text not null,
  analysis text not null,
  created_at text not null,
  updated_at text not null
);
create table if not exists scenarios (
  id text primary key,
  project_id text not null,
  name text not null,
  change_text text not null,
  baseline_fingerprint text not null,
  snapshot text not null,
  impact text not null,
  created_at text not null,
  promoted_at text
);
create table if not exists brief_exports (
  id text primary key,
  project_id text,
  fingerprint text not null,
  title text not null,
  document text not null,
  created_at text not null
);
create table if not exists decisions (
  project_id text not null,
  fingerprint text not null,
  requirement_id text not null,
  kind text not null,
  title_snapshot text not null,
  status_snapshot text not null,
  created_at text not null,
  primary key (project_id, fingerprint, requirement_id, kind)
);
create table if not exists share_responses (
  id text primary key,
  share_id text not null,
  answer text not null,
  note text not null,
  name text not null,
  created_at text not null
);
"""


def connection_string() -> str:
    """The DSN, assembled from the environment. Empty means "use SQLite"."""
    explicit = (os.environ.get("DATABASE_URL") or "").strip()
    if explicit:
        return explicit
    host = (os.environ.get("SUPABASE_DB_HOST") or "").strip()
    password = (os.environ.get("SUPABASE_DB_PASSWORD") or "").strip()
    if not host or not password:
        return ""
    user = (os.environ.get("SUPABASE_DB_USER") or "").strip()
    port = (os.environ.get("SUPABASE_DB_PORT") or "6543").strip()
    dbname = (os.environ.get("SUPABASE_DB_NAME") or "postgres").strip()
    return "postgresql://%s:%s@%s:%s/%s?sslmode=require" % (user, quote(password, safe=""), host, port, dbname)


def backend() -> "Store":
    dsn = connection_string()
    if dsn:
        return PostgresStore(dsn)
    return SQLiteStore((os.environ.get("BRIEFREADY_SQLITE") or "/tmp/briefready-round3.db").strip())


def describe() -> Dict[str, Any]:
    dsn = connection_string()
    return {"backend": "postgres" if dsn else "sqlite", "hosted": bool(dsn)}


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _new_id() -> str:
    return str(uuid.uuid4())


class Store:
    """What the API needs from a store, and nothing more."""

    kind = "abstract"

    def save_project(self, owner_token: str, analysis: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def list_projects(self, owner_token: str) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def get_project(self, project_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def save_scenario(self, project_id: str, name: str, change_text: str, snapshot: Dict[str, Any],
                      impact: Dict[str, Any], baseline_fingerprint: str) -> Dict[str, Any]:
        raise NotImplementedError

    def list_scenarios(self, project_id: str) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def list_scenarios_by_id(self, scenario_id: str) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def scenario_snapshot(self, scenario_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def delete_scenario(self, scenario_id: str) -> bool:
        raise NotImplementedError

    def promote_scenario(self, scenario_id: str, fingerprint: Optional[str] = None,
                         analysis: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def save_decisions(self, project_id: str, fingerprint: str, decisions: List[Dict[str, Any]]) -> int:
        raise NotImplementedError

    def load_decisions(self, project_id: str, fingerprint: str) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def save_export(self, project_id: str, fingerprint: str, title: str,
                    document: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def get_export(self, export_id: str) -> Optional[Dict[str, Any]]:
        raise NotImplementedError

    def save_share_response(self, share_id: str, answer: str, note: str,
                            name: str) -> Dict[str, Any]:
        raise NotImplementedError

    def list_share_responses(self, share_id: str) -> List[Dict[str, Any]]:
        raise NotImplementedError


class SQLiteStore(Store):
    kind = "sqlite"

    def __init__(self, path: str):
        self.path = path
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQLITE)

    def _connect(self):
        conn = sqlite3.connect(self.path)
        conn.row_factory = sqlite3.Row
        return conn

    def save_project(self, owner_token, analysis):
        project = analysis.get("project") or {}
        fingerprint = analysis.get("fingerprint") or ""
        with self._connect() as conn:
            existing = conn.execute(
                "select id, created_at from projects where owner_token=? and fingerprint=?",
                (owner_token, fingerprint),
            ).fetchone()
            if existing:
                return {"project_id": existing["id"], "fingerprint": fingerprint,
                        "created_at": existing["created_at"], "existed": True}
            project_id = _new_id()
            now = _now()
            conn.execute(
                "insert into projects (id, owner_token, title, brief, fingerprint, engine, analysis, created_at, updated_at)"
                " values (?,?,?,?,?,?,?,?,?)",
                (project_id, owner_token, project.get("title") or "Project", project.get("brief") or "",
                 fingerprint, project.get("engine") or analysis.get("engine", {}).get("name") or "rules",
                 json.dumps(analysis), now, now),
            )
        return {"project_id": project_id, "fingerprint": fingerprint, "created_at": now, "existed": False}

    def list_projects(self, owner_token):
        with self._connect() as conn:
            rows = conn.execute(
                "select id, title, fingerprint, engine, updated_at, analysis from projects"
                " where owner_token=? order by updated_at desc limit 10",
                (owner_token,),
            ).fetchall()
        out = []
        for row in rows:
            analysis = _loads(row["analysis"], {})
            out.append({
                "id": row["id"], "title": row["title"], "fingerprint": row["fingerprint"],
                "engine": row["engine"], "updated_at": row["updated_at"],
                "requirements": analysis.get("metrics", {}).get("total", 0),
                "effort_low": (analysis.get("effort") or {}).get("low", 0),
                "effort_high": (analysis.get("effort") or {}).get("high", 0),
                "confirmed": analysis.get("metrics", {}).get("confirmed", 0),
                "unclear": analysis.get("metrics", {}).get("unclear", 0),
                "missing": analysis.get("metrics", {}).get("missing", 0),
            })
        return out

    def get_project(self, project_id):
        with self._connect() as conn:
            row = conn.execute("select * from projects where id=?", (project_id,)).fetchone()
            if not row:
                return None
            decisions = conn.execute(
                "select * from decisions where project_id=?", (project_id,)
            ).fetchall()
        return {
            "project": _loads(row["analysis"], {}),
            "fingerprint": row["fingerprint"],
            "updated_at": row["updated_at"],
            "decisions": [dict(d) for d in decisions],
        }

    def save_scenario(self, project_id, name, change_text, snapshot, impact, baseline_fingerprint):
        scenario_id = _new_id()
        now = _now()
        with self._connect() as conn:
            conn.execute(
                "insert into scenarios (id, project_id, name, change_text, baseline_fingerprint, snapshot, impact, created_at)"
                " values (?,?,?,?,?,?,?,?)",
                (scenario_id, project_id, name, change_text, baseline_fingerprint,
                 json.dumps(snapshot), json.dumps(impact), now),
            )
        return {"scenario_id": scenario_id, "created_at": now}

    def list_scenarios(self, project_id):
        with self._connect() as conn:
            rows = conn.execute(
                "select * from scenarios where project_id=? order by created_at desc", (project_id,)
            ).fetchall()
        out = []
        for row in rows:
            impact = _loads(row["impact"], {})
            out.append({
                "id": row["id"], "name": row["name"], "change_text": row["change_text"],
                "created_at": row["created_at"], "promoted_at": row["promoted_at"],
                "requirements_after": len((_loads(row["snapshot"], {}) or {}).get("requirements") or []),
                "dependency_count": impact.get("dependency_count", 0),
                "effort_delta": impact.get("effort", {}).get("delta", {}),
                "risks": len(impact.get("risks") or []),
            })
        return out

    def list_scenarios_by_id(self, scenario_id):
        with self._connect() as conn:
            row = conn.execute("select * from scenarios where id=?", (scenario_id,)).fetchone()
        if not row:
            return []
        impact = _loads(row["impact"], {})
        snapshot = _loads(row["snapshot"], {}) or {}
        return [{
            "id": row["id"], "name": row["name"], "change_text": row["change_text"],
            "created_at": row["created_at"], "promoted_at": row["promoted_at"],
            "requirements": len(snapshot.get("requirements") or []),
            "dependency_count": impact.get("dependency_count", 0),
            "effort_before": impact.get("effort", {}).get("before", {}),
            "effort_after": impact.get("effort", {}).get("after", {}),
            "delta": impact.get("effort", {}).get("delta", {}),
            "risks": len(impact.get("risks") or []),
            "open_decisions": len(impact.get("decisions") or impact.get("open_decisions") or []),
        }]

    def scenario_snapshot(self, scenario_id):
        with self._connect() as conn:
            row = conn.execute("select snapshot from scenarios where id=?", (scenario_id,)).fetchone()
        if not row:
            return None
        return _loads(row["snapshot"], {}) or {}

    def delete_scenario(self, scenario_id):
        with self._connect() as conn:
            cur = conn.execute("delete from scenarios where id=?", (scenario_id,))
            return cur.rowcount > 0

    def promote_scenario(self, scenario_id, fingerprint=None, analysis=None):
        with self._connect() as conn:
            row = conn.execute("select * from scenarios where id=?", (scenario_id,)).fetchone()
            if not row:
                return None
            snapshot = _loads(row["snapshot"], {})
            now = _now()
            written = analysis or {"project": snapshot, "fingerprint": fingerprint or row["baseline_fingerprint"],
                                   "metrics": {}, "effort": {}, "engine": {"name": snapshot.get("engine", "rules")}}
            conn.execute(
                "update projects set analysis=?, updated_at=? where id=?",
                (json.dumps(written), now, row["project_id"]),
            )
            conn.execute("update scenarios set promoted_at=? where id=?", (now, scenario_id))
        # Hand the promoted project back: the screen that asked for the promote
        # then shows the new baseline without guessing which copy is current.
        return {"project_id": row["project_id"], "promoted_at": now, "analysis": written}

    def save_decisions(self, project_id, fingerprint, decisions):
        now = _now()
        written = 0
        with self._connect() as conn:
            for decision in decisions:
                conn.execute(
                    "insert or replace into decisions (project_id, fingerprint, requirement_id, kind,"
                    " title_snapshot, status_snapshot, created_at) values (?,?,?,?,?,?,?)",
                    (project_id, fingerprint, decision.get("requirement_id"), decision.get("kind"),
                     decision.get("title_snapshot") or "", decision.get("status_snapshot") or "", now),
                )
                written += 1
        return written

    def load_decisions(self, project_id, fingerprint):
        with self._connect() as conn:
            rows = conn.execute(
                "select requirement_id, kind, title_snapshot, status_snapshot from decisions"
                " where project_id=? and fingerprint=?", (project_id, fingerprint),
            ).fetchall()
        return [dict(row) for row in rows]


    def save_export(self, project_id, fingerprint, title, document):
        export_id = _new_id().replace("-", "")[:20]
        now = _now()
        with self._connect() as conn:
            conn.execute(
                "insert into brief_exports (id, project_id, fingerprint, title, document, created_at)"
                " values (?,?,?,?,?,?)",
                (export_id, project_id or "", fingerprint or "", title or "Project scope",
                 json.dumps(document), now),
            )
        return {"share_id": export_id, "created_at": now}

    def get_export(self, export_id):
        with self._connect() as conn:
            row = conn.execute("select * from brief_exports where id=?", (export_id,)).fetchone()
        if not row:
            return None
        document = row["document"]
        # Postgres keeps the document as jsonb and hands back a dict; SQLite
        # keeps text. One reader, both drivers.
        if isinstance(document, str):
            document = _loads(document, {})
        return {"share_id": row["id"], "title": row["title"], "created_at": row["created_at"],
                "fingerprint": row["fingerprint"], "document": document}

    def save_share_response(self, share_id, answer, note, name):
        response_id = _new_id().replace("-", "")[:20]
        now = _now()
        with self._connect() as conn:
            conn.execute(
                "insert into share_responses (id, share_id, answer, note, name, created_at)"
                " values (?,?,?,?,?,?)",
                (response_id, share_id, answer, note or "", name or "", now),
            )
        return {"response_id": response_id, "share_id": share_id, "answer": answer,
                "note": note or "", "name": name or "", "created_at": now}

    def list_share_responses(self, share_id):
        with self._connect() as conn:
            rows = conn.execute(
                "select * from share_responses where share_id=? order by created_at desc",
                (share_id,),
            ).fetchall()
        return [{"response_id": row["id"], "answer": row["answer"], "note": row["note"],
                 "name": row["name"], "created_at": row["created_at"]} for row in rows]


class PostgresStore(SQLiteStore):
    """The same interface over Postgres, through the pooler.

    Statements are written with %s placeholders, so the SQLite class's query
    strings are translated rather than duplicated: one behaviour, two drivers.
    """

    kind = "postgres"

    EXPECTED = {
        "projects": ["id", "owner_token", "title", "brief", "fingerprint", "engine",
                     "analysis", "created_at", "updated_at"],
        "scenarios": ["id", "project_id", "name", "change_text", "baseline_fingerprint",
                      "snapshot", "impact", "created_at", "promoted_at"],
        "brief_exports": ["id", "project_id", "fingerprint", "title", "document", "created_at"],
        "decisions": ["project_id", "fingerprint", "requirement_id", "kind",
                      "title_snapshot", "status_snapshot", "created_at"],
        "share_responses": ["id", "share_id", "answer", "note", "name", "created_at"],
    }

    def __init__(self, dsn: str):
        self.dsn = dsn
        self._ensure_schema()

    def _ensure_schema(self):
        """Create the tables, and bring an older table up to this schema.

        A table created by an earlier build keeps its columns: create-if-not-exists
        does nothing to it. So every expected column is added when missing, and a
        NOT NULL on a column this code does not write is dropped, which is what an
        insert would otherwise trip over.
        """
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQLITE)
            for table, columns in self.EXPECTED.items():
                rows = conn.execute(
                    "select column_name, is_nullable from information_schema.columns"
                    " where table_schema='public' and table_name=?", (table,)
                ).fetchall()
                have = {row["column_name"]: row["is_nullable"] for row in rows}
                for column in columns:
                    if column not in have:
                        conn.execute("alter table %s add column if not exists %s text" % (table, column))
                for column, nullable in have.items():
                    if column not in columns and nullable == "NO":
                        conn.execute("alter table %s alter column %s drop not null" % (table, column))

    def _connect(self):  # pragma: no cover - exercised against the live project
        import psycopg2
        import psycopg2.extras
        conn = psycopg2.connect(self.dsn, connect_timeout=10, cursor_factory=psycopg2.extras.RealDictCursor)
        return _PgConn(conn)



def _loads(value, default=None):
    """Read a JSON column whatever the driver hands back.

    SQLite returns text; Postgres with a JSONB column returns a dict already, and
    json.loads on a dict raises. Both are the same value to the app.
    """
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, (bytes, bytearray)):
        try:
            value = value.decode("utf-8")
        except Exception:
            return default
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default

def _plain(value):
    """A driver value the JSON layer can carry: dates and decimals become text."""
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def _plain_row(row):
    if row is None:
        return None
    if isinstance(row, dict):
        return {key: _plain(value) for key, value in row.items()}
    return row


class _PgRows:
    """Rows out of Postgres, with driver types flattened to text.

    A column created by an earlier build can be a timestamp where this schema
    says text, and a datetime is not JSON. Reading it as text keeps one shape.
    """

    def __init__(self, cur):
        self.cur = cur

    def fetchone(self):
        return _plain_row(self.cur.fetchone())

    def fetchall(self):
        return [_plain_row(row) for row in self.cur.fetchall()]

    def __iter__(self):
        return iter(self.fetchall())


class _PgConn:
    """sqlite3-shaped wrapper so one implementation serves both drivers."""

    def __init__(self, conn):
        self.conn = conn
        self._last = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type:
            self.conn.rollback()
        else:
            self.conn.commit()
        self.conn.close()
        return False

    def execute(self, sql: str, params=()):
        cur = self.conn.cursor()
        cur.execute(sql.replace("?", "%s"), params)
        self._last = cur
        return _PgRows(cur)

    def executescript(self, script: str):
        cur = self.conn.cursor()
        cur.execute(script)
        return cur
