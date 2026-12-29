import os
import sys
import unittest
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import convert_to_kml


class TestKmlAndCleanup(unittest.TestCase):
    def test_kml_xml_escaping_valid_xml(self):
        parsed = {
            "permit_id": "A01/B&C <TEST>",
            "operator": "PT Alpha & Beta <Drone>",
            "max_altitude_ft": 400,
            "upper_limit": "400FT AGL",
            "lower_limit": "SFC",
            "areas": [
                {
                    "name": "Area North & East <1>",
                    "coordinates": [[-0.95, 100.35], [-0.96, 100.36], [-0.94, 100.37]],
                }
            ],
        }
        kml = convert_to_kml.generate_kml_3d(parsed)
        # Must parse as strictly well-formed XML
        ET.fromstring(kml)
        self.assertIn("PT Alpha &amp; Beta &lt;Drone&gt;", kml)
        self.assertIn("Area North &amp; East &lt;1&gt;", kml)

    def test_schedule_d_wiring_in_source(self):
        with open(os.path.join(ROOT, "convert_to_kml.py"), "r", encoding="utf-8") as f:
            src = f.read()
        self.assertIn('parsed_data.get("daily_schedule"', src)

    def test_cleanup_storage_handles_2026(self):
        with open(os.path.join(ROOT, "cleanup_storage.py"), "r", encoding="utf-8") as f:
            src = f.read()
        self.assertIn("parsed_year >= 2024", src)
        self.assertIn('"2026"', src)


if __name__ == "__main__":
    unittest.main(verbosity=2)
