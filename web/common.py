"""Database access and data files shared by refresh.py, forecast.py and server.py."""
import json
import os
from datetime import date
from pathlib import Path

from dotenv import load_dotenv

WEB = Path(__file__).resolve().parent
ROOT = WEB.parent
load_dotenv(ROOT / ".env")


def today():
    return date.today().isoformat()


def get_engine():
    from sqlalchemy import create_engine
    return create_engine(os.environ["SUPABASE_DB_URL"].replace("postgresql://", "postgresql+psycopg2://", 1))


def write_js(name, variable, data):
    """Save data as a script, so the pages also work when opened without a server."""
    target = WEB / "data" / f"{name}.js"
    target.write_text(f"// Made by a script in web/. Do not edit by hand.\nwindow.{variable} = "
                      + json.dumps(data, separators=(",", ":")) + ";\n")
    print(f"Saved {target.name} ({target.stat().st_size // 1024} KB), prices through {data['through']}")


def read_js(name):
    script = (WEB / "data" / f"{name}.js").read_text()
    return json.loads(script.split(" = ", 1)[1].rstrip().rstrip(";"))
