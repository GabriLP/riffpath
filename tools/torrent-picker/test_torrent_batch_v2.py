import unittest

from torrent_batch_v2 import (
    choose_files_for_tracks,
    magnet_hash,
    parse_list,
    require_loopback_url,
    QBittorrentClient,
    torrent_hash_candidates,
    diversify_by_indexer,
    is_existing_qbt_result,
    is_unwanted_release_title,
    file_indexes_to_disable,
    tracks_already_available,
    Track,
)


class FakeResponse:
    def __init__(self, status_code, text=""):
        self.status_code = status_code
        self.text = text

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeSession:
    def __init__(self, login_response, probe_response):
        self.login_response = login_response
        self.probe_response = probe_response

    def post(self, *args, **kwargs):
        return self.login_response

    def get(self, *args, **kwargs):
        return self.probe_response


class TorrentPickerTests(unittest.TestCase):
    def test_parses_artist_track_lists(self):
        tracks = parse_list("Nirvana: Come As You Are, Lithium\nOpeth\n- Harvest")
        self.assertEqual([(t.artist, t.title) for t in tracks], [
            ("Nirvana", "Come As You Are"), ("Nirvana", "Lithium"), ("Opeth", "Harvest")
        ])

    def test_parses_common_playlist_rows(self):
        tracks = parse_list(
            "1. Nirvana - Lithium\n"
            "• Deep Purple — Smoke on the Water\n"
            "3) Rage Against the Machine | Killing in the Name\n"
            "Opeth\tHarvest"
        )
        self.assertEqual([(t.artist, t.title) for t in tracks], [
            ("Nirvana", "Lithium"),
            ("Deep Purple", "Smoke on the Water"),
            ("Rage Against the Machine", "Killing in the Name"),
            ("Opeth", "Harvest"),
        ])

    def test_selects_only_requested_audio(self):
        files = [
            {"index": 0, "name": "01 - Come As You Are.flac"},
            {"index": 1, "name": "02 - Lithium.flac"},
            {"index": 2, "name": "cover.jpg"},
        ]
        chosen, report = choose_files_for_tracks(files, [Track("Nirvana", "Lithium")], 0.72)
        self.assertEqual(chosen, {1})
        self.assertIsNotNone(report["Lithium"])

    def test_extracts_btih_and_rejects_remote_services(self):
        value = "0123456789abcdef0123456789abcdef01234567"
        self.assertEqual(magnet_hash(f"magnet:?xt=urn:btih:{value}"), value)
        self.assertEqual(require_loopback_url("http://127.0.0.1:9696", "Prowlarr"), "http://127.0.0.1:9696")
        with self.assertRaises(ValueError):
            require_loopback_url("https://example.com", "Prowlarr")

    def test_accepts_qbittorrent_52_empty_login_response_after_probe(self):
        client = QBittorrentClient("http://127.0.0.1:8080", "user", "password")
        client.session = FakeSession(FakeResponse(204), FakeResponse(200, "v5.2.3"))
        client.login()
        self.assertTrue(client.logged_in)

    def test_rejects_204_without_authenticated_session(self):
        client = QBittorrentClient("http://127.0.0.1:8080", "user", "password")
        client.session = FakeSession(FakeResponse(204), FakeResponse(403, "Forbidden"))
        with self.assertRaises(RuntimeError):
            client.login()

    def test_musicbrainz_prefers_original_studio_album_over_live(self):
        client = object.__new__(__import__("torrent_batch_v2").MusicBrainzClient)
        wanted = Track("Pink Floyd", "Comfortably Numb")
        recordings = [{
            "id": "recording",
            "title": "Comfortably Numb",
            "score": 100,
            "artist-credit": [{"name": "Pink Floyd"}],
            "releases": [
                {
                    "title": "Pulse",
                    "status": "Official",
                    "release-group": {
                        "id": "live", "primary-type": "Album", "secondary-types": ["Live"]
                    },
                },
                {
                    "title": "The Wall",
                    "status": "Official",
                    "release-group": {
                        "id": "studio", "primary-type": "Album", "secondary-types": []
                    },
                },
            ],
        }]
        result = client._choose_best(wanted, recordings)
        self.assertEqual(result["album"], "The Wall")

    def test_musicbrainz_rejects_compilation_instead_of_inventing_album(self):
        client = object.__new__(__import__("torrent_batch_v2").MusicBrainzClient)
        wanted = Track("Cream", "Sunshine of Your Love")
        recordings = [{
            "id": "single-edit",
            "title": "Sunshine of Your Love",
            "disambiguation": "US single edit",
            "score": 100,
            "artist-credit": [{"name": "Cream"}],
            "releases": [{
                "title": "The British Invasion: The History of British Rock, Volume 8",
                "release-group": {
                    "primary-type": "Album", "secondary-types": ["Compilation"]
                },
            }],
        }]
        result = client._choose_best(wanted, recordings, allowed_only=True)
        self.assertIsNone(result["album"])

    def test_filters_live_and_compilation_search_titles(self):
        self.assertTrue(is_unwanted_release_title("Cream - BBC Sessions Live"))
        self.assertTrue(is_unwanted_release_title(
            "The British Invasion: The History of British Rock, Volume 8"
        ))
        self.assertFalse(is_unwanted_release_title("Cream - Disraeli Gears (1967)"))

    def test_extracts_v1_and_v2_hash_candidates_from_torrent(self):
        import hashlib
        info = b"d4:name4:teste"
        payload = b"d8:announce13:https://test/4:info" + info + b"e"
        hashes = torrent_hash_candidates(payload)
        self.assertIn(hashlib.sha1(info).hexdigest(), hashes)
        self.assertIn(hashlib.sha256(info).hexdigest()[:40], hashes)

    def test_interleaves_results_from_multiple_indexers(self):
        ranked = [
            {"title": "A1", "indexerName": "A", "_score": 100},
            {"title": "A2", "indexerName": "A", "_score": 99},
            {"title": "A3", "indexerName": "A", "_score": 98},
            {"title": "B1", "indexerName": "B", "_score": 80},
            {"title": "B2", "indexerName": "B", "_score": 70},
            {"title": "C1", "indexerName": "C", "_score": 60},
        ]
        mixed = diversify_by_indexer(ranked, 6)
        self.assertEqual([item["title"] for item in mixed], [
            "A1", "B1", "C1", "A2", "B2", "A3"
        ])

    def test_hides_qbittorrent_duplicates_by_title_or_hash(self):
        names = {"black sabbath paranoid 2016 deluxe mp3 320 88"}
        hashes = {"0123456789abcdef0123456789abcdef01234567"}
        self.assertTrue(is_existing_qbt_result(
            {"title": "Black Sabbath - Paranoid (2016 Deluxe) [MP3 320] 88"},
            hashes, names,
        ))
        self.assertTrue(is_existing_qbt_result(
            {"title": "Different label", "magnetUrl": (
                "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567"
            )}, hashes, names,
        ))
        self.assertFalse(is_existing_qbt_result(
            {"title": "Black Sabbath - Paranoid (1970 Original SACD)"}, hashes, names,
        ))

    def test_downloads_only_chosen_audio_and_disables_every_extra(self):
        files = [
            {"index": 0, "name": "01 - Zombie.flac"},
            {"index": 1, "name": "02 - Ode to My Family.flac"},
            {"index": 2, "name": "cover.jpg"},
            {"index": 3, "name": "album.cue"},
            {"index": 4, "name": "rip.log"},
        ]
        self.assertEqual(file_indexes_to_disable(files, {0}), [1, 2, 3, 4])

    def test_detects_requested_tracks_inside_existing_qbittorrent_files(self):
        self.assertTrue(tracks_already_available(
            [Track("The Cranberries", "Zombie")],
            ["The Cranberries/No Need to Argue/04 - Zombie.flac"],
            0.85,
        ))
        self.assertFalse(tracks_already_available(
            [Track("The Cranberries", "Zombie"), Track("The Cranberries", "Linger")],
            ["The Cranberries/No Need to Argue/04 - Zombie.flac"],
            0.85,
        ))


if __name__ == "__main__":
    unittest.main()
