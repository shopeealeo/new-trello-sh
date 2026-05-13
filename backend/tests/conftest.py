import os
import time
import pytest
import requests
import subprocess

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://456108b4-89a9-493e-8f8a-34cbb9d11470.preview.emergentagent.com").rstrip("/")


def _create_session():
    ts = int(time.time() * 1000)
    user_id = f"test-user-{ts}"
    token = f"test_session_{ts}"
    email = f"test.user.{ts}@example.com"
    script = f"""
use('test_database');
db.users.insertOne({{
  user_id: '{user_id}',
  email: '{email}',
  name: 'Test User',
  picture: 'https://via.placeholder.com/150',
  created_at: new Date()
}});
db.user_sessions.insertOne({{
  user_id: '{user_id}',
  session_token: '{token}',
  expires_at: new Date(Date.now() + 7*24*60*60*1000),
  created_at: new Date()
}});
"""
    subprocess.run(["mongosh", "--quiet", "--eval", script], capture_output=True, timeout=20)
    return token, user_id, email


def _cleanup(user_id):
    script = f"""
use('test_database');
db.users.deleteMany({{user_id: '{user_id}'}});
db.user_sessions.deleteMany({{user_id: '{user_id}'}});
var boards = db.boards.find({{user_id: '{user_id}'}}).toArray();
var bids = boards.map(function(b){{return b.board_id;}});
db.cards.deleteMany({{board_id: {{$in: bids}}}});
db.lists.deleteMany({{board_id: {{$in: bids}}}});
db.boards.deleteMany({{user_id: '{user_id}'}});
"""
    subprocess.run(["mongosh", "--quiet", "--eval", script], capture_output=True, timeout=20)


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def auth_session():
    token, user_id, email = _create_session()
    yield {"token": token, "user_id": user_id, "email": email}
    _cleanup(user_id)


@pytest.fixture(scope="session")
def client(auth_session):
    s = requests.Session()
    s.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {auth_session['token']}"
    })
    return s


@pytest.fixture(scope="session")
def anon_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s
