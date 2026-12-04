import unittest

from actor_match import select_actor_candidate


class ActorCandidateSelectionTests(unittest.TestCase):
    def test_one_qualifying_frame_selects_the_only_actor_candidate(self):
        result = select_actor_candidate([(7, 0.41)], threshold=0.363)

        self.assertEqual(result["status"], "matched")
        self.assertEqual(result["actorId"], 7)
        self.assertEqual(result["matchedFrames"], 1)

    def test_two_of_six_frames_select_one_actor_without_a_share_requirement(self):
        result = select_actor_candidate(
            [(7, 0.45), (None, 0.0), (7, 0.39), (None, 0.0), (None, 0.0), (None, 0.0)],
            threshold=0.363,
        )

        self.assertEqual(result["status"], "matched")
        self.assertEqual(result["actorId"], 7)
        self.assertEqual(result["framesAnalyzed"], 6)
        self.assertEqual(result["matchedFrames"], 2)

    def test_multiple_actor_candidates_remain_unknown(self):
        result = select_actor_candidate([(7, 0.45), (12, 0.48)], threshold=0.363)

        self.assertEqual(result["status"], "unknown")
        self.assertIn("Multiple Actor candidates", result["reason"])

    def test_scores_below_threshold_do_not_create_candidates(self):
        result = select_actor_candidate([(7, 0.35), (None, 0.0)], threshold=0.363)

        self.assertEqual(result["status"], "unknown")
        self.assertIn("No reliable Actor match", result["reason"])


if __name__ == "__main__":
    unittest.main()
