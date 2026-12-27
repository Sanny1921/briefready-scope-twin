"""A brief whose scope sits in one or two categories still gets a graph.

Before the universal rules, an agency or booking brief drew zero edges, and a
graph with no edges reads as a broken feature rather than a small project.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import service  # noqa: E402

YOGA = (
    "We need a booking site for a small yoga studio. Students should be able to see the class "
    "timetable and reserve a place. Teachers need a page for their profile. The owner wants to "
    "see who has booked each class and cancel a class if needed."
)
AGENCY = (
    "A website for a design agency: home, services, work, about and contact, plus an enquiry form."
)


class UnfamiliarBriefs(unittest.TestCase):
    def test_a_booking_brief_draws_links(self):
        analysis = service.analyse_brief(YOGA, allow_llm=False)
        self.assertGreater(analysis["metrics"]["dependencies"], 0)
        self.assertGreater(len(analysis["graph"]["edges"]), 0)

    def test_an_agency_brief_draws_links(self):
        analysis = service.analyse_brief(AGENCY, allow_llm=False)
        self.assertGreater(analysis["metrics"]["dependencies"], 0)

    def test_every_edge_points_at_a_real_requirement_and_is_not_a_loop(self):
        analysis = service.analyse_brief(YOGA, allow_llm=False)
        ids = {req["id"] for req in analysis["project"]["requirements"]}
        for edge in analysis["graph"]["edges"]:
            self.assertIn(edge["from"], ids)
            self.assertIn(edge["to"], ids)
            self.assertNotEqual(edge["from"], edge["to"])

    def test_edges_carry_a_reason(self):
        analysis = service.analyse_brief(YOGA, allow_llm=False)
        for edge in analysis["graph"]["edges"]:
            self.assertTrue(edge.get("reason"))


if __name__ == "__main__":
    unittest.main()
