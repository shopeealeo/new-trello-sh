"""Backend API tests for Trello-like Kanban app."""
import pytest


# ============ Health ============
class TestHealth:
    def test_health_ok(self, anon_client, base_url):
        r = anon_client.get(f"{base_url}/api/health")
        assert r.status_code == 200
        data = r.json()
        assert data["ok"] is True
        assert "time" in data


# ============ Auth ============
class TestAuth:
    def test_session_invalid_id_returns_401(self, anon_client, base_url):
        r = anon_client.post(f"{base_url}/api/auth/session", json={"session_id": "invalid-bogus-id"})
        assert r.status_code == 401

    def test_session_missing_id_returns_400(self, anon_client, base_url):
        r = anon_client.post(f"{base_url}/api/auth/session", json={})
        assert r.status_code == 400

    def test_me_no_auth_returns_401(self, anon_client, base_url):
        r = anon_client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 401

    def test_me_with_bearer_returns_user(self, client, base_url, auth_session):
        r = client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 200
        data = r.json()
        assert data["email"] == auth_session["email"]
        assert data["user_id"] == auth_session["user_id"]
        assert data["name"] == "Test User"

    def test_me_invalid_token_returns_401(self, anon_client, base_url):
        r = anon_client.get(f"{base_url}/api/auth/me", headers={"Authorization": "Bearer not-a-real-token-12345"})
        assert r.status_code == 401


# ============ Boards CRUD ============
class TestBoards:
    def test_unauth_boards_returns_401(self, anon_client, base_url):
        r = anon_client.get(f"{base_url}/api/boards")
        assert r.status_code == 401

    def test_create_board_seeds_three_lists(self, client, base_url):
        r = client.post(f"{base_url}/api/boards", json={"title": "TEST_Board1", "description": "desc", "cover": "pink"})
        assert r.status_code == 200
        board = r.json()
        assert board["title"] == "TEST_Board1"
        assert board["cover"] == "pink"
        assert "board_id" in board
        pytest.board_id = board["board_id"]

        # Verify 3 default lists
        r2 = client.get(f"{base_url}/api/boards/{board['board_id']}")
        assert r2.status_code == 200
        data = r2.json()
        titles = [l["title"] for l in data["lists"]]
        assert "TO DO" in titles
        assert "DIKERJAKAN" in titles
        assert "SELESAI" in titles
        assert len(data["lists"]) == 3
        assert data["cards"] == []

    def test_list_boards(self, client, base_url):
        r = client.get(f"{base_url}/api/boards")
        assert r.status_code == 200
        boards = r.json()
        assert isinstance(boards, list)
        assert any(b["board_id"] == pytest.board_id for b in boards)

    def test_update_board(self, client, base_url):
        r = client.patch(f"{base_url}/api/boards/{pytest.board_id}", json={"title": "TEST_Updated", "cover": "yellow"})
        assert r.status_code == 200
        board = r.json()
        assert board["title"] == "TEST_Updated"
        assert board["cover"] == "yellow"

        # verify persistence
        r2 = client.get(f"{base_url}/api/boards/{pytest.board_id}")
        assert r2.json()["board"]["title"] == "TEST_Updated"

    def test_get_board_not_found(self, client, base_url):
        r = client.get(f"{base_url}/api/boards/nonexistent_board_id")
        assert r.status_code == 404


# ============ Lists ============
class TestLists:
    def test_create_list(self, client, base_url):
        r = client.post(f"{base_url}/api/boards/{pytest.board_id}/lists", json={"title": "TEST_NewList"})
        assert r.status_code == 200
        lst = r.json()
        assert lst["title"] == "TEST_NewList"
        assert lst["position"] == 3  # after 3 default lists
        pytest.list_id = lst["list_id"]

    def test_update_list(self, client, base_url):
        r = client.patch(f"{base_url}/api/lists/{pytest.list_id}", json={"title": "TEST_RenamedList"})
        assert r.status_code == 200
        assert r.json()["title"] == "TEST_RenamedList"

    def test_delete_list(self, client, base_url):
        # Create a temp list and delete
        r = client.post(f"{base_url}/api/boards/{pytest.board_id}/lists", json={"title": "TEST_Temp"})
        lid = r.json()["list_id"]
        d = client.delete(f"{base_url}/api/lists/{lid}")
        assert d.status_code == 200

        # Verify removed
        r2 = client.get(f"{base_url}/api/boards/{pytest.board_id}")
        assert lid not in [l["list_id"] for l in r2.json()["lists"]]


# ============ Cards ============
class TestCards:
    def test_create_card(self, client, base_url):
        # Use the first default list
        b = client.get(f"{base_url}/api/boards/{pytest.board_id}").json()
        todo_list = next(l for l in b["lists"] if l["title"] == "TO DO")
        pytest.todo_list_id = todo_list["list_id"]
        done_list = next(l for l in b["lists"] if l["title"] == "SELESAI")
        pytest.done_list_id = done_list["list_id"]

        r = client.post(f"{base_url}/api/cards", json={"title": "TEST_Card1", "list_id": pytest.todo_list_id})
        assert r.status_code == 200
        card = r.json()
        assert card["title"] == "TEST_Card1"
        assert card["list_id"] == pytest.todo_list_id
        assert card["position"] == 0
        pytest.card_id = card["card_id"]

    def test_update_card(self, client, base_url):
        r = client.patch(f"{base_url}/api/cards/{pytest.card_id}", json={
            "title": "TEST_CardUpdated",
            "description": "deskripsi tugas",
            "labels": ["urgent", "design"],
            "due_date": "2026-02-01"
        })
        assert r.status_code == 200
        card = r.json()
        assert card["title"] == "TEST_CardUpdated"
        assert card["description"] == "deskripsi tugas"
        assert card["labels"] == ["urgent", "design"]
        assert card["due_date"] == "2026-02-01"

    def test_move_card(self, client, base_url):
        r = client.post(f"{base_url}/api/cards/move", json={
            "card_id": pytest.card_id,
            "target_list_id": pytest.done_list_id,
            "new_position": 0
        })
        assert r.status_code == 200

        # Verify
        b = client.get(f"{base_url}/api/boards/{pytest.board_id}").json()
        moved = next(c for c in b["cards"] if c["card_id"] == pytest.card_id)
        assert moved["list_id"] == pytest.done_list_id
        assert moved["position"] == 0

    def test_move_card_invalid_target(self, client, base_url):
        r = client.post(f"{base_url}/api/cards/move", json={
            "card_id": pytest.card_id,
            "target_list_id": "nonexistent_list",
            "new_position": 0
        })
        assert r.status_code == 400

    def test_delete_card(self, client, base_url):
        r = client.post(f"{base_url}/api/cards", json={"title": "TEST_Delete", "list_id": pytest.todo_list_id})
        cid = r.json()["card_id"]
        d = client.delete(f"{base_url}/api/cards/{cid}")
        assert d.status_code == 200

        b = client.get(f"{base_url}/api/boards/{pytest.board_id}").json()
        assert cid not in [c["card_id"] for c in b["cards"]]


# ============ AI Summary ============
class TestAISummary:
    def test_ai_summary_with_content(self, client, base_url):
        r = client.post(f"{base_url}/api/boards/{pytest.board_id}/ai-summary", timeout=60)
        assert r.status_code == 200, f"AI summary failed: {r.status_code} {r.text}"
        data = r.json()
        assert "summary" in data
        assert isinstance(data["summary"], str)
        assert len(data["summary"]) > 10

    def test_ai_summary_empty_board(self, client, base_url):
        # Create empty board
        b = client.post(f"{base_url}/api/boards", json={"title": "TEST_Empty"}).json()
        r = client.post(f"{base_url}/api/boards/{b['board_id']}/ai-summary", timeout=30)
        assert r.status_code == 200
        assert "Belum ada kartu" in r.json()["summary"]
        client.delete(f"{base_url}/api/boards/{b['board_id']}")


# ============ Cascade Delete ============
class TestCascade:
    def test_delete_board_cascades(self, client, base_url):
        # Create board + list + card
        b = client.post(f"{base_url}/api/boards", json={"title": "TEST_Cascade"}).json()
        bid = b["board_id"]
        info = client.get(f"{base_url}/api/boards/{bid}").json()
        lid = info["lists"][0]["list_id"]
        c = client.post(f"{base_url}/api/cards", json={"title": "TEST_C", "list_id": lid}).json()

        d = client.delete(f"{base_url}/api/boards/{bid}")
        assert d.status_code == 200

        # Verify gone
        g = client.get(f"{base_url}/api/boards/{bid}")
        assert g.status_code == 404
