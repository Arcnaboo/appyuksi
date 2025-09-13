from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timedelta
import jwt
from passlib.context import CryptContext
import socketio
from geopy.distance import geodesic
import asyncio

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create index for geospatial queries
async def create_indexes():
    await db.jobs.create_index([("pickup_location", "2dsphere")])
    await db.users.create_index("username", unique=True)

# Security
SECRET_KEY = "yuksi-temp-secret-key-2025"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30 * 24 * 60  # 30 days

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()

# Socket.IO setup
sio = socketio.AsyncServer(cors_allowed_origins="*", async_mode='asgi')

# Create the main app
app = FastAPI(title="Yuksi Temp Courier API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Models
class UserCreate(BaseModel):
    username: str
    password: str
    name: str
    phone: str

class UserLogin(BaseModel):
    username: str
    password: str

class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    username: str
    name: str
    phone: str
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)

class JobCreate(BaseModel):
    name: str
    description: str
    pickup_address: str
    pickup_lat: float
    pickup_lng: float
    delivery_address: str
    delivery_lat: float
    delivery_lng: float
    customer_phone: str

class Job(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    pickup_address: str
    pickup_location: dict  # {"type": "Point", "coordinates": [lng, lat]}
    delivery_address: str
    delivery_location: dict  # {"type": "Point", "coordinates": [lng, lat]}
    customer_phone: str
    status: str = "available"  # available, accepted, en_route, delivered, completed
    courier_id: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    accepted_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

class JobStatusUpdate(BaseModel):
    status: str

class LocationUpdate(BaseModel):
    latitude: float
    longitude: float

# Auth utilities
def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def create_access_token(data: dict, expires_delta: timedelta = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception
    
    user = await db.users.find_one({"username": username})
    if user is None:
        raise credentials_exception
    return user

# Calculate distance between two points
def calculate_distance(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return geodesic((lat1, lng1), (lat2, lng2)).kilometers

# API Routes
@api_router.post("/register")
async def register_user(user: UserCreate):
    """Register new courier (admin use only)"""
    # Check if user exists
    existing_user = await db.users.find_one({"username": user.username})
    if existing_user:
        raise HTTPException(status_code=400, detail="Username already registered")
    
    # Create user
    hashed_password = hash_password(user.password)
    user_dict = {
        "id": str(uuid.uuid4()),
        "username": user.username,
        "password": hashed_password,
        "name": user.name,
        "phone": user.phone,
        "is_active": True,
        "created_at": datetime.utcnow()
    }
    
    await db.users.insert_one(user_dict)
    return {"message": "User registered successfully", "username": user.username}

@api_router.post("/login")
async def login(user_credentials: UserLogin):
    """Courier login"""
    user = await db.users.find_one({"username": user_credentials.username})
    if not user or not verify_password(user_credentials.password, user["password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if not user["is_active"]:
        raise HTTPException(status_code=400, detail="User account is inactive")
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user["username"]}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer", "user": {"id": user["id"], "name": user["name"], "phone": user["phone"]}}

@api_router.get("/profile")
async def get_profile(current_user = Depends(get_current_user)):
    """Get current user profile"""
    return {
        "id": current_user["id"],
        "username": current_user["username"],
        "name": current_user["name"],
        "phone": current_user["phone"]
    }

@api_router.post("/jobs")
async def create_job(job: JobCreate):
    """Create new job (admin use)"""
    job_dict = {
        "id": str(uuid.uuid4()),
        "name": job.name,
        "description": job.description,
        "pickup_address": job.pickup_address,
        "pickup_location": {"type": "Point", "coordinates": [job.pickup_lng, job.pickup_lat]},
        "delivery_address": job.delivery_address,
        "delivery_location": {"type": "Point", "coordinates": [job.delivery_lng, job.delivery_lat]},
        "customer_phone": job.customer_phone,
        "status": "available",
        "courier_id": None,
        "created_at": datetime.utcnow(),
        "accepted_at": None,
        "completed_at": None
    }
    
    await db.jobs.insert_one(job_dict)
    
    # Notify nearby couriers via Socket.IO
    job_data = {
        "id": job_dict["id"],
        "name": job_dict["name"],
        "description": job_dict["description"],
        "pickup_address": job_dict["pickup_address"],
        "delivery_address": job_dict["delivery_address"],
        "customer_phone": job_dict["customer_phone"]
    }
    
    await sio.emit('new_job', job_data)
    
    return {"message": "Job created successfully", "job_id": job_dict["id"]}

@api_router.get("/jobs/nearby")
async def get_nearby_jobs(current_user = Depends(get_current_user)):
    """Get jobs within 5km radius based on courier location stored in user session"""
    # For now, we'll return all available jobs. In production, you'd get courier's location
    jobs = await db.jobs.find({"status": "available"}).to_list(100)
    
    job_list = []
    for job in jobs:
        job_list.append({
            "id": job["id"],
            "name": job["name"],
            "description": job["description"],
            "pickup_address": job["pickup_address"],
            "pickup_lat": job["pickup_location"]["coordinates"][1],  # lat
            "pickup_lng": job["pickup_location"]["coordinates"][0],  # lng
            "delivery_address": job["delivery_address"],
            "delivery_lat": job["delivery_location"]["coordinates"][1],  # lat
            "delivery_lng": job["delivery_location"]["coordinates"][0],  # lng
            "customer_phone": job["customer_phone"],
            "status": job["status"],
            "created_at": job["created_at"].isoformat()
        })
    
    return job_list

@api_router.post("/jobs/{job_id}/accept")
async def accept_job(job_id: str, current_user = Depends(get_current_user)):
    """Accept a job"""
    job = await db.jobs.find_one({"id": job_id, "status": "available"})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or already taken")
    
    # Update job status
    await db.jobs.update_one(
        {"id": job_id},
        {
            "$set": {
                "status": "accepted",
                "courier_id": current_user["id"],
                "accepted_at": datetime.utcnow()
            }
        }
    )
    
    # Notify via Socket.IO
    await sio.emit('job_accepted', {"job_id": job_id, "courier_name": current_user["name"]})
    
    return {"message": "Job accepted successfully"}

@api_router.put("/jobs/{job_id}/status")
async def update_job_status(job_id: str, status_update: JobStatusUpdate, current_user = Depends(get_current_user)):
    """Update job status"""
    job = await db.jobs.find_one({"id": job_id, "courier_id": current_user["id"]})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or not assigned to you")
    
    valid_statuses = ["accepted", "en_route", "delivered", "completed"]
    if status_update.status not in valid_statuses:
        raise HTTPException(status_code=400, detail="Invalid status")
    
    update_data = {"status": status_update.status}
    if status_update.status == "completed":
        update_data["completed_at"] = datetime.utcnow()
    
    await db.jobs.update_one({"id": job_id}, {"$set": update_data})
    
    # Notify via Socket.IO
    await sio.emit('job_status_updated', {
        "job_id": job_id, 
        "status": status_update.status,
        "courier_name": current_user["name"]
    })
    
    return {"message": "Job status updated successfully"}

@api_router.get("/jobs/my-jobs")
async def get_my_jobs(current_user = Depends(get_current_user)):
    """Get courier's accepted jobs"""
    jobs = await db.jobs.find({"courier_id": current_user["id"]}).to_list(100)
    
    job_list = []
    for job in jobs:
        job_list.append({
            "id": job["id"],
            "name": job["name"],
            "description": job["description"],
            "pickup_address": job["pickup_address"],
            "pickup_lat": job["pickup_location"]["coordinates"][1],  # lat
            "pickup_lng": job["pickup_location"]["coordinates"][0],  # lng
            "delivery_address": job["delivery_address"],
            "delivery_lat": job["delivery_location"]["coordinates"][1],  # lat
            "delivery_lng": job["delivery_location"]["coordinates"][0],  # lng
            "customer_phone": job["customer_phone"],
            "status": job["status"],
            "created_at": job["created_at"].isoformat(),
            "accepted_at": job.get("accepted_at", "").isoformat() if job.get("accepted_at") else None,
            "completed_at": job.get("completed_at", "").isoformat() if job.get("completed_at") else None
        })
    
    return job_list

# Socket.IO events
@sio.event
async def connect(sid, environ):
    print(f"Client connected: {sid}")

@sio.event
async def disconnect(sid):
    print(f"Client disconnected: {sid}")

@sio.event
async def courier_location(sid, data):
    """Handle courier location updates"""
    print(f"Courier location update from {sid}: {data}")

# Include the router in the main app
app.include_router(api_router)

# Mount Socket.IO
socket_app = socketio.ASGIApp(sio, app)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def startup_event():
    await create_indexes()
    logger.info("Database indexes created")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(socket_app, host="0.0.0.0", port=8001)