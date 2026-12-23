from sqlalchemy import select

from .audit import GENESIS
from .db import Base, SessionLocal, engine
from .models import AuditHead, Category, CategoryRoute, Department

DEFAULT_ROUTES = {
    ("roads", "Roads & Infrastructure Dept."): (Category.pothole, Category.damaged_road),
    ("sanitation", "Solid Waste & Sanitation Dept."): (Category.garbage,),
    ("electrical", "Street Lighting & Electrical Dept."): (Category.streetlight,),
    ("drainage", "Stormwater & Drainage Dept."): (Category.drainage,),
    ("general", "Municipal General Works"): (Category.other,),
}


def init_db() -> None:
    """Create missing tables and starting data. Safe to run repeatedly."""
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if not db.get(AuditHead, 1):
            db.add(AuditHead(id=1, entries=0, last_hash=GENESIS))
        if not db.scalar(select(Department.id).limit(1)):
            for (department_id, name), categories in DEFAULT_ROUTES.items():
                db.add(Department(id=department_id, name=name))
                db.flush()
                db.add_all(CategoryRoute(category=c, department_id=department_id) for c in categories)
        db.commit()
