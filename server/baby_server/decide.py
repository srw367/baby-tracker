"""What happens to one record (docs/design/sync-and-server.md sections 2, 4.1 and 5.3). Pure: no I/O.

An item is one line of `push`: {"table", "base", "seq", "offer" (may be missing), "record"}.
A version is one stored row: {"rev", "record", "phone_no", "seq", "base", "was", "beat", "dropped"}.
"""

SCHEMA_VERSION = 4  # the app's data version (src/domain/schema-version.ts)


def check_record(table: str, record: object) -> str | None:
    """None if the record may be stored, else the code "bad-record" or "too-big" (section 2).

    Size: the UTF-8 bytes of the compact JSON, at most 16,000. Texts, counted in characters: comment 1000,
    names 80. Times: 2020-01-01 to 2100-01-01 UTC in ms, both included.
    """
    raise NotImplementedError


def decide(item: dict, versions: list[dict], phone_no: str) -> dict:
    """The table of section 4.1 and the offer rule of 5.3. `versions`: all of this table and id, oldest first.

    Returns {"outcome": "stored" | "same" | "merged" | "kept" | "refused",
             "add": None or {"record", "was", "beat", "dropped"},
             "lost": None or the sent record,
             "code": None or "newer-stored"}.
    """
    raise NotImplementedError
