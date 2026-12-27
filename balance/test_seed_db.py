from io import StringIO
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.test import SimpleTestCase


class SeedCommandTests(SimpleTestCase):
    def test_reset_requires_all_three_conditions(self):
        for debug, enabled, confirmed in [
            (False, True, True),
            (True, False, True),
            (True, True, False),
        ]:
            with self.subTest(debug=debug, enabled=enabled, confirmed=confirmed):
                with self.settings(DEBUG=debug, ALLOW_DEMO_SEED=enabled):
                    with self.assertRaises(CommandError):
                        call_command("seed_db", confirm_reset=confirmed, stdout=StringIO())

    def test_explicit_development_reset_reaches_seed_routine(self):
        with self.settings(DEBUG=True, ALLOW_DEMO_SEED=True):
            with patch("balance.management.commands.seed_db.Command.seed") as seed:
                call_command("seed_db", "--confirm-reset", stdout=StringIO())
                seed.assert_called_once_with()
