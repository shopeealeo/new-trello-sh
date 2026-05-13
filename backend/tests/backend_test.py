"""Phase 2 Trello backend tests."""
import os
import time
import base64
import pytest
import requests
from pymongo import MongoClient
from datetime import datetime, timezone, timedelta

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://456108b4-89a9-493e-8f8a-34cbb9d11470.preview.emergentagent.com").rstrip("/")
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "test_database")
API = f"{BASE_URL}/api"

TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


@pytest.fixture(scope="session")
def mongo():
    return MongoClient(MONGO_URL)[DB_NAME]


def _create_user_and_session(mongo, suffix):
    uid = f"test-user-{suffix.lower()}-{int(time.time()*1000)}"
    token = f"test_token_{suffix.lower()}_{int(time.time()*1000)}"
    mongo.users.insert_one({
        "user_id": uid,
        "email": f"test{suffix.lower()}.{int(time.time()*1000)}@example.com",
        "name": f"Test User {suffix}",
        "picture": "",
        "created_at": datetime.now(timezone.utc),
    })
    mongo.user_sessions.insert_one({
        "user_id": uid,
        "session_token": token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
        "created_at": datetime.now(timezone.utc),
    })
    ws_id = f"ws_{suffix}_{int(time.time()*1000)}"
    mongo.workspaces.insert_one({
        "workspace_id": ws_id, "owner_id": uid,
        "name": f"WS {suffix}", "created_at": datetime.now(timezone.utc),
    })
    mongo.workspace_members.insert_one({
        "workspace_id": ws_id, "user_id": uid,
        "role": "master", "joined_at": datetime.now(timezone.utc),
    })
    return {"user_id": uid, "token": token, "workspace_id": ws_id}


@pytest.fixture(scope="session")
def users(mongo):
    u1 = _create_user_and_session(mongo, "A")
    time.sleep(0.01)
    u2 = _create_user_and_session(mongo, "B")
    time.sleep(0.01)
    u3 = _create_user_and_session(mongo, "C")
    return {"master": u1, "spv": u2, "member": u3}


def H(t):
    return {"Authorization": f"Bearer {t}", "Content-Type": "application/json"}


class TestHealthAuth:
    def test_health(self):
        r = requests.get(f"{API}/health"); assert r.status_code == 200

    def test_session_invalid(self):
        r = requests.post(f"{API}/auth/session", json={"session_id": "invalid_xxx"})
        assert r.status_code == 401

    def test_me_no_token(self):
        assert requests.get(f"{API}/auth/me").status_code == 401

    def test_me_with_token(self, users):
        r = requests.get(f"{API}/auth/me", headers=H(users["master"]["token"]))
        assert r.status_code == 200
        assert r.json()["user_id"] == users["master"]["user_id"]


class TestWorkspaces:
    def test_list_workspaces(self, users):
        r = requests.get(f"{API}/workspaces", headers=H(users["master"]["token"]))
        assert r.status_code == 200
        wss = r.json()
        seed = next(w for w in wss if w["workspace_id"] == users["master"]["workspace_id"])
        assert seed["my_role"] == "master"

    def test_create_workspace(self, users):
        r = requests.post(f"{API}/workspaces", headers=H(users["master"]["token"]),
                          json={"name": "Workspace 2"})
        assert r.status_code == 200 and r.json()["my_role"] == "master"

    def test_workspace_members(self, users):
        r = requests.get(f"{API}/workspaces/{users['master']['workspace_id']}/members",
                         headers=H(users["master"]["token"]))
        assert r.status_code == 200 and len(r.json()["members"]) >= 1


@pytest.fixture(scope="session")
def board(users):
    r = requests.post(f"{API}/boards", headers=H(users["master"]["token"]),
                      json={"title": "TEST_Board", "description": "d", "cover": "blue",
                            "workspace_id": users["master"]["workspace_id"]})
    assert r.status_code == 200, r.text
    return r.json()


class TestBoards:
    def test_create_board(self, board):
        assert board["title"] == "TEST_Board"

    def test_get_board_full(self, users, board):
        r = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"]))
        assert r.status_code == 200
        d = r.json()
        assert len(d["lists"]) == 3
        assert [l["position"] for l in d["lists"]] == [1024.0, 2048.0, 3072.0]
        assert len(d["labels"]) == 4
        assert d["my_role"] == "master"

    def test_list_boards(self, users, board):
        r = requests.get(f"{API}/boards", headers=H(users["master"]["token"]))
        assert r.status_code == 200
        assert any(b["board_id"] == board["board_id"] for b in r.json())

    def test_unauthorized_board_view(self, users, board):
        r = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["member"]["token"]))
        assert r.status_code == 404


class TestBoardInvites:
    def test_invite_spv(self, users, board, mongo):
        ub = mongo.users.find_one({"user_id": users["spv"]["user_id"]})
        r = requests.post(f"{API}/boards/{board['board_id']}/invite",
                          headers=H(users["master"]["token"]),
                          json={"email": ub["email"], "role": "spv"})
        assert r.status_code == 200 and r.json()["status"] in ("added", "already_member")

    def test_invite_member(self, users, board, mongo):
        uc = mongo.users.find_one({"user_id": users["member"]["user_id"]})
        r = requests.post(f"{API}/boards/{board['board_id']}/invite",
                          headers=H(users["master"]["token"]),
                          json={"email": uc["email"], "role": "member"})
        assert r.status_code == 200 and r.json()["status"] in ("added", "already_member")

    def test_invitee_can_view(self, users, board):
        r = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["spv"]["token"]))
        assert r.status_code == 200 and r.json()["my_role"] == "spv"

    def test_pending_invite_for_new_email(self, users, board):
        r = requests.post(f"{API}/boards/{board['board_id']}/invite",
                          headers=H(users["master"]["token"]),
                          json={"email": f"pending_{int(time.time())}@example.com", "role": "member"})
        assert r.status_code == 200 and r.json()["status"] == "pending"


class TestLists:
    def test_create_list(self, users, board):
        r = requests.post(f"{API}/boards/{board['board_id']}/lists",
                          headers=H(users["master"]["token"]), json={"title": "TEST_List4"})
        assert r.status_code == 200 and r.json()["position"] == 4096.0

    def test_update_list_color(self, users, board):
        b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
        lid = b["lists"][0]["list_id"]
        r = requests.patch(f"{API}/lists/{lid}", headers=H(users["master"]["token"]),
                           json={"color": "#FF0000"})
        assert r.status_code == 200 and r.json()["color"] == "#FF0000"

    def test_reorder_list(self, users, board):
        b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
        lid = b["lists"][0]["list_id"]
        r = requests.post(f"{API}/lists/reorder", headers=H(users["master"]["token"]),
                          json={"list_id": lid, "new_position": 2500.0})
        assert r.status_code == 200


@pytest.fixture(scope="session")
def first_list_id(users, board):
    b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
    return b["lists"][0]["list_id"]


@pytest.fixture(scope="session")
def member_card(users, first_list_id):
    r = requests.post(f"{API}/cards", headers=H(users["member"]["token"]),
                      json={"title": "TEST_MemberCard", "list_id": first_list_id})
    assert r.status_code == 200, r.text
    return r.json()


class TestCardsPermissions:
    def test_member_create_card(self, member_card):
        assert member_card["title"] == "TEST_MemberCard"

    def test_member_delete_own(self, users, first_list_id):
        r = requests.post(f"{API}/cards", headers=H(users["member"]["token"]),
                          json={"title": "TEST_Disposable", "list_id": first_list_id})
        d = requests.delete(f"{API}/cards/{r.json()['card_id']}", headers=H(users["member"]["token"]))
        assert d.status_code == 200

    def test_member_cannot_delete_others(self, users, first_list_id):
        r = requests.post(f"{API}/cards", headers=H(users["spv"]["token"]),
                          json={"title": "TEST_SpvCard", "list_id": first_list_id})
        d = requests.delete(f"{API}/cards/{r.json()['card_id']}", headers=H(users["member"]["token"]))
        assert d.status_code == 403

    def test_spv_can_delete_others(self, users, first_list_id):
        r = requests.post(f"{API}/cards", headers=H(users["member"]["token"]),
                          json={"title": "TEST_DelBySpv", "list_id": first_list_id})
        d = requests.delete(f"{API}/cards/{r.json()['card_id']}", headers=H(users["spv"]["token"]))
        assert d.status_code == 200

    def test_spv_on_behalf(self, users, first_list_id):
        r = requests.post(f"{API}/cards", headers=H(users["spv"]["token"]),
                          json={"title": "TEST_OnBehalf", "list_id": first_list_id,
                                "on_behalf_of": users["member"]["user_id"]})
        assert r.status_code == 200
        assert r.json()["created_by"] == users["member"]["user_id"]

    def test_member_on_behalf_forbidden(self, users, first_list_id):
        r = requests.post(f"{API}/cards", headers=H(users["member"]["token"]),
                          json={"title": "TEST_Bad", "list_id": first_list_id,
                                "on_behalf_of": users["spv"]["user_id"]})
        assert r.status_code == 403

    def test_update_card(self, users, member_card):
        r = requests.patch(f"{API}/cards/{member_card['card_id']}",
                           headers=H(users["member"]["token"]),
                           json={"description": "<p>Hello</p>"})
        assert r.status_code == 200

    def test_move_card(self, users, board, member_card):
        b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
        target = b["lists"][1]["list_id"]
        r = requests.post(f"{API}/cards/move", headers=H(users["member"]["token"]),
                          json={"card_id": member_card["card_id"], "target_list_id": target,
                                "new_position": 0})
        assert r.status_code == 200


class TestLabels:
    def test_create_custom_label(self, users, board):
        r = requests.post(f"{API}/boards/{board['board_id']}/labels",
                          headers=H(users["member"]["token"]),
                          json={"name": "TEST_Custom", "color": "#123456"})
        assert r.status_code == 200

    def test_toggle_label(self, users, board, member_card):
        labels = requests.get(f"{API}/boards/{board['board_id']}/labels",
                              headers=H(users["master"]["token"])).json()
        r = requests.post(f"{API}/cards/{member_card['card_id']}/labels",
                          headers=H(users["member"]["token"]),
                          json={"label_id": labels[0]["label_id"]})
        assert r.status_code == 200 and r.json()["attached"] is True


class TestComments:
    def test_create_comment(self, users, member_card):
        r = requests.post(f"{API}/cards/{member_card['card_id']}/comments",
                          headers=H(users["member"]["token"]), json={"body": "<p>Hi</p>"})
        assert r.status_code == 200

    def test_list_comments(self, users, member_card):
        r = requests.get(f"{API}/cards/{member_card['card_id']}/comments",
                         headers=H(users["member"]["token"]))
        assert r.status_code == 200 and len(r.json()) >= 1

    def test_member_cant_delete_others_comment(self, users, member_card):
        r = requests.post(f"{API}/cards/{member_card['card_id']}/comments",
                          headers=H(users["spv"]["token"]), json={"body": "spv"})
        d = requests.delete(f"{API}/comments/{r.json()['comment_id']}",
                            headers=H(users["member"]["token"]))
        assert d.status_code == 403


class TestAttachments:
    def test_upload(self, users, member_card):
        files = {"file": ("test.png", TINY_PNG, "image/png")}
        r = requests.post(f"{API}/cards/{member_card['card_id']}/attachments",
                          headers={"Authorization": f"Bearer {users['member']['token']}"},
                          files=files, timeout=60)
        assert r.status_code == 200, r.text
        assert r.json()["url"].startswith("http")

    def test_auto_cover(self, users, member_card):
        r = requests.get(f"{API}/boards/{member_card['board_id']}",
                         headers=H(users["member"]["token"]))
        assert r.status_code == 200
        c = next(c for c in r.json()["cards"] if c["card_id"] == member_card["card_id"])
        assert c.get("cover_url") is not None


class TestAutomations:
    _ctx = {}

    def test_create_automation(self, users, board):
        b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
        list_id = b["lists"][2]["list_id"]
        label_id = b["labels"][0]["label_id"]
        r = requests.post(f"{API}/boards/{board['board_id']}/automations",
                          headers=H(users["master"]["token"]),
                          json={"name": "AutoLabel", "trigger_type": "card.created_in_list",
                                "trigger_config": {"list_id": list_id},
                                "action_type": "add_label",
                                "action_config": {"label_id": label_id}})
        assert r.status_code == 200
        TestAutomations._ctx["list_id"] = list_id
        TestAutomations._ctx["label_id"] = label_id

    def test_automation_fires(self, users, board):
        r = requests.post(f"{API}/cards", headers=H(users["master"]["token"]),
                          json={"title": "TEST_Auto", "list_id": TestAutomations._ctx["list_id"]})
        card_id = r.json()["card_id"]
        time.sleep(0.5)
        b = requests.get(f"{API}/boards/{board['board_id']}", headers=H(users["master"]["token"])).json()
        c = next(c for c in b["cards"] if c["card_id"] == card_id)
        assert TestAutomations._ctx["label_id"] in c["label_ids"]


class TestActivityAI:
    def test_activity(self, users, board):
        r = requests.get(f"{API}/boards/{board['board_id']}/activity",
                         headers=H(users["master"]["token"]))
        assert r.status_code == 200 and len(r.json()) > 0

    def test_ai_summary(self, users, board):
        r = requests.post(f"{API}/boards/{board['board_id']}/ai-summary",
                          headers=H(users["master"]["token"]), timeout=90)
        assert r.status_code == 200, r.text
        assert len(r.json().get("summary", "")) > 10
