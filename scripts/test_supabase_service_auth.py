import unittest

from supabase_service_auth import supabase_service_headers


class ServiceAuthTests(unittest.TestCase):
    def test_modern_and_legacy(self):
        self.assertEqual(supabase_service_headers("sb_secret_dummy_test"), {"apikey": "sb_secret_dummy_test"})
        self.assertEqual(supabase_service_headers("legacy-test"), {
            "apikey": "legacy-test", "Authorization": "Bearer legacy-test",
        })
