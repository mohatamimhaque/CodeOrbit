import unittest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from app.main import app
from app.schemas.models import ProfileUpdateRequest


class ApiSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_health_check(self) -> None:
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")

    def test_protected_routes_require_auth(self) -> None:
        for path in [
            "/api/v1/users/me/onboarding",
            "/api/v1/users/me/profile",
            "/api/v1/dashboard/today",
            "/api/v1/roadmaps",
            "/api/v1/problems",
            "/api/v1/revisions",
            "/api/v1/analytics/overview",
            "/api/v1/admin/roadmaps",
        ]:
            resp = self.client.get(path)
            self.assertEqual(resp.status_code, 401, f"Expected 401 on {path}, got {resp.status_code}")

    def test_username_validation_rules(self) -> None:
        valid = ProfileUpdateRequest(username="Mohatamim_01")
        self.assertEqual(valid.username, "Mohatamim_01")

        for bad in ["ab", "user-name", "user.name", "user name", "user@name", "a" * 31, "mohatamim\n"]:
            with self.assertRaises(ValidationError, msg=f"Expected failure for {bad!r}"):
                ProfileUpdateRequest(username=bad)


if __name__ == "__main__":
    unittest.main()
