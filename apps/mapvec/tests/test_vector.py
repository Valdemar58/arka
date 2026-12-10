import unittest
from unittest.mock import Mock, patch

import numpy as np

import vector


class LandMaskTest(unittest.TestCase):
    def test_retry_only_empty_predictions_and_keep_sea_exclusions(self):
        image = np.zeros((200, 320, 3), dtype=np.uint8)
        land = np.zeros(image.shape[:2], dtype=np.uint8)
        land[45:155, 90:230] = 1
        bad = land.copy()
        bad[10, 10] = 1
        labels = [dict(text="Ardenia", x0=130, x1=190, y0=90, y1=110, lines=[[130, 90, 190, 110, "Ardenia"]])]
        sea = (1 - land, [(10, 10)])
        for responses, expected in (([[land]], 1), ([[], [land]], 1), ([[], [bad]], 0), ([[], []], 0)):
            with self.subTest(expected=expected, attempts=len(responses)), \
                    patch.object(vector, "_predictor", return_value=Mock()), \
                    patch.object(vector, "_sea", return_value=sea), \
                    patch.object(vector, "_masks", side_effect=responses) as masks:
                result = vector.vectorize(image, labels)
                self.assertEqual(len(result["regions"]), expected)
                self.assertEqual(masks.call_count, len(responses))
                if len(responses) == 2:
                    self.assertEqual(masks.call_args.args, masks.call_args_list[0].args[:4])


if __name__ == "__main__":
    unittest.main()
