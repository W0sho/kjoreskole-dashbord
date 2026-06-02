from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
import sqlite3
from datetime import datetime, timedelta

# 1. Her defineres 'app'
app = FastAPI()

# 2. Middleware for at React skal kunne snakke med Python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_db():
    conn = sqlite3.connect("kjoreskole.db")
    conn.row_factory = sqlite3.Row
    return conn

# Oppretter tabellen hvis den ikke finnes
with get_db() as conn:
    conn.execute("CREATE TABLE IF NOT EXISTS timer(id INTEGER PRIMARY KEY, elev TEXT, bil_id INTEGER, start TEXT)")

@app.get("/timer")
def hent_timer():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM timer").fetchall()
        return [dict(row) for row in rows]
    
@app.post("/timer")
async def legg_til_time(request: Request):
    data = await request.json()
    with get_db() as conn:
        # Simpel "kolisjonshåndtering" ved å sjekke om det allerede finnes en time for den gitte bilen
        count = conn.execute("SELECT count(*) FROM timer WHERE start = ? AND bil_id = ?",
                             (data["start"], data["bil_id"])).fetchone()[0]
        if count > 0:
            return {"status": "error", "message": "Bilen er opptatt på det tidspunktet "}
        
        conn.execute("INSERT INTO timer (elev, bil_id, start) VALUES (?, ?, ?)",
                        (data["elev"], data["bil_id"], data["start"]))
    return {"status": "success"} 

@app.delete("/timer/{id}")
def slett_time(id: int):
    with get_db() as conn:
        conn.execute("DELETE FROM timer WHERE id = ?", (id,))
    return {"status": "success"}
