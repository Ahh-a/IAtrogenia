"""
Persistência local em SQLite (RNF05).

  patients  um documento JSON por paciente sintético
  audit     trilha APPEND-ONLY (RF15): gatilhos bloqueiam UPDATE/DELETE e cada linha guarda o
            hash da anterior. Reiniciar a demo abre uma nova "época"; nada é apagado.

"Imutável" aqui significa: a aplicação não altera e adulterações são detectáveis. Quem tem acesso
ao arquivo ainda pode trocá-lo inteiro; em produção a trilha iria para um armazenamento WORM.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from app.errors import NotFound
from app.schemas import PatientRecord

_SCHEMA = """
CREATE TABLE IF NOT EXISTS patients (id TEXT PRIMARY KEY, position INTEGER NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, epoch INTEGER NOT NULL, doc TEXT NOT NULL,
  prev_hash TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit
  BEGIN SELECT RAISE(ABORT, 'audit trail is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit
  BEGIN SELECT RAISE(ABORT, 'audit trail is append-only'); END;
"""


def _digest(prev_hash: str, doc: str) -> str:
    return hashlib.sha256(f"{prev_hash}|{doc}".encode()).hexdigest()


class Storage:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.executescript(_SCHEMA)
        self._db.commit()

    def close(self) -> None:
        self._db.close()

    # ---- pacientes -------------------------------------------------------------------
    def count_patients(self) -> int:
        with self._lock:
            return self._db.execute("SELECT COUNT(*) FROM patients").fetchone()[0]

    def replace_patients(self, records: list[PatientRecord]) -> None:
        with self._lock, self._db:
            self._db.execute("DELETE FROM patients")
            self._db.executemany(
                "INSERT INTO patients (id, position, doc) VALUES (?, ?, ?)",
                [(r.id, i, r.model_dump_json()) for i, r in enumerate(records)],
            )

    def get(self, patient_id: str) -> PatientRecord:
        with self._lock:
            row = self._db.execute("SELECT doc FROM patients WHERE id = ?", (patient_id,)).fetchone()
        if row is None:
            raise NotFound("Paciente não encontrado.")
        return PatientRecord.model_validate_json(row[0])

    def list_patients(self) -> list[PatientRecord]:
        with self._lock:
            rows = self._db.execute("SELECT doc FROM patients ORDER BY position").fetchall()
        return [PatientRecord.model_validate_json(r[0]) for r in rows]

    @contextmanager
    def edit(self, patient_id: str) -> Iterator[PatientRecord]:
        """Leitura-modificação-escrita atômica. Não fazer chamadas de rede dentro do bloco."""
        with self._lock:
            record = self.get(patient_id)
            yield record
            with self._db:
                self._db.execute("UPDATE patients SET doc = ? WHERE id = ?",
                                 (record.model_dump_json(), patient_id))

    # ---- auditoria -------------------------------------------------------------------
    def _epoch(self) -> int:
        row = self._db.execute("SELECT value FROM meta WHERE key = 'audit_epoch'").fetchone()
        return int(row[0]) if row else 1

    def new_audit_epoch(self) -> None:
        with self._lock, self._db:
            self._db.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('audit_epoch', ?)",
                             (str(self._epoch() + 1),))

    def add_audit(self, patient_name: str, actor: str, action: str, detail: str,
                  severity: str = "info", rule_code: str | None = None,
                  technical: dict | None = None) -> None:
        now = datetime.now(timezone.utc)
        with self._lock, self._db:
            last = self._db.execute("SELECT hash FROM audit ORDER BY seq DESC LIMIT 1").fetchone()
            prev = last[0] if last else "genesis"
            doc = json.dumps({
                "momentoUtc": now.isoformat(timespec="milliseconds"),
                "timestamp": now.astimezone().strftime("%H:%M:%S"),
                "pacienteNome": patient_name, "ator": actor, "acao": action, "detalhe": detail,
                "severidade": severity, "ruleCode": rule_code,
                "tecnico": technical,        # nunca vai para a interface (RN06)
            }, ensure_ascii=False)
            self._db.execute("INSERT INTO audit (epoch, doc, prev_hash, hash) VALUES (?, ?, ?, ?)",
                             (self._epoch(), doc, prev, _digest(prev, doc)))

    def list_audit(self) -> list[dict]:
        """Eventos da época atual, do mais recente para o mais antigo."""
        with self._lock:
            rows = self._db.execute("SELECT seq, doc, hash FROM audit WHERE epoch = ? ORDER BY seq DESC",
                                    (self._epoch(),)).fetchall()
        out = []
        for seq, doc, digest in rows:
            event = json.loads(doc)
            event.pop("tecnico", None)
            out.append({"id": f"aud-{seq}", "hash": digest, **event})
        return out

    def verify_audit(self) -> dict:
        with self._lock:
            rows = self._db.execute("SELECT seq, doc, prev_hash, hash FROM audit ORDER BY seq").fetchall()
        prev = "genesis"
        for seq, doc, prev_hash, digest in rows:
            if prev_hash != prev or _digest(prev, doc) != digest:
                return {"integra": False, "eventos": len(rows), "primeiraFalha": seq}
            prev = digest
        return {"integra": True, "eventos": len(rows), "primeiraFalha": None}
