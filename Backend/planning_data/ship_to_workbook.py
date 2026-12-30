"""Read the Customer Spec sheet of the product master workbook."""
from io import BytesIO
from zipfile import BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import ValidationError

from planning_data.sql import WriteRejected
from planning_data.workflow import Mapping


def read_rules(content, product_key):
    try:
        workbook = load_workbook(BytesIO(content), read_only=True, data_only=True)
    except (BadZipFile, InvalidFileException, KeyError, ValueError, OSError) as exc:
        raise WriteRejected("Select a valid Excel product master workbook") from exc
    candidates = {}
    ambiguous = set()
    try:
        if "Customer Spec" not in workbook:
            raise WriteRejected("The workbook must contain a Customer Spec sheet")
        rows = workbook["Customer Spec"].iter_rows(max_col=7, values_only=True)
        header = next(rows, ())
        if len(header) < 7 or tuple(header[i] for i in (0, 2, 5, 6)) != ("Material", "Spec.", "Ship to pt", "Ship to pt"):
            raise WriteRejected("Customer Spec must have Material in A, Spec. in C and Ship to pt in F and G")
        for material, pair, spec, _, _, ship_to, customer in rows:
            ship = str(ship_to or "").strip()
            suffix = "-" + ship
            key_text = str(pair or "").strip()
            base = (str(material).strip() if material is not None else
                    key_text.removesuffix(suffix) if ship and key_text.endswith(suffix) else "")
            if not base or not ship:
                continue
            base = base.upper()
            key = (base, ship)
            code = base + "-" + str(spec or "").strip().upper()
            product = product_key(code)
            if product is None or (key in candidates and product_key(candidates[key]["code"]) != product):
                ambiguous.add(key)
                continue
            try:
                row = Mapping(material=base, ship_to=ship, customer=str(customer or "").strip(), code=code)
            except ValidationError:
                ambiguous.add(key)
                continue
            candidates.setdefault(key, row.model_dump())
    finally:
        workbook.close()
    return [rule for key, rule in candidates.items() if key not in ambiguous], len(ambiguous)
