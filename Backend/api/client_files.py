"""The client's own workbooks in DemandModel/ as planning data.

GET shows what the files hold and which rows are left out, and why; POST
writes them to the planning data in use (memory or database). The files stay
on the host, never in git - see planning_data.client_files for the rules.
"""

import logging

from fastapi import APIRouter, HTTPException

from planning_data import client_files
from planning_data.sql import StoreUnavailable, WriteRejected

log = logging.getLogger("ibp.api.client_files")

router = APIRouter(tags=["planning data"])


def _unreadable(exc: Exception) -> HTTPException:
    log.exception("[Planning data] client files")
    return HTTPException(status_code=422, detail="The client files could not be read: %s" % exc)


@router.get("/api/v1/client-files")
def handle_client_files() -> dict:
    """What is in the folder; `available` is false when a needed file is missing."""
    needed = [client_files.MASTER_FILE, client_files.SAP_FILE]
    if not client_files.available():
        return {"available": False, "needed": needed}
    try:
        return {"available": True, "needed": needed, **client_files.load().summary()}
    except Exception as exc:
        raise _unreadable(exc) from exc


@router.post("/api/v1/client-files/import")
def handle_import_client_files(dry_run: bool = False) -> dict:
    """Read the files again and bring the planning data in line with them:
    new products are added, the stock snapshot is replaced, lots, orders and
    the sale forecast are updated. dry_run=true only counts the changes."""
    if not client_files.available():
        raise HTTPException(status_code=422, detail="Put %s and %s in DemandModel/ first"
                            % (client_files.MASTER_FILE, client_files.SAP_FILE))
    try:
        return client_files.import_files(dry_run=dry_run)
    except StoreUnavailable as exc:
        log.exception("[Database] Planning data: client files NOT imported")
        raise HTTPException(status_code=503, detail="Database unavailable: client files NOT imported") from exc
    except WriteRejected as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise _unreadable(exc) from exc
